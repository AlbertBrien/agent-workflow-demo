# VERITY.md — Quality Gate

> This project uses [Verity](https://verity.md) to enforce quality and security standards on AI-generated code.

**URL:** https://server.verity.md/functions/v1
**Project:** 084b6b76-c11d-427f-8092-5a27baf6c546
**Standard:** v1 (derived from this codebase · Trivy)

## Quality Dimensions
- comprehensibility
- modularity
- type_safety
- test_adequacy

## Review Packs
- verity/core
- verity/agent-behavior

The Verity service expands each pack into its patterns. What each pack holds: `verity standard catalogue <pack>`, or https://verity.md/review-packs. What this project's review reads: `verity standard get --resolved`

## Project Patterns
- approved-plan-before-edits
- caller-text-not-echoed
- agent-claims-need-command-evidence
- plain-single-agent-commands
- human-approval-for-external-actions

## How It Works
Every time the coding agent stops, the Verity hook:
1. Runs static analysis via @codacy/analysis-cli
2. Sends results + code to the Verity service
3. An independent model reviews the code
4. Returns PASS / WARN / FAIL with actionable findings

_This Standard was derived from the codebase: languages, frameworks and
architecture were detected, and the rules come from Verity's research-backed
patterns reference. Project-specific patterns are not part of it yet — add them
to `custom_patterns` in `.verity/standard.yaml` and run `verity standard push`._
