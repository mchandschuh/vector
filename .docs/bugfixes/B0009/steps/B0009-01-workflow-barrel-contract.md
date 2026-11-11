# B0009-01 — Reconcile the Workflow public barrel contract

## Status

Planned.

## Objective

Freeze the smallest accurate public export contract for the Workflow runner types before
editing `src/core/workflow/index.ts`.

## Findings

- The typecheck failure is a public-barrel/export ownership defect, not a product-boundary
  or PostgreSQL behavior defect.
- `WorkflowRunnerControlFacade`, `WorkflowRunnerClaimReceipt`,
  `WorkflowRunnerAttemptReceipt`, and `WorkflowRunnerTargetReceipt` are defined by
  `WorkflowRunnerControlService.ts`.
- `WorkflowRunnerSessionState`, `WorkflowRunnerOutcome`, `WorkflowRunnerDisposition`,
  `WorkflowRunnerSession`, and `WorkflowRunnerSessionRepository` are defined by
  `PostgresWorkflowRunnerSessionRepository.ts`.
- The stale names `StartWorkflowRunnerSessionRequest`, `WorkflowRunnerSessionReceipt`,
  `WorkflowRunnerSessionFacade`, `WorkflowRunnerCompletionReceipt`,
  `WorkflowRunnerFailureReceipt`, and `WorkflowRunnerObservationReceipt` have no
  implementation or consumer and must be removed rather than fabricated.

## Contract

1. `src/core/workflow/index.ts` must not import runner types from `contracts.ts` unless
   they are actually defined there.
2. Implemented runner-control types remain available from their defining module and, if
   the workflow barrel is part of their intended public surface, are re-exported from
   `WorkflowRunnerControlService.ts`.
3. Implemented session types remain available from their defining repository module; a
   barrel re-export is allowed only when it does not create a circular dependency or
   expose an unintended storage port.
4. No new type or façade is introduced solely to make the compiler accept stale exports.
5. Runtime behavior and the existing `src/core/contracts/index.ts` public contract remain
   unchanged except for correcting references to implemented types.

## Required review

- Compare `src/core/workflow/index.ts` with all defining modules.
- Compare P8-09, P8-11, and P8-16 ownership in `.docs/workflows/sdlc/phases/08/`.
- Inspect consumers before deciding whether session types require a barrel export.
- Confirm no migration, module DDL, or authority-boundary change is needed.

## Evidence

Required evidence is documentation/source review (`manual inspection`) recorded in the
B0009 current-task dossier before B0009-02 source edits begin.

## Planned commit

```text
B0009-01: Define Workflow barrel export contract
```