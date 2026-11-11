# B0028-01 — Record P9-76 live fixture admission defect

## Objective

Record the fresh live-owner reproduction, distinguish it from the prior model/tool-loop
failure, and define the narrow repair before source edits.

## Reproduction

- Owner: `npm run audit:phase9-p9-76-test-planner-live -- --allow-live-agents --strict`
- Fixture: fresh disposable PostgreSQL container, explicit database arguments.
- Result: H1/H2/H3 passed; owner stopped with `P9_TEST_PLANNER_TARGET_NOT_CLAIMED`.
- Provider transport: not reached.
- Conversation/event artifacts: not created because the owner creates them only after
  successful claim.
- Container: removed by the wrapper.
- Data directory: container-owned residue required privileged cleanup.

## Root cause

The owner seeds `refs.product` with logical type `feature`, but
`RepositoryBoundPlanningWorkflowReadinessProvider` requires the referenced record to be
logical type `product`. Reconciliation therefore returns a blocked decision with
`PRODUCT_INPUT_INVALID`, leaving no queue entry to claim.

## Planned commit

`B0028-C1: Record P9-76 live fixture admission defect`

## Status

`proven` for reproduction and root-cause classification at manual inspection/audit-log
tier. No source edit is included in this step.
