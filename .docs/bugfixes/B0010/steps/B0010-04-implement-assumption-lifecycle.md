# B0010-04 — Implement immutable assumption lifecycle

## Status

Planned. This step implements durable assumption creation and review successors through existing generic record/version/CAS/idempotency services; it does not add relationships or a new storage path.

## Objective

Implement B0010-D5 and B0010-D6 so only the deterministic policy authority can materialize an eligible default as an attributed `planning-issue` assumption, and all later review/expiry changes preserve immutable history.

## Proposed artifacts

- `/home/michael/src/personal/vector/modules/sdlc/src/PlanningIssueAssumptionService.mjs`
- `/home/michael/src/personal/vector/modules/sdlc/tests/unit/PlanningIssueAssumptionService.test.ts`
- Narrow DTO/error helpers only where required by existing module conventions

## Required behavior

- Create only schema-valid `planning-issue` records with `kind: assumption`.
- Accept only evaluator output with positive `eligible-low-risk` applicability.
- Attribute materialization to the deterministic policy service; agents cannot create or finalize assumptions.
- Preserve exact policy, evaluator, input, product, source, affected, owner, and gate refs.
- Provide canonical replay and reject changed content under the same idempotency key without mutation.
- Use generic immutable record versions and expected-version CAS; never update historical versions in place.
- Preserve all prior versions for readback.
- Do not create a relationship or global invalidation queue.

Review transitions must support:

- `expires-at` → successor `expired`;
- superseded policy → successor `review-required`;
- superseded applicability input → successor `review-required`;
- explicit authorized review → a validated successor state;
- reapplication only after a fresh evaluator result against current exact inputs and policy.

Downstream effects must remain targeted to exact dependent references. Unrelated work must not become stale globally.

## Dependencies and boundaries

- Proven B0010-02 schema.
- Proven B0010-03 evaluator.
- Existing `/home/michael/src/personal/vector/src/core/storage/RecordService.ts`, `/home/michael/src/personal/vector/src/core/mutations/MutationPlanService.ts`, and existing CAS/idempotency conventions.
- No module-owned PostgreSQL DDL, private transaction port, relationship predicate, scheduler, or Workflow dispatch.

## Validation

Focused tests must cover valid creation, exact attribution, agent rejection, human-fact relabel rejection, replay, idempotency conflict, stale CAS, expiry, policy supersession, input supersession, authorized review, historical readback, read-after-rejection non-mutation, and unrelated-work preservation.

```bash
npm test -- --runInBand modules/sdlc/tests/unit/PlanningIssueAssumptionService.test.ts
npm run typecheck
npm run lint
npm run test:modules
git diff --check
```

Evidence tier: module unit/integration evidence. PostgreSQL/operator proof remains owned by B0010-06.

## Planned commit

```text
B0010-04: Implement immutable assumption lifecycle
```

## Stop conditions

Stop if historical records are mutated, stale writes mutate state, agent authority is accepted, a private table/DDL path appears, or review causes unrelated work to become globally invalidated.