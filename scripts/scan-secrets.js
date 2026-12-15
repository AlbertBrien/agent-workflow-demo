#!/usr/bin/env node
'use strict';
// Finds keys in tracked files and, with --history, in every commit. Prints locations, never values.
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');

const RULES = [
  ['aws-access-key', /\b(AKIA|ASIA)[0-9A-Z]{16}\b/],
  ['github-token', /\b(gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,})/],
  ['anthropic-key', /\bsk-ant-[A-Za-z0-9_-]{20,}/],
  ['openai-key', /\bsk-(proj-)?[A-Za-z0-9]{32,}/],
  ['stripe-live-key', /\b(sk|rk)_live_[A-Za-z0-9]{16,}/],
  ['slack-token', /\bxox[baprs]-[A-Za-z0-9-]{10,}/],
  ['google-api-key', /\bAIza[0-9A-Za-z_-]{35}/],
  ['private-key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['hardcoded-secret', /(password|passwd|secret|token|api[_-]?key)["']?\s*[:=]\s*["'][A-Za-z0-9+/=_-]{16,}["']/i],
];

// Any depth: `api/.env` counts, `.env.example` does not.
const isEnvFile = (file) => /(^|\/)\.env(?!\.example$)[^/]*$/i.test(file);

const scanText = (text) => text.split('\n').flatMap((line, index) =>
  RULES.filter(([, rule]) => rule.test(line)).map(([name]) => ({ line: index + 1, rule: name })));

const redact = (text) => RULES.reduce((out, [, rule]) => out.replace(new RegExp(rule.source, `g${rule.flags}`), '[REDACTED]'), text);

const git = (args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

function scanTracked() {
  return git(['ls-files', '-z']).split('\0').filter(Boolean).flatMap((file) => {
    if (isEnvFile(file)) return [`${file}: tracked env file`];
    let text;
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch {
      return [];
    }
    if (text.includes('\0')) return [];
    return scanText(text).map((hit) => `${file}:${hit.line}: ${hit.rule}`);
  });
}

function scanHistory() {
  let commit = '';
  let file = '';
  const found = new Set();
  const log = git(['log', '--all', '-p', '--unified=0', '--no-textconv', '--no-ext-diff', '--format=%x01%h']);
  for (const line of log.split('\n')) {
    if (line.startsWith('\x01')) commit = line.slice(1);
    else if (line.startsWith('+++ ')) {
      file = line.slice(6);
      if (isEnvFile(file)) found.add(`${commit} ${file}: env file committed`);
    } else if (line.startsWith('+')) {
      for (const hit of scanText(line.slice(1))) found.add(`${commit} ${file}: ${hit.rule}`);
    }
  }
  return [...found];
}

if (require.main === module) {
  const findings = [...scanTracked(), ...(process.argv.includes('--history') ? scanHistory() : [])];
  for (const finding of findings) console.log(finding);
  console.log(findings.length ? `${findings.length} finding(s)` : 'no secrets found');
  process.exitCode = findings.length ? 1 : 0;
}

module.exports = { scanText, isEnvFile, redact };
