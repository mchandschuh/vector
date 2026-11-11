# B0051-03 — Implement semantic aggregate planning

## Status

Implemented-unproven in the C3 implementation commit. The SDLC module now compiles
validated repository-bootstrap and feature-create inputs into deterministic `MutationPlan`
DTOs and bounded semantic previews. Reordered equivalent requirements retain the same
fingerprint; changed semantics change it; symbolic `$planRef` dependencies remain visible;
and planning calls only the generic `mutationPlans.validate` façade. Focused unit/schema,
syntax, typecheck, and diff evidence pass. Fresh CLI/PostgreSQL evidence remains blocked
by missing explicit disposable database credentials.

## Objective

Compile validated aggregate input into a deterministic semantic mutation-plan preview without
persisting records, relationships, allocator state, physical IDs, or idempotency receipts.

## Design

- Reuse pure module-owned plan builders and the generic `MutationPlanService` validation
  façade.
- Extend the generic preview only with domain-neutral information: semantic plan fingerprint,
  operation aliases/kinds, deterministic order, symbolic dependencies, and bounded operation
  metadata. Keep the SDLC interpretation in the module.
- Show predicted logical identities and exact pre-existing read references while marking
  physical identities as unavailable until a real mutation commits.
- Return aggregate `planned` results with operation count, fingerprint, aliases, children, and
  warnings through `AggregateCommandContract`.
- Keep idempotency fingerprints semantic and independent of generated random record IDs.

## Required regressions

- reordered equivalent inputs produce identical plans/fingerprints;
- changed semantic input changes the fingerprint;
- forward/cyclic `$planRef` dependencies remain visible and valid;
- unknown/malformed references fail before execution;
- dry-run does not call executor, allocator persistence, or idempotency repository;
- golden fixtures detect accidental operation-shape/order changes;
- arbitrary raw mutation operations are rejected by the command schema.

## Validation

- core mutation-plan preview unit tests if the generic contract changes;
- module plan-builder unit tests and golden semantic-plan fixtures;
- dry-run state-preservation tests;
- typecheck, syntax, command introspection, and diff check.

## Planned commit

`B0051-C3: Add deterministic aggregate plan previews`

## Evidence

- `npx vitest run modules/sdlc/tests/unit/AggregatePlanBuilder.test.ts modules/sdlc/tests/unit/AggregateValidation.test.ts modules/sdlc/tests/unit/AggregateCommandContract.test.ts modules/sdlc/tests/unit/FeatureAggregatePolicy.test.ts --reporter=dot` — passed, 21 tests.
- `npm run test:modules -- --reporter=dot --no-color` — 144 module files / 712 tests passed; three PostgreSQL integration suites failed during setup because `VDB_DB_PASSWORD`/`VDB_POSTGRES_PASSWORD` were unavailable. No persistence evidence is claimed.
- `npm run typecheck -- --pretty false` — passed.
- `node --check modules/sdlc/src/AggregatePlanBuilder.mjs`, `AggregateCommands.mjs`, and `AggregateValidation.mjs` — passed.
- `git diff --check` — passed.