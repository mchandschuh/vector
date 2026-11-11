# B0051-07 — Implement separate feature finalization

## Status

Implemented-unproven in the C7 implementation commit. `sdlc feature finalize` now verifies
an exact current draft feature and an accepted exact review, restricts authority to human or
policy, creates one generic update-record CAS successor to the existing active lifecycle
state, and records predecessor/review/authority/policy/source-key provenance under a
namespaced extension. Dry-run does not update state; review, execution, deployment, and
evidence operations are not combined. Focused unit/static evidence passes; fresh PostgreSQL
CAS/rollback and CLI evidence remain blocked by missing explicit credentials.

## Objective

Implement human/policy-authorized feature finalization as a separate immutable CAS successor
operation.

## Design

- Require the exact current feature reference, an accepted exact review/authority decision,
  authority identity, and a stable source idempotency key.
- Independently verify the feature is current and has the expected draft/proposed lifecycle.
- Verify the accepted review targets the exact feature version and satisfies the selected
  authority policy.
- Create a successor through the generic mutation/update path with `expectedVersion`; record
  predecessor, review, authority, policy, source key, and digest in a namespaced extension.
- Use the existing feature lifecycle vocabulary, initially transitioning to `active`; do not
  introduce `finalized` as a new status without a reviewed schema decision.
- Return authoritative status only for the explicitly authorized finalization action; review,
  readiness, and context remain non-authoritative.

## Required regressions

- agent authority rejected;
- missing/unaccepted review rejected;
- wrong feature/version/review scope rejected;
- stale feature CAS conflict leaves no successor;
- successful successor preserves exact predecessor and review provenance;
- same key/content replays unchanged; same key/different content conflicts;
- dry-run never updates the feature.

## Validation

- service/normalizer unit tests modeled on requirement and architecture finalization;
- authority, stale, replay, conflict, and predecessor tests;
- fresh PostgreSQL CAS/rollback/read-after-conflict integration;
- CLI JSON and command-file tests; typecheck/syntax/diff check.

## Planned commit

`B0051-C7: Add separately authorized feature finalization`

## Evidence

- `npx vitest run modules/sdlc/tests/unit/FeatureFinalizeCommands.test.ts modules/sdlc/tests/unit/PlanningReviewCommands.test.ts modules/sdlc/tests/unit/FeatureAggregateCommands.test.ts modules/sdlc/tests/unit/AggregateMutationCommands.test.ts modules/sdlc/tests/unit/AggregatePlanBuilder.test.ts modules/sdlc/tests/unit/AggregateValidation.test.ts modules/sdlc/tests/unit/AggregateCommandContract.test.ts modules/sdlc/tests/unit/FeatureAggregatePolicy.test.ts --reporter=dot` — passed, 38 tests.
- `npm run typecheck -- --pretty false` — passed.
- `node --check modules/sdlc/src/FeatureFinalizeCommands.mjs` — passed.
- `git diff --check` — passed.
- Fresh PostgreSQL successor/CAS/rollback/read-after-conflict and CLI JSON evidence are not proven because explicit disposable database credentials are unavailable.