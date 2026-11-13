---
schema: vector-bugfix-step/v1
status: planned
bugfixId: B0056
stepUid: B0056-09
orderKey: "09000000"
hierarchyDepth: 1
mode: atomic
scopeState: pending
decompositionState: not-applicable
---

# B0056-09 — Remove obsolete AgentWork queue processing

## Status

`planned`

## Objective

Delete obsolete AgentWork-specific queue definitions, admission branches, output/result/materialization contracts, fixtures, audits, and SDLC-specific generic queue branches after the representative path passes.

## Dependencies

- `/home/michael/src/personal/vector/.docs/bugfixes/B0056/steps/B0056-08-*.md`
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
| INPUT-PREVIOUS | implementation | #result/B-0056-70000000 | Previous task output and dependency boundary. |

## Owned paths

- `src/`
- `modules/`
- `tests/`
- `scripts/`
- `.docs/`

## Implementation requirements

- Inventory AgentWork-specific queue and materialization references.
- Remove obsolete queue definitions, branches, schemas, fixtures, audits, and tests.
- Retain generic target, readiness, queue, lease, session, transaction, process, and disposition infrastructure.
- Run static and focused regression checks for deletion completeness.

## Planned changes

| Change | Type | Summary | Paths |
| --- | --- | --- | --- |
| CHANGE-AGENTWORK-REMOVAL | production-code | Delete obsolete AgentWork queue/output/materialization processing. | src/, modules/ |
| CHANGE-AGENTWORK-FIXTURES | test-code | Remove obsolete fixtures/audits and retain generic regression coverage. | tests/, scripts/ |

## Tests and invariant coverage

The implementation must add or update tests before claiming the step complete. Test-case references below are the required evidence boundary.

| Test case | Implementation path |
| --- | --- |
| #test-case/TC-REMOVAL | src/ |
| #test-case/TC-WORKFLOW | tests/ |

Relevant invariant ownership:

| Invariant | Tests owned by this step |
| --- | --- |
| INV-UNCERTAINTY | TC-WORKFLOW |
| INV-EXACT-TARGET | TC-WORKFLOW |

## Verification boundary

- Planned result state: `blocked`.
- Verification state: `not-run`.
- No implementation or runtime evidence is claimed by this preparation record.

## Explicit non-goals

- Do not broaden the task into a generic domain materializer.
- Do not expose VECTOR_WORK_SESSION_TOKEN in any output or persisted artifact.

## Commit

`B0056-C11: Remove obsolete AgentWork queue processing`

## Completion record

Record changed paths, test commands, invariant assertions, evidence tier, limitations, and commit hash before marking this step complete.
