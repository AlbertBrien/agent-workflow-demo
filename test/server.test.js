'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const crypto = require('node:crypto');
const { createServer } = require('../src/server');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Generate a random 32-byte secret for each test run. */
function makeSecret() {
  return crypto.randomBytes(32).toString('hex');
}

/** Sign a Buffer or string with the given secret. */
function sign(body, secret) {
  const buf = typeof body === 'string' ? Buffer.from(body, 'utf8') : body;
  return 'sha256=' + crypto.createHmac('sha256', secret).update(buf).digest('hex');
}

/** Spin up the server on a random port, run the callback, then close. */
async function withServer(secret, fn) {
  const logs = [];
  const server = createServer({ secret, log: (msg) => logs.push(msg) });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    await fn(port, logs);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

/** Minimal HTTP POST helper. Returns { status, headers, body }. */
function post(port, path, headers, body) {
  return new Promise((resolve, reject) => {
    const buf = typeof body === 'string' ? Buffer.from(body, 'utf8') : (body || Buffer.alloc(0));
    const req = http.request(
      { host: '127.0.0.1', port, method: 'POST', path, headers: { 'Content-Length': buf.length, ...headers } },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const rawBody = Buffer.concat(chunks).toString('utf8');
          let parsed;
          try { parsed = JSON.parse(rawBody); } catch (_) { parsed = rawBody; }
          resolve({ status: res.statusCode, headers: res.headers, body: parsed });
        });
      }
    );
    req.on('error', reject);
    req.end(buf);
  });
}

/** Shortcut for a valid signed POST. */
async function validPost(port, payload, secret) {
  const bodyStr = JSON.stringify(payload);
  return post(port, '/webhooks/leads', {
    'Content-Type': 'application/json',
    'X-Hub-Signature-256': sign(bodyStr, secret),
  }, bodyStr);
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

test('createServer throws if secret is missing', () => {
  assert.throws(() => createServer({ secret: '', log: () => {} }), /required/i);
  assert.throws(() => createServer({ secret: undefined, log: () => {} }), /required/i);
});

test('200 — requête valide, score et raisons retournés', async () => {
  const secret = makeSecret();
  await withServer(secret, async (port) => {
    const res = await validPost(port, {
      budget: 600000,
      timelineDays: 14,
      preapproved: true,
      name: 'Test Utilisateur',
      email: 'test@example.com',
    }, secret);
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.score, 100);
    assert.ok(Array.isArray(res.body.reasons));
    assert.strictEqual(res.body.reasons.length, 3);
  });
});

test('200 — score 0 pour un lead faible', async () => {
  const secret = makeSecret();
  await withServer(secret, async (port) => {
    const res = await validPost(port, {
      budget: 100000,
      timelineDays: 365,
      preapproved: false,
    }, secret);
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.score, 0);
    assert.deepStrictEqual(res.body.reasons, []);
  });
});

test('401 — signature absente', async () => {
  const secret = makeSecret();
  await withServer(secret, async (port) => {
    const bodyStr = JSON.stringify({ budget: 500000, timelineDays: 30, preapproved: true });
    const res = await post(port, '/webhooks/leads', { 'Content-Type': 'application/json' }, bodyStr);
    assert.strictEqual(res.status, 401);
    assert.strictEqual(res.body.error, 'unauthorized');
  });
});

test('401 — signature incorrecte', async () => {
  const secret = makeSecret();
  const wrongSecret = makeSecret();
  await withServer(secret, async (port) => {
    const bodyStr = JSON.stringify({ budget: 500000, timelineDays: 30, preapproved: true });
    const res = await post(port, '/webhooks/leads', {
      'Content-Type': 'application/json',
      'X-Hub-Signature-256': sign(bodyStr, wrongSecret),
    }, bodyStr);
    assert.strictEqual(res.status, 401);
    assert.strictEqual(res.body.error, 'unauthorized');
  });
});

test('401 — signature mal formée (pas sha256=)', async () => {
  const secret = makeSecret();
  await withServer(secret, async (port) => {
    const bodyStr = JSON.stringify({ budget: 500000, timelineDays: 30, preapproved: true });
    const res = await post(port, '/webhooks/leads', {
      'Content-Type': 'application/json',
      'X-Hub-Signature-256': 'md5=abc123',
    }, bodyStr);
    assert.strictEqual(res.status, 401);
  });
});

test('413 — corps trop grand (> 10 000 octets)', async () => {
  const secret = makeSecret();
  await withServer(secret, async (port) => {
    // Build a body > 10 000 bytes.
    const bigStr = 'x'.repeat(10_001);
    const res = await post(port, '/webhooks/leads', {
      'Content-Type': 'application/json',
      'X-Hub-Signature-256': sign(bigStr, secret),
    }, bigStr);
    assert.strictEqual(res.status, 413);
    assert.strictEqual(res.body.error, 'payload_too_large');
  });
});

test('415 — Content-Type non-JSON', async () => {
  const secret = makeSecret();
  await withServer(secret, async (port) => {
    const bodyStr = 'budget=500000';
    const res = await post(port, '/webhooks/leads', {
      'Content-Type': 'application/x-www-form-urlencoded',
      'X-Hub-Signature-256': sign(bodyStr, secret),
    }, bodyStr);
    assert.strictEqual(res.status, 415);
    assert.strictEqual(res.body.error, 'unsupported_media_type');
  });
});

test('400 — JSON invalide', async () => {
  const secret = makeSecret();
  await withServer(secret, async (port) => {
    const bodyStr = '{not valid json}';
    const res = await post(port, '/webhooks/leads', {
      'Content-Type': 'application/json',
      'X-Hub-Signature-256': sign(bodyStr, secret),
    }, bodyStr);
    assert.strictEqual(res.status, 400);
    assert.strictEqual(res.body.error, 'invalid_json');
  });
});

test('400 — champ inconnu dans le corps', async () => {
  const secret = makeSecret();
  await withServer(secret, async (port) => {
    const res = await validPost(port, {
      budget: 500000,
      timelineDays: 30,
      preapproved: true,
      injectMe: 'malicious',
    }, secret);
    assert.strictEqual(res.status, 400);
    assert.strictEqual(res.body.error, 'unknown_fields');
    assert.strictEqual(res.body.count, 1, 'count doit être 1');
    // Must NOT echo the field name or value
    const bodyStr = JSON.stringify(res.body);
    assert.ok(!bodyStr.includes('injectMe'), 'le nom du champ ne doit pas apparaître');
    assert.ok(!bodyStr.includes('malicious'), 'la valeur ne doit pas apparaître');
  });
});

test('400 — preapproved est la chaîne "false" (non booléen)', async () => {
  const secret = makeSecret();
  await withServer(secret, async (port) => {
    const res = await validPost(port, {
      budget: 500000,
      timelineDays: 30,
      preapproved: 'false',
    }, secret);
    assert.strictEqual(res.status, 400);
    assert.ok(res.body.fields.includes('preapproved'));
    // Must NOT echo the string value
    assert.ok(!JSON.stringify(res.body).includes('false'));
  });
});

test('400 — budget négatif', async () => {
  const secret = makeSecret();
  await withServer(secret, async (port) => {
    const res = await validPost(port, { budget: -100, timelineDays: 30, preapproved: false }, secret);
    assert.strictEqual(res.status, 400);
    assert.ok(res.body.fields.includes('budget'));
  });
});

test('400 — timelineDays manquant', async () => {
  const secret = makeSecret();
  await withServer(secret, async (port) => {
    const res = await validPost(port, { budget: 500000, preapproved: false }, secret);
    assert.strictEqual(res.status, 400);
    assert.ok(res.body.fields.includes('timelineDays'));
  });
});

test('405 — méthode GET sur le chemin correct', async () => {
  const secret = makeSecret();
  const logs = [];
  const server = createServer({ secret, log: (msg) => logs.push(msg) });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    const res = await new Promise((resolve, reject) => {
      const req = http.request(
        { host: '127.0.0.1', port, method: 'GET', path: '/webhooks/leads' },
        (r) => {
          const chunks = [];
          r.on('data', (c) => chunks.push(c));
          r.on('end', () => {
            let parsed;
            try { parsed = JSON.parse(Buffer.concat(chunks).toString()); } catch (_) { parsed = null; }
            resolve({ status: r.statusCode, headers: r.headers, body: parsed });
          });
        }
      );
      req.on('error', reject);
      req.end();
    });
    assert.strictEqual(res.status, 405);
    assert.strictEqual(res.body.error, 'method_not_allowed');
    assert.strictEqual(res.headers['allow'], 'POST');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('404 — chemin inconnu', async () => {
  const secret = makeSecret();
  await withServer(secret, async (port) => {
    const bodyStr = '{}';
    const res = await post(port, '/unknown/path', {
      'Content-Type': 'application/json',
      'X-Hub-Signature-256': sign(bodyStr, secret),
    }, bodyStr);
    assert.strictEqual(res.status, 404);
    assert.strictEqual(res.body.error, 'not_found');
  });
});

test('les journaux ne contiennent pas le corps, le nom, le courriel ni le secret', async () => {
  const secret = makeSecret();
  const logs = [];
  const server = createServer({ secret, log: (msg) => logs.push(msg) });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    const payload = {
      budget: 600000,
      timelineDays: 14,
      preapproved: true,
      name: 'Marie Tremblay',
      email: 'marie.tremblay@example.com',
      phone: '418-555-0199',
    };
    const bodyStr = JSON.stringify(payload);
    await post(port, '/webhooks/leads', {
      'Content-Type': 'application/json',
      'X-Hub-Signature-256': sign(bodyStr, secret),
    }, bodyStr);

    const allLogs = logs.join('\n');
    assert.ok(!allLogs.includes('Marie Tremblay'), 'le nom ne doit pas apparaître dans les logs');
    assert.ok(!allLogs.includes('marie.tremblay@example.com'), 'le courriel ne doit pas apparaître');
    assert.ok(!allLogs.includes('418-555-0199'), 'le téléphone ne doit pas apparaître');
    assert.ok(!allLogs.includes(secret), 'le secret ne doit pas apparaître');
    assert.ok(!allLogs.includes(bodyStr), 'le corps brut ne doit pas apparaître');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('les erreurs ne répètent pas les valeurs reçues', async () => {
  const secret = makeSecret();
  await withServer(secret, async (port) => {
    const res = await validPost(port, {
      budget: 'VALEUR_SENSIBLE',
      timelineDays: 30,
      preapproved: false,
    }, secret);
    assert.strictEqual(res.status, 400);
    assert.ok(!JSON.stringify(res.body).includes('VALEUR_SENSIBLE'));
  });
});

// SECURITY Finding 1: unknown_fields response must contain count, never field names
test('SEC — unknown_fields: réponse contient count, pas les noms de champs', async () => {
  const secret = makeSecret();
  await withServer(secret, async (port) => {
    const res = await validPost(port, {
      budget: 500000,
      timelineDays: 30,
      preapproved: true,
      callerChosenField: 'hostile-value',
      anotherField: 'another-hostile',
    }, secret);
    assert.strictEqual(res.status, 400);
    assert.strictEqual(res.body.error, 'unknown_fields');
    // Must have count, not fields array with names
    assert.strictEqual(res.body.count, 2, 'count doit être 2');
    assert.ok(!Object.prototype.hasOwnProperty.call(res.body, 'fields'), 'fields ne doit pas exister dans la réponse');
    // Must NOT echo caller-chosen field names
    const bodyStr = JSON.stringify(res.body);
    assert.ok(!bodyStr.includes('callerChosenField'), 'le nom de champ choisi par l\'appelant ne doit pas apparaître');
    assert.ok(!bodyStr.includes('anotherField'), 'le nom de champ choisi par l\'appelant ne doit pas apparaître');
  });
});

// SECURITY Finding 1: unknown_fields log must contain count, never field names
test('SEC — unknown_fields: journaux contiennent count, pas les noms de champs', async () => {
  const secret = makeSecret();
  const logs = [];
  const server = createServer({ secret, log: (msg) => logs.push(msg) });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    await validPost(port, {
      budget: 500000,
      timelineDays: 30,
      preapproved: true,
      sensitiveFieldName: 'hostile',
    }, secret);
    const allLogs = logs.join('\n');
    assert.ok(!allLogs.includes('sensitiveFieldName'), 'le nom de champ ne doit pas apparaître dans les journaux');
    assert.ok(allLogs.includes('count=1'), 'les journaux doivent contenir count=1');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

// SECURITY Finding 2: logs must NOT contain caller-chosen URL paths
test('SEC — 404: le chemin URL choisi par l\'appelant n\'apparaît pas dans les journaux', async () => {
  const secret = makeSecret();
  const logs = [];
  const server = createServer({ secret, log: (msg) => logs.push(msg) });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    const bodyStr = '{}';
    await post(port, '/pii-in-path/user@example.com', {
      'Content-Type': 'application/json',
      'X-Hub-Signature-256': sign(bodyStr, secret),
    }, bodyStr);
    const allLogs = logs.join('\n');
    assert.ok(!allLogs.includes('user@example.com'), 'le chemin URL ne doit pas apparaître dans les journaux');
    assert.ok(!allLogs.includes('/pii-in-path'), 'le chemin URL ne doit pas apparaître dans les journaux');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

// SECURITY Finding 2: logs must NOT contain caller-chosen URL paths on 405
test('SEC — 405: le chemin URL choisi par l\'appelant n\'apparaît pas dans les journaux', async () => {
  const secret = makeSecret();
  const logs = [];
  const server = createServer({ secret, log: (msg) => logs.push(msg) });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    await new Promise((resolve, reject) => {
      const req = http.request(
        { host: '127.0.0.1', port, method: 'DELETE', path: '/webhooks/leads' },
        (r) => { r.resume(); r.on('end', resolve); }
      );
      req.on('error', reject);
      req.end();
    });
    const allLogs = logs.join('\n');
    // The URL /webhooks/leads is known, but method is caller-chosen — however the
    // concern here is about the url variable being in the log format string.
    // Verify the log does not contain the url (/webhooks/leads in this case).
    assert.ok(!allLogs.includes('/webhooks/leads'), 'le chemin URL ne doit pas apparaître dans le journal 405');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
