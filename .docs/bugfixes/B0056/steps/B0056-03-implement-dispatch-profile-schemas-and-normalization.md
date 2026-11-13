---
schema: vector-bugfix-step/v1
status: planned
bugfixId: B0056
stepUid: B0056-03
orderKey: "03000000"
hierarchyDepth: 1
mode: atomic
scopeState: pending
decompositionState: not-applicable
---

# B0056-03 — Implement dispatch/profile schemas and normalization

## Status

`planned`

## Objective

Implement closed versioned dispatch definitions, profiles, provider resolution, immutable expanded identity, and reserved-variable protection.

## Dependencies

- `/home/michael/src/personal/vector/.docs/bugfixes/B0056/steps/B0056-02-*.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0056/steps/B0056-02-define-dispatch-work-session-and-test-strategy.md`
- `/home/michael/src/personal/vector/.docs/work-queues/work-queue-dispatch-refactor.md`

## Change intent

- **Change intent:** `refactor`
- **Change types:** `production-code`, `test-code`, `configuration`, `schema`

## Inputs

| ID | Kind | Reference | Purpose |
| --- | --- | --- | --- |
| INPUT-STRATEGY | testStrategy | #result/B-0056-10000000 | Required invariant and test coverage strategy. |
| INPUT-DESIGN | design | #artifact/work-queue-dispatch-refactor | Approved dispatch and queue boundary. |
| INPUT-PREVIOUS | implementation | #result/B-0056-10000000 | Previous task output and dependency boundary. |

## Owned paths

- `src/core/workflow/`
- `src/core/config/`
- `src/`

## Implementation requirements

- Create versioned dispatch/profile schemas and normalized DTOs.
- Validate provider IDs and bounded parameters.
- Persist expanded definitions and descriptor digest.
- Reject overrides of VECTOR_WORK_* variables.

## Planned changes

| Change | Type | Summary | Paths |
| --- | --- | --- | --- |
| CHANGE-DISPATCH | schema | Add closed versioned dispatch/profile contracts. | src/core/ |
| CHANGE-NORMALIZATION | production-code | Add normalization, provider resolution, expanded identity, and reserved context protection. | src/core/ |

## Tests and invariant coverage

The implementation must add or update tests before claiming the step complete. Test-case references below are the required evidence boundary.

| Test case | Implementation path |
| --- | --- |
| #test-case/TC-DISPATCH | src/core/ |

Relevant invariant ownership:

| Invariant | Tests owned by this step |
| --- | --- |
| INV-EXACT-TARGET | TC-DISPATCH |

## Verification boundary

- Planned result state: `blocked`.
- Verification state: `not-run`.
- No implementation or runtime evidence is claimed by this preparation record.

## Explicit non-goals

- Do not broaden the task into a generic domain materializer.
- Do not expose VECTOR_WORK_SESSION_TOKEN in any output or persisted artifact.

## Commit

`B0056-C05: Implement dispatch/profile schemas and normalization`

## Completion record

Record changed paths, test commands, invariant assertions, evidence tier, limitations, and commit hash before marking this step complete.
