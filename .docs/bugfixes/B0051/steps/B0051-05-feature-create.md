# B0051-05 — Implement draft feature creation

## Status

Implemented-unproven in the C5 implementation commit. The feature aggregate policy now
matches the installed requirement schema, including draft lifecycle, requirement kind/status,
`AC-*` acceptance criteria, nested invariants, duplicate identity rejection, and legacy
feature-boundary rejection. `sdlc feature create` uses exact current product verification,
the trusted atomic plan wrapper, and only `contains` relationships. Focused unit/schema/static
evidence passes; fresh PostgreSQL/CLI persistence evidence remains blocked by missing explicit
credentials.

## Objective

Implement atomic creation of a draft feature aggregate under an exact product boundary.

## Design

- Require an exact current `product` reference and independently verify its persisted
  logical type.
- Create the feature as a draft/proposed capability record.
- Create `product --contains--> feature` and one `feature --contains--> requirement` edge per
  nested requirement; never emit `decomposes` for ordinary membership.
- Validate each requirement against the installed requirement schema, including `kind`,
  `status`, and at least one addressable `acceptanceCriteria` item.
- Keep criteria and invariants nested under their owning requirement; do not create criterion
  or invariant records.
- Permit only explicitly bounded optional draft test-case/design proposal artifacts after
  their existing schemas and relationship endpoint policies are reconciled.
- Reject feature-level `productBoundary`, approval/acceptance/finalization/execution/
  evidence claims, duplicate logical IDs, duplicate criterion/invariant IDs, and unsupported
  relationship requests.

## Required regressions

- one feature with zero or multiple requirements according to the closed contract;
- nested criteria/invariants and exact owner traceability;
- product and feature exact-reference/type mismatch;
- `contains` only, with no accidental `decomposes` edge;
- deprecated `productBoundary` rejection;
- deterministic aliases/fingerprint and repair-friendly JSON Pointer paths;
- dry-run, replay, conflict, rollback, and exact persisted refs;
- no approval/readiness/evidence fields in output.

## Validation

- feature policy/schema tests and negative examples;
- module plan-builder unit tests and golden fixture;
- fresh PostgreSQL integration for atomic record/relationship writes, replay/conflict, and
  rollback;
- CLI routing/introspection and JSON output tests;
- typecheck/syntax/diff check.

## Gate for later batch work

This step must be proven at the required persistence tier before B0051-11 may be implemented.

## Planned commit

`B0051-C5: Implement draft feature aggregate creation`

## Evidence

- `npx vitest run modules/sdlc/tests/unit/FeatureAggregatePolicy.test.ts modules/sdlc/tests/unit/FeatureAggregateCommands.test.ts modules/sdlc/tests/unit/AggregateMutationCommands.test.ts modules/sdlc/tests/unit/AggregatePlanBuilder.test.ts modules/sdlc/tests/unit/AggregateValidation.test.ts modules/sdlc/tests/unit/AggregateCommandContract.test.ts --reporter=dot` — passed, 30 tests.
- `npm run test:modules -- --reporter=dot --no-color` — 146 module files / 721 tests passed; three PostgreSQL integration suites failed during setup because `VDB_DB_PASSWORD`/`VDB_POSTGRES_PASSWORD` were unavailable. No persistence evidence is claimed.
- `npm run typecheck -- --pretty false` — passed.
- `node --check modules/sdlc/src/FeatureAggregatePolicy.mjs`, `AggregateMutationCommands.mjs`, and `AggregatePlanBuilder.mjs` — passed.
- `git diff --check` — passed.