// Baseline demo code: scores a broker lead from three simple signals.
// The demo task (see DEMO_ISSUE.md) adds input validation + reasons.
function scoreLead(lead) {
  let score = 0;
  if (lead.budget >= 500000) score += 40;
  else if (lead.budget >= 300000) score += 25;
  if (lead.timelineDays <= 30) score += 35;
  else if (lead.timelineDays <= 90) score += 20;
  if (lead.preapproved) score += 25;
  return score;
}

module.exports = { scoreLead };
