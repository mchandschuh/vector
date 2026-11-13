---
schema: vector-bugfix-step/v1
status: planned
bugfixId: B0056
stepUid: B0056-04
orderKey: "04000000"
hierarchyDepth: 1
mode: atomic
scopeState: pending
decompositionState: not-applicable
---

# B0056-04 — Implement target/readiness admission and queue projection

## Status

`planned`

## Objective

Implement journal selection, parameterized target/readiness providers, exact versions, freshness, admission deduplication, and reuse of lease recovery.

## Dependencies

- `/home/michael/src/personal/vector/.docs/bugfixes/B0056/steps/B0056-03-*.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0056/steps/B0056-02-define-dispatch-work-session-and-test-strategy.md`
- `/home/michael/src/personal/vector/.docs/work-queues/work-queue-dispatch-refactor.md`

## Change intent

- **Change intent:** `refactor`
- **Change types:** `production-code`, `test-code`

## Inputs

| ID | Kind | Reference | Purpose |
| --- | --- | --- | --- |
| INPUT-STRATEGY | testStrategy | #result/B-0056-10000000 | Required invariant and test coverage strategy. |
| INPUT-DESIGN | design | #artifact/work-queue-dispatch-refactor | Approved dispatch and queue boundary. |
| INPUT-PREVIOUS | implementation | #result/B-0056-20000000 | Previous task output and dependency boundary. |

## Owned paths

- `src/core/workflow/`
- `src/core/queue/`
- `src/core/`

## Implementation requirements

- Implement journal/event selection and parameterized providers.
- Resolve exact record-version targets and readiness reason codes.
- Project and deduplicate queue items with immutable identity.
- Reuse claim, heartbeat, expiry, fencing, and recovery behavior.

## Planned changes

| Change | Type | Summary | Paths |
| --- | --- | --- | --- |
| CHANGE-ADMISSION | production-code | Add exact-target/readiness admission and queue projection. | src/core/ |
| CHANGE-QUEUE-TESTS | test-code | Add admission, freshness, deduplication, and lease regression coverage. | tests/ |

## Tests and invariant coverage

The implementation must add or update tests before claiming the step complete. Test-case references below are the required evidence boundary.

| Test case | Implementation path |
| --- | --- |
| #test-case/TC-DISPATCH | src/core/ |
| #test-case/TC-LEASE | tests/ |

Relevant invariant ownership:

| Invariant | Tests owned by this step |
| --- | --- |
| INV-EXACT-TARGET | TC-DISPATCH, TC-LEASE |

## Verification boundary

- Planned result state: `blocked`.
- Verification state: `not-run`.
- No implementation or runtime evidence is claimed by this preparation record.

## Explicit non-goals

- Do not broaden the task into a generic domain materializer.
- Do not expose VECTOR_WORK_SESSION_TOKEN in any output or persisted artifact.

## Commit

`B0056-C06: Implement target/readiness admission and queue projection`

## Completion record

Record changed paths, test commands, invariant assertions, evidence tier, limitations, and commit hash before marking this step complete.
