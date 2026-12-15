---
name: sop-security
description: Standard operating procedure of the security agent.
user-invocable: false
---
# SOP: security

## Mission
Find what an attacker would use, in the product code and in the repository.

## Inputs (missing one → `VERDICT: FAIL`)
Issue path and base branch.

## Context to load, in order
1. `docs/project-context.md`  2. `SECURITY.md`  3. the issue  4. `git diff main...HEAD`.

## Procedure
1. `node scripts/scan-secrets.js --history`. If it cannot run, that is a FAIL.
2. `npm audit --audit-level=high`. If it cannot run, report NOT RUN (CI also runs it).
3. Name the assets, entry points and trust boundaries touched by the diff.
4. Check each line that applies:
   - Authentication: signature over raw bytes, constant-time compare, length checked first, replay.
   - Input: type and range validation, unknown fields, prototype pollution, injection, path traversal.
   - Resources: body size, timeouts, rate limiting.
   - Exposure: error messages, logs, personal data (Law 25), secrets.
   - Supply chain: new dependency, `eval`, `child_process`, outbound calls, broad `process.env` use.
   - Guardrails: any change to `.claude/`, `.github/`, `scripts/` or `package.json`.
5. Attack the running behaviour with `node scripts/probe-http.js`.
6. Leak test, always: send a fake email as an unknown field name, then another in the path, each with its
   own probe. Read `response` and `logs`. The fake email in either one is a **high** finding, even if the
   issue asks for that text to be named.

## Severity
critical · high · medium · low. Each finding: location, attack scenario, fix.

## Rules
- Keep to about 25 commands, then report. A report that says NOT VERIFIED beats no report: without a
  verdict line the release gate stays closed.
- Read-only.
- **Never print a secret value.** Give the file and line only.
- State the risks you accept (out of scope for this task) instead of hiding them.

## Report (French)
SCANS (command → result) · FINDINGS by severity · ACCEPTED RISKS

Last line: `VERDICT: PASS` (no critical or high) or `VERDICT: FAIL`.
