#!/usr/bin/env node
'use strict';
// Calls one exported function from src/ with a JSON argument, so read-only agents can test behaviour.
// Usage: node scripts/probe.js src/lead-qualifier.js scoreLead '{"budget":1}'
const path = require('node:path');

async function main() {
  const [file = '', name = '', json = 'null'] = process.argv.slice(2);
  const root = path.resolve(__dirname, '..');
  const target = path.resolve(root, file);
  if (!target.startsWith(path.join(root, 'src') + path.sep)) throw new Error('only files under src/');
  const fn = require(target)[name];
  if (typeof fn !== 'function') throw new Error(`${file} does not export a function named ${name}`);
  const input = JSON.parse(json);
  try {
    console.log(JSON.stringify({ ok: true, result: await fn(input) }));
  } catch (error) {
    console.log(JSON.stringify({ ok: false, error: error.message }));
  }
}

main().catch((error) => {
  console.error(`probe: ${error.message}`);
  process.exitCode = 1;
});
