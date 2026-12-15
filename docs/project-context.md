# Project context

The one file to rewrite when this team moves to another project.

## Product
A demo lead-intake service for a fictional real-estate broker. It receives leads by webhook,
validates them and scores them. No real client data, no database, no deployment.

## Stack
Node 24, CommonJS, `node:http`, `node:crypto`, `node:test`. **Zero runtime dependencies.**

## Layout
| Path | Content | Who changes it |
|---|---|---|
| `src/`, `test/` | product code and tests | builder, inside the approved scope |
| `issues/` | tasks | human |
| `scripts/`, `test/guardrails/`, `.claude/`, `.github/`, `package*.json` | guardrails | human only |

## Commands
- `npm test`
- `node scripts/probe.js src/lead-qualifier.js scoreLead '{"budget":1}'` calls one function with JSON input.
- `node scripts/probe-http.js '{"sign":"wrong"}'` sends one request to the webhook and shows status, body and logs.
- `node scripts/scan-secrets.js --history`

## Conventions
- Conventional commits. Branches `feat/<slug>` or `fix/<slug>`.
- HTTP errors are JSON: `{ "error": "<code>", "fields": ["..."] }`. Never echo received values.
- User-facing text is French. No new dependency without human approval.

## Data classification
- Lead name, email, phone: personal information (Québec Law 25). Never logged, never in errors,
  never real people in tests.
- `LEAD_WEBHOOK_SECRET`: secret. Environment only.
