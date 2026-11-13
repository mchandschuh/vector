---
schema: vector-bugfix-step/v1
status: planned
bugfixId: B0056
stepUid: B0056-07
orderKey: "07000000"
hierarchyDepth: 1
mode: atomic
scopeState: pending
decompositionState: not-applicable
---

# B0056-07 — Implement trusted process invocation and disposition handling

## Status

`planned`

## Objective

Implement bounded trusted process execution, work-session injection, monitoring, lease-loss termination, commit/rollback ordering, and truthful dispositions.

## Dependencies

- `/home/michael/src/personal/vector/.docs/bugfixes/B0056/steps/B0056-06-*.md`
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
| INPUT-PREVIOUS | implementation | #result/B-0056-50000000 | Previous task output and dependency boundary. |

## Owned paths

- `src/core/workflow/`
- `src/server/`
- `scripts/`
- `tests/`

## Implementation requirements

- Execute shell commands with separate command/arguments and per-attempt input file.
- Inject only authoritative work-session environment and bound stdout/stderr monitoring.
- Terminate or fence on timeout and lease loss.
- Commit successful exits and roll back safe non-zero exits.
- Map uncertainty to executed-not-recorded without inferring external rollback.

## Planned changes

| Change | Type | Summary | Paths |
| --- | --- | --- | --- |
| CHANGE-PROCESS | production-code | Add trusted process lifecycle and work-session environment injection. | src/core/ |
| CHANGE-DISPOSITION | production-code | Add commit/rollback/disposition mapping including uncertainty. | src/core/, src/server/ |
| CHANGE-PROCESS-TESTS | test-code | Add success, failure, timeout, lease-loss, and uncertainty tests. | tests/ |

## Tests and invariant coverage

The implementation must add or update tests before claiming the step complete. Test-case references below are the required evidence boundary.

| Test case | Implementation path |
| --- | --- |
| #test-case/TC-LIFECYCLE | tests/ |
| #test-case/TC-TRANSPORT | tests/ |

Relevant invariant ownership:

| Invariant | Tests owned by this step |
| --- | --- |
| INV-NO-FALLBACK | TC-TRANSPORT |
| INV-NO-TOKEN-LEAK | TC-TRANSPORT |
| INV-IDS-NO-AUTH | TC-LIFECYCLE |
| INV-LOCAL-FAIL | TC-TRANSPORT |
| INV-UNCERTAINTY | TC-LIFECYCLE |

## Verification boundary

- Planned result state: `blocked`.
- Verification state: `not-run`.
- No implementation or runtime evidence is claimed by this preparation record.

## Explicit non-goals

- Do not broaden the task into a generic domain materializer.
- Do not expose VECTOR_WORK_SESSION_TOKEN in any output or persisted artifact.

## Commit

`B0056-C09: Implement trusted process invocation and disposition handling`

## Completion record

Record changed paths, test commands, invariant assertions, evidence tier, limitations, and commit hash before marking this step complete.
