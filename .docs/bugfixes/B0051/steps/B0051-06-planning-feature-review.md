# B0051-06 — Extend review for planning scopes

## Status

Implemented-unproven in the C6 implementation commit. `sdlc feature review` now supports
exact product/feature/planning target observations, optional exact code snapshots, human-only
approved dispositions, immutable review records, and one exact `reviewOf` assertion per target
through a single generic mutation plan. Review remains observational and does not update feature
lifecycle or finalize execution/evidence state. Focused unit/schema/static evidence passes;
fresh PostgreSQL/CLI evidence remains blocked by missing explicit credentials.

## Objective

Make feature review an immutable planning observation that can review exact planning artifacts
without requiring a code snapshot.

## Design

- Accept one or more exact `reviewedRefs` whose persisted logical types are limited to the
  adopted planning scopes: product, feature, requirement, design-spec, planned-commit,
  test-case, and work-item.
- Keep optional exact `reviewedSnapshot` support for code-oriented review as a distinct field.
- Create the review record and asserted `reviewOf` relationships in one declarative plan.
- Require a human reviewer for an `approved` disposition, while treating approval as a review
  observation only.
- Preserve exact target versions and never carry `reviewOf` across target successors.
- Use the full exact ref shape including `version`; reject caller-only labels and unresolved
  targets.

## Required regressions

- planning-only review without snapshot;
- code review with snapshot;
- all supported target logical types and rejected target types;
- exact `reviewOf` assertion per reviewed target;
- non-human approved disposition rejected;
- review does not update feature lifecycle or create finalization state;
- dry-run, replay/conflict, and rollback behavior.

## Validation

- review schema/policy and command unit tests;
- assertion plan tests with exact endpoint refs;
- fresh PostgreSQL review/relationship integration tests;
- CLI JSON/introspection tests and typecheck/syntax/diff check.

## Planned commit

`B0051-C6: Support planning-scoped feature review`

## Evidence

- `npx vitest run modules/sdlc/tests/unit/PlanningReviewCommands.test.ts modules/sdlc/tests/unit/ReviewCommands.test.ts modules/sdlc/tests/unit/FeatureAggregateCommands.test.ts modules/sdlc/tests/unit/AggregateMutationCommands.test.ts modules/sdlc/tests/unit/AggregatePlanBuilder.test.ts modules/sdlc/tests/unit/AggregateValidation.test.ts modules/sdlc/tests/unit/AggregateCommandContract.test.ts modules/sdlc/tests/unit/FeatureAggregatePolicy.test.ts --reporter=dot` — passed, 39 tests.
- `npm run test:modules -- --reporter=dot --no-color` — 147 module files / 726 tests passed; three PostgreSQL integration suites failed during setup because `VDB_DB_PASSWORD`/`VDB_POSTGRES_PASSWORD` were unavailable. No persistence evidence is claimed.
- `npm run typecheck -- --pretty false` — passed.
- `node --check modules/sdlc/src/PlanningReviewCommands.mjs` — passed.
- `git diff --check` — passed.