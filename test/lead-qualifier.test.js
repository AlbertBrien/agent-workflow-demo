const { test } = require('node:test');
const assert = require('node:assert');
const { scoreLead } = require('../src/lead-qualifier');

test('strong lead scores 100', () => {
  assert.strictEqual(
    scoreLead({ budget: 600000, timelineDays: 14, preapproved: true }),
    100
  );
});

test('weak lead scores low', () => {
  assert.strictEqual(
    scoreLead({ budget: 100000, timelineDays: 365, preapproved: false }),
    0
  );
});
