# B0058-04 — Verify SDLC compatibility and close the common-policy gate

## Objective

Migrate or adapt representative SDLC AgentWork definitions to the common trigger/structural
policy path and complete the B0058 regression/evidence gate.

## Required reading

- `/home/michael/src/personal/vector/.docs/bugfixes/B0058/README.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0058/.cline-iterate/prompt.md`
- All preceding B0058 steps and their completion records.
- Representative SDLC target/readiness providers and tests.
- Current B0056 prerequisite status and any accepted generic-contract replacement.

## Design

Use the smallest compatibility migration that proves common core mechanics do not alter SDLC
semantic decisions. Preserve provider-owned reason codes, dependency invalidation, readiness
outcomes, execution requirements, and scheduling order.

## Implement

- Update representative SDLC definitions/configuration only as required by the proven common
  policy contracts.
- Repair regressions discovered by the gate; do not add habits behavior or namespace execution.
- Update documentation/provenance for migrated definitions.

## Test

- Full affected SDLC/module/unit suite.
- Fresh PostgreSQL readiness/reconciliation/claim tests.
- Negative authority and no-semantic-bypass tests.
- YAML source-integrity/reload/teardown tests.
- Typecheck, lint, build, diff, and applicable strict audit suites.

## Review

- Common event/structural mechanics are proven generic.
- SDLC semantic readiness remains in `modules/sdlc`.
- B0059 can consume the namespace/bootstrap configuration without changing this gate.
- All residual failures have exact owners and next actions.

## Commit

`B0058-C05: Verify common AgentWork policy compatibility`

## Completion record

Record exact commands/results, evidence tier, residual blockers, and commit hash. Do not mark
B0058 complete if a required fresh database or source-integrity gate is unavailable.
