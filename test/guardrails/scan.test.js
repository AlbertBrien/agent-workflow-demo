'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { scanText, isEnvFile, redact } = require('../../scripts/scan-secrets');

// Built at runtime so no key-shaped string is ever committed.
const fakeGithub = `ghp_${'a1'.repeat(20)}`;
const fakeAws = `AKIA${'ABCD1234'.repeat(2)}`;

test('finds keys and reports the line, not the value', () => {
  const hits = scanText(`const a = 1;\nconst t = "${fakeGithub}";\n${fakeAws}`);
  assert.deepStrictEqual(hits.map((h) => h.line), [2, 3]);
  assert.ok(!JSON.stringify(hits).includes(fakeGithub));
});

test('flags env files at any depth, keeps the example', () => {
  for (const file of ['.env', 'api/.env', 'a/b/.env.production']) assert.ok(isEnvFile(file), file);
  for (const file of ['.env.example', 'src/env.js', 'src/process.env.md']) assert.ok(!isEnvFile(file), file);
});

test('redacts keys from log lines', () => {
  assert.strictEqual(redact(`token ${fakeGithub} end`), 'token [REDACTED] end');
});
