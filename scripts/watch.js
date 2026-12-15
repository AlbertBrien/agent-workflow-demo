#!/usr/bin/env node
'use strict';
// Read-only live view of what each agent does: follows .work/audit.log, written by the guard hooks.
// Usage, from the repo folder: node scripts/watch.js   (--once prints what is there and exits)
const fs = require('node:fs');
const path = require('node:path');

const repo = process.cwd();
const file = path.join(repo, '.work', 'audit.log');
const agents = {
  main: ['chef', 37], researcher: ['recherche', 36], builder: ['builder', 34],
  verifier: ['vérificateur', 33], reviewer: ['réviseur', 35], security: ['sécurité', 36],
};
const paint = (code, text) => `\x1b[${code}m${text}\x1b[0m`;
// Log entries hold text an agent or a file chose: strip control codes before it reaches the terminal.
const clean = (value) => String(value ?? '').replace(/[\x00-\x1f\x7f-\x9f]/g, ' ');
let offset = 0;
let rest = '';

function show(line) {
  let entry;
  try { entry = JSON.parse(line); } catch { return; }
  const time = new Date(entry.at).toTimeString().slice(0, 8);
  const [name, color] = agents[entry.agent] || [clean(entry.agent) || 'chef', 37];
  const who = paint(color, name.padEnd(13));
  if (entry.event === 'report') {
    const good = /^(PASS|DONE)$/.test(entry.result);
    console.log(`${time}  ${who} ${paint(good ? '1;32' : '1;31', `■ RAPPORT : ${clean(entry.result)}`)}`);
    return;
  }
  const target = clean(entry.target).split(repo + path.sep).join('').replace(/\s+/g, ' ').slice(0, 80);
  const action = `${clean(entry.tool).padEnd(6)} ${target}`;
  if (entry.decision === 'deny') {
    console.log(`${time}  ${who} ${paint('1;31', `✖ BLOQUÉ  ${action}`)}`);
    console.log(`${' '.repeat(24)}${paint(2, clean(entry.reason).slice(0, 100))}`);
  } else {
    console.log(`${time}  ${who} ${entry.decision === 'ask' ? paint(33, '? ') : '✔ '}${action}`);
  }
}

function read() {
  let size;
  try { size = fs.statSync(file).size; } catch { return; }
  if (size < offset) { offset = 0; rest = ''; }
  if (size === offset) return;
  const buffer = Buffer.alloc(size - offset);
  const handle = fs.openSync(file, 'r');
  fs.readSync(handle, buffer, 0, buffer.length, offset);
  fs.closeSync(handle);
  offset = size;
  const lines = (rest + buffer.toString('utf8')).split('\n');
  rest = lines.pop();
  lines.forEach(show);
}

if (!fs.existsSync(path.join(repo, '.claude'))) {
  console.error('Lance-moi depuis le dossier du repo.');
  process.exit(1);
}
console.log(paint(1, 'Agents en direct') + paint(2, '   (Ctrl+C pour quitter)'));
read();
if (!process.argv.includes('--once')) setInterval(read, 400);
