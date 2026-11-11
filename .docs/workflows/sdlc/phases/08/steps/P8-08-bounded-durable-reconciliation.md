# Step P8-08 — Run bounded durable reconciliation after intake and answers

## Ledger row and prerequisites

Owning row: [`../todo.md`](../todo.md) → `P8-08`. Workflow mapping: §§16–18, 35–36, 51–53, and 58–59.

Prerequisite: P8-07 is proven. It supplies an exact registered clarification-author target and its
readiness semantics. P8-08 may use existing P6 dirty/projection/queue repositories but does not claim
work (P8-11), expose a generic worker API (P8-09), create agent questions (P8-13), or interpret answers
(P8-14).

## Required reading

1. [`../todo.md`](../todo.md) P8-08, queue/reconciliation/resume coverage entries, dependency chain,
   required invariants, and deferred arbitrary enqueue/discovery scope; [P8-06](./P8-06-durable-wait-and-attempt-condition-linkage.md)
   and [P8-07](./P8-07-sdlc-role-profiles-clarification-target-and-successor-packages.md).
2. [`../../06/data-flows.md`](../../06/data-flows.md), [P6-04](../../06/steps/P6-04-deterministic-readiness-and-invalidation.md),
   [P6-05](../../06/steps/P6-05-readiness-projection-and-deterministic-queue.md), and P6 audit matrix.
3. [`../../../../workflow/workflow_module_detailed_design.md`](../../../../workflow/workflow_module_detailed_design.md)
   §§15–18, 35–37, 51–53, and 58–59.
4. `src/core/workflow/{contracts,WorkflowReadinessService,WorkflowReconciliationService,PostgresWorkflowProjectionRepository,PostgresWorkflowTargetRegistrationRepository}.ts`.
5. `src/core/storage/postgres/sql/{037_workflow_target_registration,038_workflow_readiness_projection,039_workflow_attempt_leases}.sql`, P8-06 condition notification contract, and `ContextFactory.ts`.
6. Workflow reconciliation/projection integration tests and `scripts/test/phase6_workflow_projection_test.js`; Phase 07 inbox/Hello World audit for dependency-only invalidation expectations.

## Objective

Turn the existing caller-driven reconciliation service into one bounded, durable scheduler-safe
reconciliation path. It must evaluate registered exact targets, use P8-06/P8-14 condition notifications
to dirty only affected targets, and create or remove queue projections solely from fresh domain readiness.
The first purpose is to queue the P8-07 clarification-author target and later re-evaluate an answer-
affected successor. It must not offer `enqueue(task)`, scan arbitrary domain records, infer domain
requirements, claim work, or keep a process-local queue as authority.

## Required reconciliation contract

Define a narrow generic façade/receipt for two operations:

- **reconcile registered/dirty frontier:** select registered targets deterministically, re-evaluate
  their domain provider, persist immutable readiness projection, and activate exactly one queue row only
  for fresh `auto-dispatch` with a scheduling hint and available repository scope; and
- **accept condition notification:** validate source/idempotency, exact changed references/target or
  domain provider dirty-target response, mark only declared registered targets dirty, and schedule their
  reconciliation. The notification contains no answer text or domain readiness assertion.

Choose documented bounded scheduling behavior: an operator/runner invokes `reconcileOnce` with max
work/time, plus an optional in-process interval loop owned by a runner/scheduler composition. There is
no mandatory daemon, cron persistence, webhook, or service event bus in Phase 08. On restart, durable
registrations/dirty rows/projections are authoritative; the loop can safely resume from them.

## Numbered delivery steps

1. **Design trigger, scope, and receipts.** Define interval/on-condition/manual invocation ownership,
   source idempotency, batch bound, ordering, safe status/result DTOs, retry/backoff, reentrancy, and
   crash behavior. Specify whether all registrations or only dirty registrations are processed and how a
   first registration becomes dirty/reconciled. Preserve target/write-scope queue exclusion and explain
   why an answer notification does not imply `auto-dispatch`.
2. **Implement generic façade and bounded coordinator.** Compose existing registration/readiness/
   projection services behind a core DTO-only reconciliation service. Add minimal durable scheduler
   cursor/trigger persistence only if needed for restart-safe bounded behavior; otherwise derive state
   from existing durable dirty/registration projections. Do not expose internal repositories to modules
   or agents and do not put scheduler state in SDLC tables.
3. **Implement notification handling.** Consume P8-06 generic condition-satisfied notifications,
   validate exact registered identities and provider dirty-target results, mark dirty atomically/idempotently,
   and invoke/arrange bounded reconciliation. Ensure duplicate/out-of-order/stale/cancelled wait events
   cannot recreate queue entries or reactivate an old target.
4. **Test projection repair and isolation.** Prove initial P8-07 target registration reaches a queue
   only after readiness; blocked/stale/unverifiable/not-ready evaluation removes active queue entry;
   valid condition notification re-evaluates only declared dependents; unrelated target/namespace remains
   untouched; same input replay is deterministic; restart repairs dirty/projection state; occupied write
   scope and active lease constraints remain respected. Each rejected notification includes a named
   read-after-rejection assertion proving no dirty/projection/queue mutation.
5. **Add strict PostgreSQL audit.** Register a Phase 08 reconciliation audit with generated target and
   dependency fixtures. Prove no arbitrary enqueue/discovery, deterministic bounded ordering, initial
   clarification target queueing, dependency-only answer-triggered requeue, stale predecessor removal,
   duplicate notification idempotency, restart/repair, and teardown/absence. Do not require a model,
   worker, or webhook to prove this row.
6. **Validate and commit.** Run focused core integration tests, migration tests if scheduler state was
   added, typecheck/lint, audit manifest/matrix coverage, strict audit, and `git diff --check`; update
   dossier evidence and commit only P8-08 artifacts. **Proposed commit message:**
   `P8-08: Reconcile durable workflow frontier`

## Implementation notes

- `WorkflowReconciliationService.reconcileRegisteredTargets()` currently loops every registration and
  calls `projections.reconcile(decision)`, but is neither wired into normal context nor externally
  controlled. Preserve its domain-neutral semantics; refactor/composition may be needed for bounded
  batches and public safe receipts.
- `PostgresWorkflowProjectionRepository.reconcile()` owns creation/removal of `workflow_queue` from
  readiness outcome. Do not add a bypass write path to `workflow_queue`.
- `workflow_dirty_targets` currently supports a single reason/changed-ref set per target via upsert.
  Define coalescing semantics carefully so repeated condition events do not lose required invalidation
  provenance or produce unbounded trigger state.
- P8-09 later exposes runner control and P8-11 later runs a pull loop. This row can expose only the
  narrow scheduler-safe façade required by them, not a generic external HTTP/CLI surface.

## Explicit non-goals

Do not create workers or leases, alter profile/capability matching, launch agents, build notifications
or webhooks, discover arbitrary new domain records, provide arbitrary `enqueue(task)`, interpret SDLC
answers, or create successor/package records.

## Definition of done

`P8-08` is `proven` only when strict PostgreSQL evidence proves restart-safe bounded reconciliation
turns registered exact ready targets into deterministic queue projections and condition changes into
dependency-only re-evaluation/requeue, while blocked/stale/unrelated/arbitrary work cannot enter the
queue.
