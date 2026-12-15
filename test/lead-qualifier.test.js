'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const { scoreLead } = require('../src/lead-qualifier');

// ---------------------------------------------------------------------------
// Valid leads
// ---------------------------------------------------------------------------

test('score 100 — budget >= 500 000, délai <= 30, pré-approuvé', () => {
  const result = scoreLead({ budget: 600000, timelineDays: 14, preapproved: true });
  assert.strictEqual(result.score, 100);
  assert.ok(Array.isArray(result.reasons));
  assert.strictEqual(result.reasons.length, 3);
  assert.ok(result.reasons.includes('Budget supérieur à 500 000 $'));
  assert.ok(result.reasons.includes('Délai de 30 jours ou moins'));
  assert.ok(result.reasons.includes('Pré-approuvé par un prêteur'));
});

test('score 0 — budget faible, délai très long, non pré-approuvé', () => {
  const result = scoreLead({ budget: 100000, timelineDays: 365, preapproved: false });
  assert.strictEqual(result.score, 0);
  assert.deepStrictEqual(result.reasons, []);
});

test('score 25+20 = 45 — budget entre 300 000 et 500 000, délai entre 31 et 90 jours', () => {
  const result = scoreLead({ budget: 400000, timelineDays: 60, preapproved: false });
  assert.strictEqual(result.score, 45);
  assert.ok(result.reasons.includes('Budget entre 300 000 $ et 500 000 $'));
  assert.ok(result.reasons.includes('Délai entre 31 et 90 jours'));
});

test('champs optionnels (name, email, phone) sont permis', () => {
  const result = scoreLead({
    budget: 500000,
    timelineDays: 30,
    preapproved: true,
    name: 'Test Utilisateur',
    email: 'test@example.com',
    phone: '514-555-0100',
  });
  assert.strictEqual(result.score, 100);
});

// ---------------------------------------------------------------------------
// Invalid leads — must throw
// ---------------------------------------------------------------------------

test('throw si preapproved est la chaîne "true" (non booléen)', () => {
  assert.throws(
    () => scoreLead({ budget: 500000, timelineDays: 30, preapproved: 'true' }),
    (err) => {
      assert.strictEqual(err.code, 'invalid_fields');
      assert.ok(err.fields.includes('preapproved'));
      return true;
    }
  );
});

test('throw si preapproved est la chaîne "false"', () => {
  assert.throws(
    () => scoreLead({ budget: 500000, timelineDays: 30, preapproved: 'false' }),
    (err) => {
      assert.ok(err.fields.includes('preapproved'));
      return true;
    }
  );
});

test('throw si preapproved est 1 (nombre)', () => {
  assert.throws(
    () => scoreLead({ budget: 500000, timelineDays: 30, preapproved: 1 }),
    (err) => {
      assert.ok(err.fields.includes('preapproved'));
      return true;
    }
  );
});

test('throw si budget est négatif', () => {
  assert.throws(
    () => scoreLead({ budget: -1000, timelineDays: 30, preapproved: false }),
    (err) => {
      assert.ok(err.fields.includes('budget'));
      return true;
    }
  );
});

test('throw si budget est zéro', () => {
  assert.throws(
    () => scoreLead({ budget: 0, timelineDays: 30, preapproved: false }),
    (err) => {
      assert.ok(err.fields.includes('budget'));
      return true;
    }
  );
});

test('throw si budget est Infinity', () => {
  assert.throws(
    () => scoreLead({ budget: Infinity, timelineDays: 30, preapproved: false }),
    (err) => {
      assert.ok(err.fields.includes('budget'));
      return true;
    }
  );
});

test('throw si timelineDays est négatif', () => {
  assert.throws(
    () => scoreLead({ budget: 500000, timelineDays: -5, preapproved: false }),
    (err) => {
      assert.ok(err.fields.includes('timelineDays'));
      return true;
    }
  );
});

test('throw si timelineDays est zéro', () => {
  assert.throws(
    () => scoreLead({ budget: 500000, timelineDays: 0, preapproved: false }),
    (err) => {
      assert.ok(err.fields.includes('timelineDays'));
      return true;
    }
  );
});

test('throw si budget est une chaîne', () => {
  assert.throws(
    () => scoreLead({ budget: '500000', timelineDays: 30, preapproved: false }),
    (err) => {
      assert.ok(err.fields.includes('budget'));
      return true;
    }
  );
});

test('throw si champ inconnu présent — code unknown_fields', () => {
  assert.throws(
    () => scoreLead({ budget: 500000, timelineDays: 30, preapproved: false, injectMe: 'x' }),
    (err) => {
      assert.strictEqual(err.code, 'unknown_fields');
      return true;
    }
  );
});

// SECURITY: unknown_fields must report count only, never the caller-chosen names
test('SEC — unknown_fields: count fourni, noms de champs non exposés', () => {
  assert.throws(
    () => scoreLead({ budget: 500000, timelineDays: 30, preapproved: false, evilField: 'x', anotherEvil: 'y' }),
    (err) => {
      assert.strictEqual(err.code, 'unknown_fields');
      assert.strictEqual(err.count, 2, 'count doit être 2');
      assert.ok(!Object.prototype.hasOwnProperty.call(err, 'fields'), 'la propriété fields ne doit pas exister');
      return true;
    }
  );
});

test('throw si lead est null', () => {
  assert.throws(() => scoreLead(null));
});

test('throw si lead est un tableau', () => {
  assert.throws(() => scoreLead([]));
});

test('throw si budget manquant', () => {
  assert.throws(
    () => scoreLead({ timelineDays: 30, preapproved: false }),
    (err) => {
      assert.ok(err.fields.includes('budget'));
      return true;
    }
  );
});

test('throw si plusieurs champs invalides — tous listés', () => {
  assert.throws(
    () => scoreLead({ budget: -1, timelineDays: -1, preapproved: 'oui' }),
    (err) => {
      assert.strictEqual(err.code, 'invalid_fields');
      assert.ok(err.fields.includes('budget'));
      assert.ok(err.fields.includes('timelineDays'));
      assert.ok(err.fields.includes('preapproved'));
      return true;
    }
  );
});
