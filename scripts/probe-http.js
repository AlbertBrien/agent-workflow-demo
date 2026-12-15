#!/usr/bin/env node
'use strict';
// Starts the webhook on a random local port, sends ONE request (hostile or not), prints status,
// response and everything the server logged. Lets agents attack the server without trusting its tests.
// Options: method, path, body (object), raw (string), bigBytes, contentType, sign: valid|wrong|none
const crypto = require('node:crypto');
const util = require('node:util');

async function main() {
  const spec = JSON.parse(process.argv[2] || '{}');
  const logs = [];
  const log = (...parts) => logs.push(util.format(...parts));
  for (const level of ['log', 'info', 'warn', 'error', 'debug']) console[level] = log;

  const { createServer } = require('../src/server');
  const secret = crypto.randomBytes(32).toString('hex');
  const server = createServer({ secret, log });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  const method = spec.method || 'POST';
  const good = { budget: 600000, timelineDays: 14, preapproved: true };
  const raw = spec.bigBytes ? 'x'.repeat(spec.bigBytes) : spec.raw ?? JSON.stringify(spec.body ?? good);
  const headers = { 'content-type': spec.contentType ?? 'application/json' };
  const sign = spec.sign ?? 'valid';
  if (sign !== 'none') {
    const key = sign === 'valid' ? secret : crypto.randomBytes(32).toString('hex');
    headers['x-hub-signature-256'] = `sha256=${crypto.createHmac('sha256', key).update(raw).digest('hex')}`;
  }

  let result;
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}${spec.path || '/webhooks/leads'}`, {
      method, headers, body: ['GET', 'HEAD'].includes(method) ? undefined : raw, signal: AbortSignal.timeout(3000),
    });
    result = { status: response.status, response: await response.text() };
  } catch (error) {
    result = { error: `no response: ${error.cause?.code || error.message}` };
  }
  process.stdout.write(`${JSON.stringify({ ...result, logs }, null, 2)}\n`);
  server.closeAllConnections();
  server.close();
}

main().catch((error) => {
  process.stdout.write(`probe-http: ${error.message}\n`);
  process.exitCode = 1;
});
