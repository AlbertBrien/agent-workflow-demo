'use strict';

const http = require('node:http');
const crypto = require('node:crypto');
const { scoreLead } = require('./lead-qualifier');

const MAX_BODY_BYTES = 10_000;
const WEBHOOK_PATH = '/webhooks/leads';

/**
 * Create the webhook server.
 *
 * @param {{ secret: string, log: (msg: string) => void }} opts
 * @returns {http.Server}
 */
function createServer({ secret, log }) {
  if (!secret || typeof secret !== 'string' || secret.length === 0) {
    throw new Error('LEAD_WEBHOOK_SECRET is required');
  }
  if (typeof log !== 'function') {
    throw new TypeError('log must be a function');
  }

  const server = http.createServer((req, res) => {
    handleRequest(req, res, secret, log);
  });

  return server;
}

function sendError(res, status, code, extra) {
  // extra is either an array of known field names (from allowlist) or a count number.
  let body;
  if (typeof extra === 'number') {
    body = JSON.stringify({ error: code, count: extra });
  } else {
    body = JSON.stringify({ error: code, fields: extra || [] });
  }
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function sendSuccess(res, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(200, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function handleRequest(req, res, secret, log) {
  const url = req.url ? req.url.split('?')[0] : '';

  // Route: wrong path.
  if (url !== WEBHOOK_PATH) {
    log(`[webhook] 404 ${req.method}`);
    return sendError(res, 404, 'not_found', []);
  }

  // Route: wrong method.
  if (req.method !== 'POST') {
    log(`[webhook] 405 ${req.method}`);
    res.setHeader('Allow', 'POST');
    return sendError(res, 405, 'method_not_allowed', []);
  }

  // Content-Type must be application/json.
  const contentType = (req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  if (contentType !== 'application/json') {
    log('[webhook] 415 bad content-type');
    return sendError(res, 415, 'unsupported_media_type', []);
  }

  // Buffer the body, enforcing the size limit.
  const chunks = [];
  let totalBytes = 0;

  req.on('data', (chunk) => {
    totalBytes += chunk.length;
    if (totalBytes > MAX_BODY_BYTES) {
      // Drain and respond once.
      if (!res.headersSent) {
        log('[webhook] 413 body too large');
        sendError(res, 413, 'payload_too_large', []);
      }
      req.destroy();
      return;
    }
    chunks.push(chunk);
  });

  req.on('error', (err) => {
    if (!res.headersSent) {
      log('[webhook] 400 request error');
      sendError(res, 400, 'bad_request', []);
    }
  });

  req.on('end', () => {
    if (res.headersSent) return;

    if (totalBytes > MAX_BODY_BYTES) return;

    const rawBody = Buffer.concat(chunks);

    // --- Authenticate BEFORE parsing ---
    const sigHeader = req.headers['x-hub-signature-256'] || '';
    const prefix = 'sha256=';
    if (!sigHeader.startsWith(prefix)) {
      log('[webhook] 401 missing signature');
      return sendError(res, 401, 'unauthorized', []);
    }

    const receivedHex = sigHeader.slice(prefix.length);
    // Validate that receivedHex is a valid 64-char hex string to avoid creating
    // differently-sized buffers (which would throw before constant-time compare).
    if (!/^[0-9a-f]{64}$/i.test(receivedHex)) {
      log('[webhook] 401 malformed signature');
      return sendError(res, 401, 'unauthorized', []);
    }

    const expectedHmac = crypto.createHmac('sha256', secret).update(rawBody).digest();
    const receivedBuf = Buffer.from(receivedHex, 'hex');

    let sigOk = false;
    try {
      sigOk = crypto.timingSafeEqual(expectedHmac, receivedBuf);
    } catch (_) {
      sigOk = false;
    }

    if (!sigOk) {
      log('[webhook] 401 invalid signature');
      return sendError(res, 401, 'unauthorized', []);
    }

    // --- Parse JSON ---
    let parsed;
    try {
      parsed = JSON.parse(rawBody.toString('utf8'));
    } catch (_) {
      log('[webhook] 400 invalid JSON');
      return sendError(res, 400, 'invalid_json', []);
    }

    // --- Validate and score ---
    let result;
    try {
      result = scoreLead(parsed);
    } catch (err) {
      const code = (err && err.code) || 'invalid_fields';
      if (code === 'unknown_fields') {
        const count = (err && typeof err.count === 'number') ? err.count : 0;
        log(`[webhook] 400 unknown_fields count=${count}`);
        return sendError(res, 400, code, count);
      }
      const fields = (err && Array.isArray(err.fields)) ? err.fields : [];
      log(`[webhook] 400 ${code} fields=[${fields.join(',')}]`);
      return sendError(res, 400, code, fields);
    }

    log(`[webhook] 200 score=${result.score}`);
    return sendSuccess(res, result);
  });
}

module.exports = { createServer };

// Run directly: node src/server.js
if (require.main === module) {
  const secret = process.env.LEAD_WEBHOOK_SECRET;
  if (!secret || secret.trim() === '') {
    process.stderr.write('FATAL: LEAD_WEBHOOK_SECRET is not set\n');
    process.exit(1);
  }
  const port = parseInt(process.env.PORT || '3000', 10);
  const server = createServer({ secret, log: (msg) => process.stdout.write(msg + '\n') });
  server.listen(port, '127.0.0.1', () => {
    process.stdout.write(`[webhook] listening on port ${port}\n`);
  });
}
