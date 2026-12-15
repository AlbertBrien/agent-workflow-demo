#!/usr/bin/env node
'use strict';
// PreToolUse hook: the written rules, enforced. Runs before every tool call, for every agent.
// Exit 0 = no objection. Exit 2 = blocked (stderr goes back to the agent). Any crash also blocks.
const os = require('node:os');
const path = require('node:path');

let lib;

const WRITE_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
const READ_TOOLS = new Set(['Read', 'Grep', 'Glob']);
const METACHARACTERS = /[;&|<>`$\\\n\r]/;
const FORBIDDEN_FLAGS = /(^|\s)(--output|--ext-diff|--no-index|--textconv|--exec|--upload-pack)/;

const deny = (reason) => ({ decision: 'deny', reason });
const ask = (reason) => ({ decision: 'ask', reason });
const allow = { decision: 'allow' };

function locate(file, cwd) {
  const expanded = file.startsWith('~') ? path.join(os.homedir(), file.slice(1)) : file;
  const absolute = lib.real(path.resolve(cwd, expanded));
  const relative = path.relative(lib.ROOT, absolute).split(path.sep).join('/');
  const inside = relative !== '..' && !relative.startsWith('../') && !path.isAbsolute(relative);
  return { absolute: absolute.split(path.sep).join('/'), relative, inside };
}

// Matching is case-insensitive because macOS opens `.ENV` when you ask for `.env`.
const isSecret = (file) => lib.POLICY.secretPaths.some((rule) => new RegExp(rule, 'i').test(file));

function isProtected(relative) {
  const file = relative.toLowerCase();
  if (/(^|\/)\.claude(\/|$)/.test(file) || /(^|\/)claude(\.local)?\.md$/.test(file)) return true;
  return lib.POLICY.protectedDirs.some((dir) => file === dir || file.startsWith(`${dir}/`))
    || lib.POLICY.protectedFiles.some((name) => file === name.toLowerCase());
}

const tokens = (command) => command.split(/\s+/).map((t) => t.replace(/['"]/g, '')).filter(Boolean);

function mentionsSecret(command) {
  return tokens(command).some((token) => token.split(/[:=]/).some((part) => part && isSecret(part)));
}

function isGitPush(command) {
  return command.split(/&&|\|\||[;|\n&]/).some((segment) => {
    const words = tokens(segment);
    let i = words.findIndex((word) => word === 'git' || word.endsWith('/git'));
    if (i === -1) return false;
    for (i += 1; words[i]?.startsWith('-'); i += 1) {
      if (words[i] === '-C' || words[i] === '-c') i += 1;
    }
    return words[i] === 'push';
  });
}

/** The release gate: one exact command form, and three PASS verdicts on the exact commit. */
function checkPush(command) {
  const match = command.trim().replace(/\s+2>&1$/, '')
    .match(/^git push(?: (?:-u|--set-upstream))? origin ((?:feat|fix)\/[\w.-]+)$/);
  if (!match) return deny('the only push allowed is: git push -u origin feat/<name> (or fix/<name>), alone');
  if (lib.git(['rev-parse', '--abbrev-ref', 'HEAD']) !== match[1]) return deny('push only the branch you are on');
  if (lib.repoState().dirty) return deny('release gate closed: there are uncommitted changes');
  const closed = lib.closedGates();
  if (closed.length) return deny(`release gate closed: no PASS on this commit from ${closed.join(', ')}`);
  return allow;
}

function checkMainBash(command) {
  if (mentionsSecret(command)) return deny('secret files are never read or printed');
  if (/\.work\/(gates|handback|audit)/.test(command)) return deny('gate and audit files are written by hooks only');
  for (const [why, rule] of lib.POLICY.mainDeny) {
    if (new RegExp(rule).test(command)) return deny(why);
  }
  return isGitPush(command) ? checkPush(command) : allow;
}

/** Agents get an allowlist: one plain command, matching one of their patterns. */
function checkAgentBash(agent, policy, command) {
  const plain = command.trim().replace(/\s+2>&1$/, '');
  const help = `Allowed for ${agent}: ${policy.bashHelp}.`;
  if (METACHARACTERS.test(plain)) return deny(`one plain command per call, no pipes, chaining or variables. ${help}`);
  if (FORBIDDEN_FLAGS.test(plain)) return deny('that flag can read or write outside the repository');
  if (mentionsSecret(plain)) return deny('secret files are never read or printed');
  const isProbe = plain.startsWith('node scripts/probe');
  const escapes = (t) => t.startsWith('/') || t.startsWith('~') || /(^|\/)\.\.(\/|$)/.test(t);
  if (!isProbe && tokens(plain).some(escapes)) return deny('stay inside the repository (relative paths only)');
  const rules = policy.bash.flatMap((name) => lib.POLICY.bashGroups[name.slice(1)]);
  if (!rules.some((rule) => new RegExp(rule).test(plain))) return deny(`command not in your allowlist. ${help}`);
  return allow;
}

function checkWebFetch(agent, policy, url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return deny('not a valid URL');
  }
  const host = parsed.hostname.toLowerCase();
  const listed = (policy.webDomains || []).some((domain) => host === domain || host.endsWith(`.${domain}`));
  if (parsed.protocol !== 'https:' || parsed.username || !listed) return deny(`${host} is not an approved source for ${agent}`);
  if (parsed.search.length > 100) return deny('long query strings can carry data out');
  return allow;
}

function checkAgentWrite(agent, policy, target) {
  if (!target.inside) return deny('outside the repository');
  if (isProtected(target.relative)) return deny(`${target.relative} is a guardrail: only a human changes it`);
  if (!policy.write.some((prefix) => target.relative.startsWith(prefix))) return deny(`${agent} may not write ${target.relative}`);
  if (policy.needsScope) {
    const scope = lib.readJson(path.join(lib.ROOT, '.work', 'scope.json'));
    const files = Array.isArray(scope?.files) ? scope.files : [];
    const covered = files.some((f) => (f.endsWith('/') ? target.relative.startsWith(f) : target.relative === f));
    if (!covered) return deny(`${target.relative} is not in the scope the human approved (.work/scope.json)`);
  }
  return allow;
}

function checkAgent(agent, tool, args, cwd) {
  if (lib.POLICY.harmlessTools.includes(tool)) return allow;
  const policy = lib.POLICY.agents[agent] || lib.POLICY.unknownAgent;
  if (!policy.tools.includes(tool)) return deny(`${tool} is not in the policy of ${agent}`);
  if (READ_TOOLS.has(tool)) {
    const file = args.file_path || args.path;
    const place = file ? locate(file, cwd) : null;
    const toolOutput = place && /\/\.claude\/projects\/.+\/tool-results\//.test(place.absolute);
    if (place && !place.inside && !toolOutput) return deny('agents only read inside the repository');
    if (tool === 'Glob' && /^[/~]|(^|\/)\.\.(\/|$)/.test(args.pattern || '')) return deny('patterns stay inside the repository');
  }
  if (WRITE_TOOLS.has(tool)) return checkAgentWrite(agent, policy, locate(args.file_path || args.notebook_path || '', cwd));
  if (tool === 'WebFetch') return checkWebFetch(agent, policy, args.url);
  if (tool === 'Bash') return checkAgentBash(agent, policy, args.command || '');
  return allow;
}

function checkMain(tool, args, cwd) {
  if (tool === 'Bash' || tool === 'Monitor') return checkMainBash(args.command || '');
  if (!WRITE_TOOLS.has(tool)) return allow;
  const target = locate(args.file_path || args.notebook_path || '', cwd);
  if (!target.inside) return allow; // Claude Code's own permission prompts cover files elsewhere
  if (/^\.work\/(gates|handback|audit)/i.test(target.relative)) return deny('written by hooks only');
  if (target.relative.toLowerCase() === '.work/scope.json') {
    return ask(`Approve the files the builder may change:\n${args.content || args.new_string || ''}`);
  }
  return isProtected(target.relative) ? ask(`${target.relative} is a guardrail. Approve this change?`) : allow;
}

function decide(input) {
  const tool = input.tool_name;
  const args = input.tool_input || {};
  const cwd = input.cwd || lib.ROOT;
  const searched = [args.file_path, args.notebook_path, args.path, args.glob, tool === 'Glob' ? args.pattern : null];
  if (searched.some((p) => p && isSecret(locate(String(p), cwd).absolute))) return deny('secret files are never read or written');
  if (tool === 'SubagentHandback') {
    const report = lib.handleReport(input.agent_type, input.agent_id, args.message, 'handback');
    return report.ok ? allow : deny(report.reason);
  }
  return input.agent_type ? checkAgent(input.agent_type, tool, args, cwd) : checkMain(tool, args, cwd);
}

function main() {
  lib = require('./lib');
  const input = lib.readInput();
  const { decision, reason } = decide(input);
  const args = input.tool_input || {};
  const target = String(args.command || args.file_path || args.url || args.path || args.pattern || '').slice(0, 160);
  lib.audit({ agent: input.agent_type || 'main', tool: input.tool_name, target, decision, reason });
  if (decision === 'deny') {
    process.stderr.write(`BLOCKED by guard (${input.agent_type || 'main'}): ${reason}\n`);
    process.exit(2);
  }
  if (decision === 'ask') {
    process.stdout.write(JSON.stringify({
      hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'ask', permissionDecisionReason: reason },
    }));
  }
}

try {
  main();
} catch (error) {
  process.stderr.write(`BLOCKED by guard: internal error, failing closed (${error.message})\n`);
  process.exit(2);
}
