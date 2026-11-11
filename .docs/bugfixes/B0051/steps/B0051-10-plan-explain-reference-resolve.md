# B0051-10 — Implement plan explanation and exact reference resolution

## Status

Implemented-unproven in the C10 implementation commit. Trusted `sdlc plan explain` and
read-only `sdlc reference resolve` are registered with bounded schemas, deterministic plan
explanation, exact reference verification, explicit missing/candidate/ambiguous lookup
states, and no execute/write path. Focused unit/static evidence passes; fresh CLI and
PostgreSQL evidence remain blocked by missing explicit credentials.

## Objective

Provide agent-safe inspection commands for trusted semantic plans and exact record-version
references.

## Design

### `sdlc plan explain`

- Accept a trusted command kind/input or a plan-preview DTO produced by the host;
- render deterministic aliases, dependencies, exact inputs, predicted effects, omitted
  effects, rollback boundary, and authority non-goals;
- avoid accepting arbitrary raw mutation operations for execution or persistence;
- preserve secret redaction and bounded output.

### `sdlc reference resolve`

- verify an exact ref's namespace, logical ID, record ID, version, persisted logical type,
  and current-version state;
- resolve a logical identity only when the caller explicitly requests lookup and report zero,
  one, or multiple candidates;
- surface alias collisions and ambiguity with `inspect-aliases`/`refresh-exact-ref` actions;
- never silently select a best match or turn a label into a durable mutation ref.

## Required regressions

- plan explanation matches golden semantic plan;
- unknown/expired/stale/type-mismatched exact refs;
- unique logical lookup and ambiguous lookup;
- alias collision reporting;
- no writes/allocator changes/receipts;
- bounded safe output.

## Validation

- module unit tests and golden fixtures;
- CLI fresh-process JSON/introspection tests;
- no-mutation tests;
- typecheck/syntax/diff check.

## Planned commit

`B0051-C10: Add plan explanation and exact reference resolution`

## Evidence

- `npx vitest run modules/sdlc/tests/unit/PlanReferenceCommands.test.ts modules/sdlc/tests/unit/FeatureContextReadiness.test.ts modules/sdlc/tests/unit/FeatureFinalizeCommands.test.ts modules/sdlc/tests/unit/PlanningReviewCommands.test.ts modules/sdlc/tests/unit/FeatureAggregateCommands.test.ts modules/sdlc/tests/unit/AggregateMutationCommands.test.ts modules/sdlc/tests/unit/AggregatePlanBuilder.test.ts modules/sdlc/tests/unit/AggregateValidation.test.ts modules/sdlc/tests/unit/AggregateCommandContract.test.ts modules/sdlc/tests/unit/FeatureAggregatePolicy.test.ts --reporter=dot` — passed, 45 tests.
- `node --check modules/sdlc/src/PlanReferenceCommands.mjs`, context/readiness files — passed.
- `npm run typecheck -- --pretty false` and `git diff --check` — passed.