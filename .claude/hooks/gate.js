#!/usr/bin/env node
'use strict';
// SubagentStop hook: enforces each agent's report contract and records verdicts for the release gate.
// Verdicts are written here, by code, so no agent can write its own approval.
try {
  const lib = require('./lib');
  const input = lib.readInput();
  const agent = input.agent_type;
  if (lib.POLICY.agents[agent] && !lib.handedBack(input.agent_id)) {
    const report = lib.handleReport(agent, input.agent_id, input.last_assistant_message, 'stop');
    if (!report.ok) {
      if (!input.stop_hook_active) {
        process.stderr.write(`Report rejected: ${report.reason}\n`);
        process.exit(2);
      }
      if (lib.POLICY.gateAgents.includes(agent)) lib.recordGate(agent, input.agent_id, 'FAIL');
    }
  }
} catch (error) {
  process.stderr.write(`Gate hook failed: ${error.message}\n`);
  process.exit(2);
}
