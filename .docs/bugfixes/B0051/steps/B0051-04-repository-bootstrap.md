# B0051-04 — Implement repository bootstrap vertical slice

## Status

Implemented-unproven in the C4 implementation commit. `sdlc repository bootstrap` now
uses the trusted C3 builder, validates one closed aggregate mutation envelope, supports
repository-only and repository-plus-product plans, preserves symbolic `$planRef` binding,
executes one generic mutation plan when not dry-run, and maps replay/conflict/invalid
outcomes to bounded aggregate errors. Focused unit/schema/static evidence passes. Fresh
PostgreSQL persistence and CLI evidence remain blocked by missing explicit credentials.

## Objective

Implement the first durable aggregate mutation: atomic repository registration with an
optional draft product boundary.

## Design

- Create a repository record with canonical URL, object format, and explicitly bounded
  identity metadata.
- If product input is present, create a product record whose bound
  `productBoundary.repositoryDisposition.repository` contains `{ "$planRef": "repository" }`
  until core plan execution substitutes the exact prepared repository version.
- Require a complete product boundary when product creation is requested; do not synthesize
  human authority, users, outcomes, inclusions, exclusions, or branch facts.
- Do not emit a repository-to-product relationship because the installed relationship
  definitions do not authorize that endpoint pair.
- Use one deterministic mutation plan, explicit idempotency key, exact output refs, replay and
  conflict mapping, and atomic rollback.

## Explicit non-goals

No clone/init, branch observation, code snapshot, Git probe, application, Workflow target,
execution, or deployment behavior.

## Required regressions

- repository-only and repository-plus-product creation;
- exact repository reference substitution into product payload;
- dry-run has no writes, allocator mutation, or receipt;
- replay returns unchanged/replayed with the same refs;
- same key with changed content returns conflict;
- invalid product boundary creates neither record;
- relationship/schema errors roll back the complete aggregate;
- alias collision is reported with `inspect-aliases` rather than merged.

## Validation

- pure builder and command unit tests;
- schema/definition negative examples;
- fresh PostgreSQL mutation-plan integration tests for commit, replay, conflict, rollback,
  and read-after-failure;
- CLI JSON and command-file routing tests;
- typecheck/syntax/diff check.

## Planned commit

`B0051-C4: Implement repository bootstrap aggregate`

## Evidence

- `npx vitest run modules/sdlc/tests/unit/AggregateMutationCommands.test.ts modules/sdlc/tests/unit/AggregatePlanBuilder.test.ts modules/sdlc/tests/unit/AggregateValidation.test.ts modules/sdlc/tests/unit/AggregateCommandContract.test.ts modules/sdlc/tests/unit/FeatureAggregatePolicy.test.ts --reporter=verbose` — passed, 26 tests.
- `npx vitest run modules/sdlc/tests/unit/SnapshotCommandFactory.test.ts modules/sdlc/tests/unit/ReleaseDeploymentIngestionCommands.test.ts --reporter=dot` — passed, 12 regression tests.
- `npm run typecheck -- --pretty false` — passed.
- `node --check modules/sdlc/src/AggregateMutationCommands.mjs`, `AggregatePlanBuilder.mjs`, and `AggregateCommands.mjs` — passed.
- `git diff --check` — passed.
- Fresh PostgreSQL replay/conflict/rollback and CLI JSON evidence are not proven because explicit disposable database credentials are unavailable.