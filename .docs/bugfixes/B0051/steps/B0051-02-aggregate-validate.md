# B0051-02 — Implement aggregate validation substrate

## Status

Implemented-unproven in the C2 implementation commit. The module-owned dispatcher,
closed aggregate-kind schemas, exact current-reference verification, structured JSON Pointer
issues, authority rejection, and no-write tests are implemented. Focused unit/schema,
syntax, typecheck, and diff evidence pass. Fresh CLI introspection and PostgreSQL evidence
are blocked by the audit requirement for explicit disposable database credentials.

## Objective

Add the read-only trusted dispatcher and shared adapter needed to validate bounded SDLC
aggregate inputs before planning or persistence.

## Design

- Select a module-owned aggregate kind (`repository-bootstrap`, `feature-create`, and later
  `feature-review`/`feature-finalize`) rather than accepting arbitrary mutation operations.
- Validate normalized input against a closed Draft 2020-12 schema and preserve JSON Pointer
  paths from nested errors.
- Normalize all caller references to exact `{ namespace, logicalId, recordId, version }`
  values; independently resolve them through the generic read façade and verify logical type
  and selected namespace.
- Map schema, reference, relationship, authority, and plan validation failures into the
  B0050 aggregate error contract with stable code, safe message, retryability, next action,
  affected exact refs, expected/actual values where safe, and no secrets.
- Return a valid `status: invalid` or `status: planned` aggregate result without invoking
  `mutationPlans.execute`, allocating durable IDs, or writing receipts.

## Boundaries

The SDLC module owns aggregate kinds and domain reason codes. Any generic exact-read or
structured validation seam belongs in core and must remain module-neutral. No command may
receive a transaction, storage provider internals, SQL, or a generic mutation executor.

## Required regressions

- valid repository and feature inputs;
- unknown fields and malformed nested values;
- wrong logical type, wrong namespace, stale, missing, and ambiguous references;
- forbidden authority fields and legacy feature `productBoundary`;
- JSON Pointer paths for nested requirements/criteria;
- no executor calls and no writes for every invalid/dry-run case;
- safe bounded errors with stable next actions.

## Validation

- module unit/schema tests for positive and negative examples;
- exact-read adapter tests with type/version mismatch cases;
- CLI command-input and command-introspection tests;
- `npm run typecheck -- --pretty false`;
- `node --check` for every new `.mjs` file;
- `git diff --check`.

## Planned commit

`B0051-C2: Add aggregate validation substrate`

## Evidence

- `npx vitest run modules/sdlc/tests/unit/AggregateValidation.test.ts modules/sdlc/tests/unit/AggregateCommandContract.test.ts modules/sdlc/tests/unit/FeatureAggregatePolicy.test.ts --reporter=dot` — passed, 17 tests.
- `npm run test:modules -- --reporter=dot --no-color` — 143 module files / 708 tests passed; three pre-existing PostgreSQL integration suites failed during setup because `VDB_DB_PASSWORD`/`VDB_POSTGRES_PASSWORD` were unavailable. This does not prove or disprove C2 persistence behavior.
- `npm run typecheck -- --pretty false` — passed.
- `node --check modules/sdlc/src/AggregateValidation.mjs` and `node --check modules/sdlc/src/AggregateCommands.mjs` — passed.
- `git diff --check` — passed.
- `npm run test:command-introspection -- --reporter=dot --no-color` — blocked before audit execution by `Specify exactly one of --db-ssl or --no-db-ssl`; the script requires complete explicit database arguments even for help/introspection probes, and no credentialed invocation was available.