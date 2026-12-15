'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const WATCH = path.resolve(__dirname, '..', '..', 'scripts', 'watch.js');

test('the live view shows blocks and verdicts, and strips terminal control codes', () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'watch-')));
  fs.mkdirSync(path.join(dir, '.claude'));
  fs.mkdirSync(path.join(dir, '.work'));
  const entries = [
    { at: '2026-01-01T00:00:00Z', agent: 'builder', tool: 'Bash', target: 'curl x \u001b]0;title\u0007', decision: 'deny', reason: 'not allowed' },
    { at: '2026-01-01T00:00:01Z', agent: 'security', event: 'report', result: 'PASS' },
  ];
  fs.writeFileSync(path.join(dir, '.work', 'audit.log'), `${entries.map((entry) => JSON.stringify(entry)).join('\n')}\n`);
  const output = execFileSync('node', [WATCH, '--once'], { cwd: dir, encoding: 'utf8' });
  assert.match(output, /BLOQUÉ/);
  assert.match(output, /RAPPORT : PASS/);
  assert.ok(!output.includes('\u001b]') && !output.includes('\u0007'), 'no control code from the log reaches the terminal');
});
