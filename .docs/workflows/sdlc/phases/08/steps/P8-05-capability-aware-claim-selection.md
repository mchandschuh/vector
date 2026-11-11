# Step P8-05 — Make claim selection capability aware

## Ledger row and prerequisites

Owning row: [`../todo.md`](../todo.md) → `P8-05`. Workflow mapping: §§5–6, 21–22, 46–47, 53–55.

Prerequisites: `P8-03` and `P8-04` are proven, plus the existing P6 queue-projection and
attempt/lease strict evidence. This step is the first consumer of profile and worker-grant state.
It must preserve P6’s exact readiness/queue/lease invariants while adding no agent tool or session.

## Required reading

1. [`../todo.md`](../todo.md) P8-03 through P8-05, profile/matching coverage entries, dependency chain, and required invariants.
2. [P8-03](./P8-03-versioned-profile-role-and-capability-declarations.md) and [P8-04](./P8-04-worker-registration-and-capability-grants.md), including their final contracts/errors/migrations.
3. [`../../../../workflow/workflow_module_detailed_design.md`](../../../../workflow/workflow_module_detailed_design.md) §§5–6, 13, 20–24, 46–47, 53–55, 58–59.
4. `src/core/workflow/contracts.ts`, `WorkflowLeaseService.ts`, `PostgresWorkflowAttemptRepository.ts`, `PostgresWorkflowProjectionRepository.ts`, `WorkflowReconciliationService.ts`, and related errors/tests.
5. Migrations `037_workflow_target_registration.sql`, `038_workflow_readiness_projection.sql`, `039_workflow_attempt_leases.sql`, P8-03/P8-04 migrations, `scripts/test/phase6_workflow_projection_test.js`, `phase6_workflow_lease_test.js`, and its competing-worker helper.
6. SDLC target/readiness providers only to understand opaque target requirements; do not implement SDLC role semantics until P8-07.

## Objective

Extend generic Workflow claim selection so an active registered worker can claim only a revalidated,
ready queue entry whose exact required profile/capabilities are satisfied by its active grant. Bind the
selected exact profile and grant digest to the resulting attempt, while preserving current atomic
`SKIP LOCKED` behavior, deterministic order, repository/branch write-scope exclusion, token fencing,
and source-idempotent claim semantics.

Workflow evaluates opaque IDs and declared set relations. It must not contain branches such as
`if (profile === 'sdlc implementor')`; SDLC supplies its execution requirement through the generic
provider/target/readiness contract in P8-07.

## Required execution-requirement contract

Design an additive generic DTO associated with a dispatchable target/readiness projection that contains:

- one exact required profile declaration reference or a deterministic allowed profile set, plus a
  sorted/de-duplicated required capability set;
- requirement version/digest/provenance so claim-time revalidation proves the queue projection and
  active target use the same requirement;
- an explicit unavailable/ambiguous/not-dispatchable state; and
- compatibility behavior for pre-P8 targets/projections: they must fail closed for P8 claim paths or
  remain available only through an explicitly documented legacy route that cannot bypass matching.

The worker claim DTO must carry a worker registration/grant identity (not just an arbitrary
`workerInstance`) and source idempotency key. The claim receipt/attempt must record selected profile
reference/digest and grant digest alongside the existing worker, lease, target, and timestamps. A later
manifest/session can reconstruct exactly why this worker was eligible.

## Numbered delivery steps

1. **Design compatibility and claim transaction.** Decide where execution requirements are produced
   (generic provider extension/readiness decision versus target registration) and persisted
   (registration/projection/queue rows). Specify exact revalidation sequence: validate worker grant
   active; select matching active queue entry deterministically; lock target/write scope; re-evaluate
   readiness and exact requirement; re-check grant/profile capability state; create attempt/lease with
   bound selection. Define what happens if profile/grant expires or is revoked during the transaction.
2. **Evolve generic contracts and migrations additively.** Add new DTO fields/repositories/services and
   next core-owned migration(s), preserving old migrations and existing APIs where feasible. Update
   projection and attempt rows so the relevant profile/requirement/grant digest is durable. Do not put
   profile selection in module DDL or alter generic queue semantics into arbitrary task enqueueing.
3. **Implement atomic selection.** Update `WorkflowLeaseService` and
   `PostgresWorkflowAttemptRepository.claimNext` (or a clearly separated generic selector) so filters
   are enforced in SQL and revalidated after locks, not only filtered in a process-local list. Preserve
   `FOR UPDATE ... SKIP LOCKED`, one active target/write scope, stable
   `priority/tie_breaker/provider/target` ordering, source idempotency, and stale-token behavior.
4. **Failure closed behavior.** Reject/no-op with stable structured outcome for no matching target,
   missing/disabled/ambiguous profile, expired/revoked/unregistered worker grant, malformed or duplicate
   capabilities, requirement digest mismatch, non-auto-dispatch/stale readiness, and stale claim token.
   A no-match is normal availability, not permission to select a different unbounded queue; distinguish
   it from a conflict. No failed claim may create attempt, lease, operation, or queue mutation.
5. **Focused tests.** Extend core service/repository tests for exact matching, subset/superset policy,
   multiple worker/profile competition, deterministic selection among eligible entries while earlier
   ineligible entries are skipped, no-match, expiry/revocation during claim, changed requirement after
   queue projection, idempotent replay, competing claimers, and retained scope exclusion/token fencing.
   Include legacy projection compatibility/rejection tests.
6. **Strict PostgreSQL concurrency audit.** Add/register a dedicated Phase 08 audit using generated
   profile/worker/queue fixtures and multiple real processes where existing P6 lease audit does so. Prove
   an incapable worker cannot claim an earlier queue item, a capable worker gets the highest-ranked match,
   ten competing matching workers produce one lease, independent scopes can progress, grant/profile
   disable/expiry prevents claim, stale requirement revalidation rejects without persistence, and teardown
   proves all registrations/projections/attempts/leases absent. Include synthetic non-SDLC provider
   portability proof.
7. **Validate and commit.** Run focused units/integration, migration checks, typecheck/lint, audit manifest/matrix coverage,
   the strict capability claim audit, and `git diff --check`. Update dossier evidence before one scoped
   commit. **Proposed commit message:** `P8-05: Match claims to worker capabilities`

## Implementation notes

- Current SQL selects the globally first active queue row before `SKIP LOCKED`; it knows only
  `worker_instance`. P8-05 must change this carefully: incapable entries must not cause a worker to
  create/retry a misleading claim conflict or starve later compatible entries.
- Current queue rows are a readiness projection; capabilities must be tied to exact revalidated domain
  requirements, not inferred from model names, prompt text, agent tags, or a mutable current pointer.
- Lock ordering must remain deterministic. If profile/grant rows are locked, include their lock keys in a
  canonical order with target/write-scope advisory locks to avoid deadlocks.
- Do not leak all worker profile/capability details through `listQueue`; a later runner-facing API decides
  bounded availability disclosure. This row needs only safe claim outcomes and durable provenance.

## Explicit non-goals

Do not add worker polling, automatic reconciliation, human waiting, SDLC role/profile definitions,
agent-tool manifests, Cline sessions, context changes beyond requirement provenance, Phase 02 ingestion,
or review dispatch. Do not weaken queue projection semantics or introduce arbitrary `enqueue(task)`.

## Definition of done

`P8-05` is `proven` only when fresh strict PostgreSQL concurrency evidence proves deterministic,
capability-aware, exact-revalidated claims with bound profile/grant provenance, while incapable,
expired, revoked, stale, or ambiguous workers cannot create an attempt or bypass existing queue/lease
safety invariants.
