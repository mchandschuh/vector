# B0024-04 — Persist terminal correction state in the proposal controller

## Objective

Extract reusable proposal-attempt ownership so terminal feedback cannot be replaced by
stale retryable feedback and no calls continue after terminal state.

## Required work

- Add `TestPlannerProposalAttemptController.mjs` with immutable terminal result state.
- Own attempt count, retryable/terminal classification, validation dispatch, and cleanup
  request coordination.
- Replace P9-76 inline attempt ownership with the controller.
- Keep expected terminal validation feedback schema-valid and non-throwing through Cline.

## Acceptance criteria

- Terminal response persists across later reads.
- No validation or tool calls occur after terminal state.
- Cleanup is requested exactly once.
- Retryable feedback permits bounded correction; terminal feedback does not.
- Unexpected errors preserve existing failure behavior.

## Planned commit

`B0024-C4 — Persist terminal agent correction state`

## Implementation evidence

- Added `TestPlannerProposalAttemptController.mjs` with bounded attempt counting,
  immutable first terminal-result persistence, retryable/terminal classification, and
  memoized exactly-once cleanup coordination.
- Replaced the P9-76 owner’s stale inline proposal variable/attempt counter with the
  controller. The host no longer admits the proposal operation after terminal state and
  exposes the controller’s terminal result through the adapter without invoking host
  validation again.
- Added direct adapter coverage proving a removed operation returns a schema-validated
  host-owned terminal result without invoking the host executor.

## Validation

- Focused controller/adapter suite — 22 tests passed.
- Typecheck, owner/controller syntax checks, and `git diff --check` passed.
- Strict P8-12 adapter audit and strict P9-76 milestone gate passed.
- Fresh disposable PostgreSQL fixture: strict P9-78 and P9-79 owners passed all
  invariants and verified PostgreSQL/Git/session/telemetry absence after teardown.

Status: `implemented-unproven` for the generic/controller boundary. Provider-backed P9-76
completion remains C5 evidence and is not inferred from provider-free owner results.
