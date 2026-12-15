'use strict';
// Shared by the two hooks: policy loading, path checks, audit log and release gates.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { redact } = require('../../scripts/scan-secrets');

/** Resolve symlinks of the nearest existing ancestor, so a link cannot smuggle a path elsewhere. */
function real(target) {
  let current = path.resolve(target);
  const rest = [];
  for (;;) {
    try {
      return path.join(fs.realpathSync(current), ...rest);
    } catch {
      const parent = path.dirname(current);
      if (parent === current) return path.resolve(target);
      rest.unshift(path.basename(current));
      current = parent;
    }
  }
}

const ROOT = real(process.env.CLAUDE_PROJECT_DIR || path.resolve(__dirname, '..', '..'));
const POLICY = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'policy.json'), 'utf8'));
const WORK = path.join(ROOT, '.work');

const readInput = () => JSON.parse(fs.readFileSync(0, 'utf8'));

function git(args) {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
}

/** HEAD commit and whether anything is uncommitted. No repository means nothing can be released. */
function repoState() {
  try {
    return { sha: git(['rev-parse', 'HEAD']), dirty: git(['status', '--porcelain']) !== '' };
  } catch {
    return { sha: null, dirty: true };
  }
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2));
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function audit(entry) {
  fs.mkdirSync(WORK, { recursive: true });
  const line = JSON.stringify({ at: new Date().toISOString(), ...entry });
  fs.appendFileSync(path.join(WORK, 'audit.log'), redact(line) + '\n');
}

const gateFile = (agent) => path.join(WORK, 'gates', `${agent}.json`);
const handbackFile = (id) => path.join(WORK, 'handback', String(id).replace(/[^\w-]/g, '_'));
const readGate = (agent) => readJson(gateFile(agent));
const handedBack = (id) => Boolean(id) && fs.existsSync(handbackFile(id));

/** Gates that are not a PASS on exactly the current, clean commit. Empty means release is allowed. */
function closedGates() {
  const { sha, dirty } = repoState();
  return POLICY.gateAgents.filter((agent) => {
    const gate = readGate(agent);
    return !(sha && !dirty && gate && gate.verdict === 'PASS' && gate.sha === sha && !gate.dirty);
  });
}

/**
 * Check an agent's report ends with its contract line and, for gate agents, record the verdict.
 * The commit is read from git here, never from what the agent claims.
 */
function handleReport(agent, agentId, text, via) {
  if (!POLICY.agents[agent]) return { ok: true };
  const isGate = POLICY.gateAgents.includes(agent);
  const last = String(text || '').trim().split('\n').pop().replace(/[*`]/g, '').trim();
  const match = last.match(isGate ? /^VERDICT: (PASS|FAIL)$/ : /^STATUS: (DONE|BLOCKED)$/);
  if (!match) {
    const expected = isGate ? 'VERDICT: PASS or VERDICT: FAIL' : 'STATUS: DONE or STATUS: BLOCKED';
    return { ok: false, reason: `the last line of your report must be exactly ${expected}` };
  }
  if (isGate) recordGate(agent, agentId, match[1]);
  if (via === 'handback' && agentId) writeJson(handbackFile(agentId), { agent });
  audit({ agent, event: 'report', result: match[1] });
  return { ok: true, verdict: match[1] };
}

function recordGate(agent, agentId, verdict) {
  writeJson(gateFile(agent), { agent, agentId, verdict, ...repoState(), at: new Date().toISOString() });
}

module.exports = {
  ROOT, POLICY, real, readInput, git, repoState, readJson, audit,
  readGate, recordGate, handedBack, closedGates, handleReport,
};
