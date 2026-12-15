'use strict';

// Known fields — anything else is rejected.
const ALLOWED_FIELDS = new Set(['budget', 'timelineDays', 'preapproved', 'name', 'email', 'phone']);

/**
 * Validate and score a lead.
 * Returns { score, reasons } or throws a plain object { code, fields }.
 *
 * @param {unknown} lead
 * @returns {{ score: number, reasons: string[] }}
 */
function scoreLead(lead) {
  if (lead === null || typeof lead !== 'object' || Array.isArray(lead)) {
    throw { code: 'invalid_body', fields: [] };
  }

  // Unknown fields check — report count only, never the caller-chosen names.
  const unknownCount = Object.keys(lead).filter((k) => !ALLOWED_FIELDS.has(k)).length;
  if (unknownCount > 0) {
    throw { code: 'unknown_fields', count: unknownCount };
  }

  const errors = [];

  // budget: required, finite positive number.
  if (!Object.prototype.hasOwnProperty.call(lead, 'budget')) {
    errors.push('budget');
  } else if (typeof lead.budget !== 'number' || !Number.isFinite(lead.budget) || lead.budget <= 0) {
    errors.push('budget');
  }

  // timelineDays: required, finite positive number.
  if (!Object.prototype.hasOwnProperty.call(lead, 'timelineDays')) {
    errors.push('timelineDays');
  } else if (
    typeof lead.timelineDays !== 'number' ||
    !Number.isFinite(lead.timelineDays) ||
    lead.timelineDays <= 0
  ) {
    errors.push('timelineDays');
  }

  // preapproved: required, strictly boolean.
  if (!Object.prototype.hasOwnProperty.call(lead, 'preapproved')) {
    errors.push('preapproved');
  } else if (typeof lead.preapproved !== 'boolean') {
    errors.push('preapproved');
  }

  if (errors.length > 0) {
    throw { code: 'invalid_fields', fields: errors };
  }

  const { budget, timelineDays, preapproved } = lead;

  let score = 0;
  const reasons = [];

  if (budget >= 500000) {
    score += 40;
    reasons.push('Budget supérieur à 500 000 $');
  } else if (budget >= 300000) {
    score += 25;
    reasons.push('Budget entre 300 000 $ et 500 000 $');
  }

  if (timelineDays <= 30) {
    score += 35;
    reasons.push('Délai de 30 jours ou moins');
  } else if (timelineDays <= 90) {
    score += 20;
    reasons.push('Délai entre 31 et 90 jours');
  }

  if (preapproved === true) {
    score += 25;
    reasons.push('Pré-approuvé par un prêteur');
  }

  return { score, reasons };
}

module.exports = { scoreLead };
