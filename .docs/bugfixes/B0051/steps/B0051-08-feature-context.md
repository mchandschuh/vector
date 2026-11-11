# B0051-08 — Implement bounded feature context

## Status

Implemented-unproven in the C8 implementation commit. `sdlc feature context` now performs
bounded exact feature/relationship reads, preserves exact refs and endpoint freshness,
reports omissions, redacts secret-like values, and returns deterministic context digests.
It is explicitly read-only/non-authoritative and creates no context records. Focused unit,
syntax, typecheck, and diff evidence passes; fresh CLI/PostgreSQL evidence remains blocked.

## Objective

Expose a bounded exact-reference feature context projection for agent inspection.

## Design

- Require an exact feature reference and independently resolve the current feature/product
  relationship and contained requirements.
- Include exact refs, logical types, lifecycle values, nested criteria/invariants, review
  refs, optional design/test refs, freshness, context digest, and deterministic ordering.
- Use configured depth/node/path bounds and return omissions, unresolved refs, redactions, and
  truncation reasons instead of fabricating context.
- Reuse generic `records`, `relationships`, and bounded context façades where their semantics
  match; do not create a durable context snapshot.
- Mark the projection read-only and non-authoritative.

## Required regressions

- complete feature context;
- missing/stale relationship endpoint;
- depth/node/path truncation with explicit omissions;
- exact refs and deterministic digest/order;
- secret-bearing values redacted or excluded;
- no writes, no lifecycle changes, and no approval/readiness claims.

## Validation

- module context projection unit tests;
- bounded omission/redaction tests;
- CLI JSON/introspection tests and no-write tests;
- typecheck/syntax/diff check.

## Planned commit

`B0051-C8: Add bounded feature context projection`

## Evidence

- `npx vitest run modules/sdlc/tests/unit/FeatureContextReadiness.test.ts modules/sdlc/tests/unit/FeatureFinalizeCommands.test.ts modules/sdlc/tests/unit/PlanningReviewCommands.test.ts modules/sdlc/tests/unit/FeatureAggregateCommands.test.ts modules/sdlc/tests/unit/AggregateMutationCommands.test.ts modules/sdlc/tests/unit/AggregatePlanBuilder.test.ts modules/sdlc/tests/unit/AggregateValidation.test.ts modules/sdlc/tests/unit/AggregateCommandContract.test.ts modules/sdlc/tests/unit/FeatureAggregatePolicy.test.ts --reporter=dot` — passed, 41 tests.
- `node --check modules/sdlc/src/FeatureContextCommands.mjs` — passed.
- `npm run typecheck -- --pretty false` and `git diff --check` — passed.