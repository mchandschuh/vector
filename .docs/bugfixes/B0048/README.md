# B0048 — Complete explicit-live aggregate artifact teardown
## STATUS: COMPLETED_EVIDENCE_DOCUMENTED

## Objective

Ensure the aggregate wrapper removes every temporary event/conversation artifact owned by its
unique live run ID, not only two hard-coded Phase 08 event-log names.

## Observed defect

After explicit-live run `audit-log-all-1790874470-49339`, container/data/evidence teardown
passed, but Phase 09 owner event/conversation files remained under
`/tmp/audit-log-all-1790874470-49339-*`. They were inspected, removed by exact prefix, and
verified absent.

## Scope

- Remove `/tmp/${RUN_ID}-*` through the wrapper's privileged cleanup path.
- Verify no artifact with that unique prefix remains.
- Preserve separate evidence-file and database-directory checks.

## Non-goals

- Do not remove files outside the unique aggregate run prefix.
- Do not alter live owner receipt, logging, or evidence validation semantics.

## Plan

| Commit | Outcome | Validation | Subject |
| --- | --- | --- | --- |
| C1 | Unique-prefix cleanup and regression coverage. | wrapper contract audit; shell syntax; diff check | `B0048-C1: Complete live aggregate artifact teardown` |
| C2 | Prove aggregate teardown removes the full unique run prefix. | fresh explicit-live aggregate; direct absence check | `B0048-C2: Validate live aggregate artifact teardown` |

## Status

C1 implementation passed shell syntax, the strict aggregate-runner mode audit, the live runner
contract test, and diff checks. C2 explicit-live aggregate `audit-log-all-1790875788-109498`
passed all 178 owners and reported
`container_absent=true data_absent=true evidence_absent=true artifacts_absent=true`; direct
checks independently confirmed the same unique run prefix was absent.