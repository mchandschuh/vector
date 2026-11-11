# B0009 — Repair Workflow public barrel exports and typecheck
## STATUS: COMPLETED_EVIDENCE_DOCUMENTED

## Objective

Repair the pre-existing Workflow public-barrel defect that prevents `npm run typecheck`
from compiling. `src/core/workflow/index.ts` currently re-exports runner names from
`./contracts.js` even though the implemented runner-control types live in
`WorkflowRunnerControlService.ts`, the implemented session types live in
`PostgresWorkflowRunnerSessionRepository.ts`, and several listed names do not exist
anywhere in the implementation.

B0009 will restore an accurate, backward-compatible public export surface, prove that
the affected Workflow capabilities remain available, and remove the typecheck blocker
without introducing unimplemented runner APIs.

## Defect

The current `npm run typecheck` failure is:

```text
src/core/workflow/index.ts(1): Module './contracts.js' has no exported member
WorkflowRunnerSessionState, WorkflowRunnerSession, StartWorkflowRunnerSessionRequest,
WorkflowRunnerSessionReceipt, WorkflowRunnerSessionFacade,
WorkflowRunnerControlFacade, WorkflowRunnerClaimReceipt,
WorkflowRunnerCompletionReceipt, WorkflowRunnerFailureReceipt, or
WorkflowRunnerObservationReceipt.
```

The source review establishes the following ownership:

- `src/core/workflow/contracts.ts` owns generic Workflow contracts, but not the stale
  runner names listed above.
- `src/core/workflow/WorkflowRunnerControlService.ts` owns the implemented public
  runner-control façade and DTO types:
  `WorkflowRunnerControlFacade`, `WorkflowRunnerClaimReceipt`,
  `WorkflowRunnerAttemptReceipt`, and `WorkflowRunnerTargetReceipt`.
- `src/core/workflow/PostgresWorkflowRunnerSessionRepository.ts` owns the implemented
  session types: `WorkflowRunnerSessionState`, `WorkflowRunnerOutcome`,
  `WorkflowRunnerDisposition`, `WorkflowRunnerSession`, and
  `WorkflowRunnerSessionRepository`.
- `StartWorkflowRunnerSessionRequest`, `WorkflowRunnerSessionReceipt`,
  `WorkflowRunnerSessionFacade`, `WorkflowRunnerCompletionReceipt`,
  `WorkflowRunnerFailureReceipt`, and `WorkflowRunnerObservationReceipt` have no
  implementation or consumer and must not be invented solely to satisfy the stale
  barrel.

## Required outcome

The workflow barrel must export only implemented, intentionally public types from their
defining modules. Existing consumers must continue to resolve the runner-control and
session capabilities through their established direct imports or the public barrel,
without changing runtime behavior, storage schema, authority boundaries, or DTO safety.

## In scope

1. Reconcile the intended public Workflow barrel against the actual defining modules and
   Phase 08 ownership records.
2. Correct `src/core/workflow/index.ts` exports with the smallest compatible change.
3. Add or adjust focused regression coverage for the public export surface and typecheck.
4. Revalidate the affected P8-09 worker-control, P8-11 attempt-manifest/pull-worker,
   and P8-16 runner-disposition capabilities.
5. Record exact evidence and update the B0008 typecheck-blocker handoff truthfully.

## Explicit non-goals

- No new `WorkflowRunnerSessionFacade` or completion/failure/observation API.
- No changes to Workflow runtime behavior, lease fencing, session state transitions,
  runner authority, or DTO contents.
- No PostgreSQL migration or module-owned DDL.
- No product-boundary schema, P9-04, P9-05, design-brief, or PostgreSQL fixture repair;
  those are separate follow-up work from the B0008 closure blockers.
- No broad Workflow API redesign or barrel reorganization beyond the stale runner exports.
- No live-provider or real-agent evidence claim.

## Security and authority boundaries

- Export correction must not expose raw database credentials, lease tokens, queue payloads,
  transcripts, tool arguments, or provider output.
- Runner control remains core-owned and lease-scoped; external runners receive only the
  existing safe DTO/capability boundaries.
- Session types remain host/storage contracts and do not create agent authority.

## Dependencies and ownership

- B0008-04 identified this typecheck failure as a required regression blocker.
- Phase 08 P8-09 owns the generic worker-control façade.
- Phase 08 P8-11 owns attempt manifests and the pull-worker boundary.
- Phase 08 P8-16 owns runner terminal disposition and crash recovery.
- Relevant source and evidence artifacts:
  `src/core/workflow/index.ts`, `contracts.ts`,
  `WorkflowRunnerControlService.ts`,
  `PostgresWorkflowRunnerSessionRepository.ts`,
  `WorkflowAttemptManifestService.ts`, `src/runner/PullWorker.ts`,
  `modules/sdlc/src/RunnerDispositionService.ts`, and the Phase 08 strict audits.

## Numbered steps and commits

1. [B0009-01 — Reconcile the Workflow public barrel contract](steps/B0009-01-workflow-barrel-contract.md)
   — freeze ownership, compatibility, non-goals, and the exact export correction before
   source edits.
2. [B0009-02 — Correct Workflow barrel exports and regression coverage](steps/B0009-02-workflow-barrel-repair.md)
   — remove stale phantom exports, re-export implemented types from their defining
   modules where appropriate, and add focused compile/export regression evidence.
3. [B0009-03 — Revalidate affected Workflow capabilities](steps/B0009-03-workflow-revalidation.md)
   — run typecheck, lint, focused Workflow tests, and affected strict audits, then
   document whether the B0008 typecheck blocker is resolved.

## Planned commit ledger

| Commit | Step | Outcome | Status |
| --- | --- | --- | --- |
| `B0009-01` | public barrel contract | Approved, implementation-ready export ownership and compatibility contract | proven (`91112b4`) |
| `B0009-02` | barrel repair and regression coverage | Implemented barrel correction with focused regression coverage | proven |
| `B0009-03` | affected Workflow revalidation | Fresh typecheck/audit evidence and truthful blocker handoff | proven |

## Status

B0009 is `COMPLETED_EVIDENCE_DOCUMENTED`. B0009-01 is recorded in `91112b4`, B0009-02
in `5b47b50`, and B0009-03 is recorded in the current closure commit. The corrected
Workflow barrel passes typecheck/lint, focused tests, audit-manifest validation, and
fresh P8-09/P8-11/P8-16 strict PostgreSQL-backed audits with verified disposable-fixture
B0008's separate design-brief and module-regression closure is complete in `0a0382d`;
P9-04 is proven and P9-05 remains planned and unopened.