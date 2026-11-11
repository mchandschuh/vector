# B0053-07 — Start the AgentWork readiness supervisor

## Objective

Turn durable graph changes and activated AgentWork definitions into readiness-checked Workflow
queue entries without requiring a caller to invoke a command repeatedly.

## Design

- Run graph-journal consumption, definition cursor advancement, target discovery, readiness
  evaluation, and queue projection in the authoritative server.
- Process only active exact definition/module identities.
- Preserve idempotent discovery receipts and existing Workflow queue/lease authority.

## Implement

- Add a restart-safe server supervisor around existing AgentWork and Workflow services.
- Add lifecycle, cadence, pause, and shutdown controls.
- Keep domain semantics in trusted modules and generic scheduling in core.

## Test

- Cursor progression and replay after restart.
- Activation, pause, disable, and unavailable-provider behavior.
- No duplicate registrations or queue admission.
- Durable readiness state after server termination.

## Review

- Confirm no Janus/SDLC module ID branch is added to core.
- Confirm workers cannot advance readiness cursors.

## Commit

`B0053-C09: Add the server-owned AgentWork readiness supervisor`

## Completion record

- **Status:** implementation completed; fresh server restart and worker execution remain later
  B0053-C10/C11/C13 evidence.
- **Implementation:** composed `AgentWorkReadinessCycle` and `AgentWorkReadinessSupervisor` into the
  authoritative server, including exact trusted definition admission, durable activation/cursor CAS,
  bounded graph-journal discovery, exact provider/readiness bridge, Workflow registration/projection/
  queue transaction, receipt persistence, lifecycle controls, and bounded health facts.
- **Validation:** 26 focused C09/server/AgentWork tests, typecheck, lint, build, and diff checks passed.
  Strict `audit:agentwork-readiness` passed against a fresh explicitly prepared PostgreSQL database,
  proving bootstrap, cursor/receipt progression, queue admission, replay without duplication,
  unavailable-release fail-closed behavior, and teardown/absence.
- **Review limitations:** no fake lower-tier result is used to claim agent execution or process restart.