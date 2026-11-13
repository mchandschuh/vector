---
schema: vector-bugfix-step/v1
status: planned
bugfixId: B0056
stepUid: B0056-05
orderKey: "05000000"
hierarchyDepth: 1
mode: atomic
scopeState: pending
decompositionState: not-applicable
---

# B0056-05 — Implement lease-associated work sessions and transaction authority

## Status

`planned`

## Objective

Bind each claimed attempt/lease to a server-owned session transaction with token issuance, validation, commit/rollback, fencing, uncertainty, and redaction.

## Dependencies

- `/home/michael/src/personal/vector/.docs/bugfixes/B0056/steps/B0056-04-*.md`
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
| INPUT-PREVIOUS | implementation | #result/B-0056-30000000 | Previous task output and dependency boundary. |

## Owned paths

- `src/core/workflow/`
- `src/server/`
- `src/core/`

## Implementation requirements

- Create session state bound to dispatch, target, attempt, lease, and fencing token.
- Issue session endpoint and token without persisting or logging the token.
- Validate token to session to attempt to lease to active fencing state.
- Implement mutation attachment, commit, rollback, fencing, and uncertainty states.

## Planned changes

| Change | Type | Summary | Paths |
| --- | --- | --- | --- |
| CHANGE-SESSION | production-code | Add lease-associated session and transaction authority. | src/core/, src/server/ |
| CHANGE-SESSION-TESTS | test-code | Add context validation, token redaction, commit/rollback, and uncertainty tests. | tests/ |

## Tests and invariant coverage

The implementation must add or update tests before claiming the step complete. Test-case references below are the required evidence boundary.

| Test case | Implementation path |
| --- | --- |
| #test-case/TC-LEASE | tests/ |
| #test-case/TC-CONTEXT | tests/ |
| #test-case/TC-LIFECYCLE | tests/ |

Relevant invariant ownership:

| Invariant | Tests owned by this step |
| --- | --- |
| INV-NO-FALLBACK | TC-CONTEXT |
| INV-NO-TOKEN-LEAK | TC-CONTEXT |
| INV-IDS-NO-AUTH | TC-CONTEXT, TC-LIFECYCLE |
| INV-LOCAL-FAIL | TC-CONTEXT |
| INV-UNCERTAINTY | TC-LIFECYCLE |
| INV-EXACT-TARGET | TC-LEASE |

## Verification boundary

- Planned result state: `blocked`.
- Verification state: `not-run`.
- No implementation or runtime evidence is claimed by this preparation record.

## Explicit non-goals

- Do not broaden the task into a generic domain materializer.
- Do not expose VECTOR_WORK_SESSION_TOKEN in any output or persisted artifact.

## Commit

`B0056-C07: Implement lease-associated work sessions and transaction authority`

## Completion record

Record changed paths, test commands, invariant assertions, evidence tier, limitations, and commit hash before marking this step complete.
