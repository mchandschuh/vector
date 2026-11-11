# B0007-04 — Repair the P6 workflow-lease audit harness

## Contract

Repair `phase6_workflow_lease_test.js` so an unexpected claim result produces bounded,
actionable audit evidence instead of crashing on `result.attempt.state`. The harness must
validate the returned claim envelope before dereference, preserve the underlying failure,
and always execute teardown.

If the underlying claim behavior is also defective, record that as a separate bounded
failure after the harness no longer masks it. Do not make the assertion pass by accepting
an undefined result or weakening lease/token requirements.

## Affected artifacts

- `/home/michael/src/personal/vector/scripts/test/phase6_workflow_lease_test.js`;
- focused P6 lease tests or fixture helpers;
- B0007 evidence.

## Evidence

- injected/real claim success shape is checked before field access;
- missing/failed claim emits a safe diagnostic and non-zero strict result;
- successful B1/C1–C3 lease/token/expiry behavior remains proven;
- T1 teardown runs after both harness and domain failures;
- strict `audit:phase6-workflow-lease` passes in an uncontaminated Docker fixture.

## Dependencies

B0007-03 is required for a reliable aggregate rerun but not for unit/harness validation.

## Proposed commit

`B0007-04: Make workflow lease audit failures actionable`

## Status

Implemented and proven on 2026-09-22. The P6 lease audit now validates claim receipt shape
before dereferencing attempt/capability fields, catches assertion exceptions as bounded safe
diagnostics, and closes its PostgreSQL storage in teardown `finally`.

The historical P6 fixture now uses the explicit legacy claim contract, matching the existing
P6 worker and integration fixture. Capability-aware production claims remain unchanged.

Evidence:

- final focused Docker run: `/tmp/b0007-04-c2-1790040714-829772-logs/`;
- normal strict audit exited 0; B1, N1, B2, C1, C2, B3, C3, and T1 passed; all four lease
  invariants were proven;
- injected strict audit exited 1 with bounded `WORKFLOW_AUDIT_CLAIM_RECEIPT_INVALID` /
  `WORKFLOW_CLAIM_RECEIPT_INVALID`, no `TypeError`, and T1 passed;
- no-database reproduction also exited non-zero without a harness TypeError;
- Workflow lease service/repository unit tests passed 3/3;
- Docker container and data directory were absent after cleanup.

Implementation commits: `326418f` and `833d2e1`; evidence commit `5d3ef09`.