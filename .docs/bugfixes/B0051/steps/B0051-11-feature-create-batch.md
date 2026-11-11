# B0051-11 — Implement feature batch creation after single-feature proof

## Objective

Only after B0051-C5 is proven, add a bounded batch command for multiple feature aggregates.

## Status

Implemented-unproven at the available unit/schema/static tier. The C5 gate was met by the
fresh disposable PostgreSQL smoke recorded in the resumed B0051 session: feature dry-run,
validation, deterministic planning, persistence, replay, conflict, rollback, and exact
reference behavior passed. Batch-specific PostgreSQL evidence remains pending because this
resumed shell has no explicit disposable PostgreSQL password.

## Entry gate

The B0051-C5 entry gate is met. Production code was added only after the fresh C5 persistence
evidence passed. The batch command is deliberately one atomic semantic mutation plan; it does
not change the generic command-file runner's sequential, non-atomic behavior across entries.

## Design

- Define whether the batch is one atomic mutation plan or an explicitly sequential collection;
  do not inherit command-file semantics by accident.
- Preserve per-feature aliases and exact child results while returning one aggregate envelope.
- Detect duplicate product/feature/requirement logical IDs before any write.
- Ensure one failed child rolls back the entire batch if atomicity is claimed.
- Retain idempotency replay/conflict semantics over the complete semantic batch plan.
- Keep the same feature-boundary, `contains`, draft-only, and authority restrictions as single
  feature creation.

## Required regressions

- valid multi-feature batch;
- duplicate and cross-child reference rejection;
- dry-run no mutation;
- one-child failure rollback;
- replay/conflict and exact child refs;
- sequential command-file behavior remains unchanged and is not misreported as batch atomicity.

## Validation

- batch builder/normalizer unit tests;
- golden batch plan fixtures;
- fresh PostgreSQL atomicity/replay/conflict/rollback integration;
- CLI command-file/introspection tests;
- typecheck/syntax/diff check.

## Planned commit

`B0051-C11: Implement feature batch after single-feature proof`

## Implementation

- `featureBatchInputSchema` defines a closed two-to-one-hundred child envelope. Each child
  reuses the single-feature exact product, draft-only, `contains`, nested requirement, and
  authority restrictions.
- `normalizeFeatureBatchInput` sorts children deterministically and rejects duplicate feature
  IDs, duplicate requirement IDs, and conflicting exact references for a shared product ID
  before plan validation or execution.
- `buildAggregatePlan` compiles every child into one operation list with readable,
  digest-suffixed child aliases. The generic `MutationPlanService` therefore owns one
  transaction, allocator boundary, idempotency receipt, replay, conflict, and rollback scope.
- `sdlc feature create-batch` returns one aggregate envelope with feature-level child aliases
  and exact persisted refs. A command-file array containing multiple batch entries remains
  sequential and is tested as such.

## Evidence

- `npx vitest run modules/sdlc/tests/unit/FeatureBatchAggregateCommands.test.ts --reporter=verbose --no-color` — passed, 8 tests covering closed schema/negative examples, deterministic aliases, exact child refs, duplicate and cross-child rejection, dry-run, one-plan failure boundary, replay/conflict identity, and sequential command-file behavior.
- Affected B0051 focused suite — passed, 8 files / 40 tests after adding the batch command and module registration regression.
- `npm run test:modules -- --reporter=dot --no-color` — 151 files / 746 tests passed, one skipped; three unrelated PostgreSQL integration suites failed during setup because `VDB_DB_PASSWORD`/`VDB_POSTGRES_PASSWORD` were unavailable in this shell.
- `npm run typecheck -- --pretty false`, `npm run build`, `npm run lint`, `npm run check:module-catalog`, and `npm run audit:definitions -- --no-color` — passed; the definition audit reported 45 record and 52 relationship definitions with no issues.
- `node --check` for all changed SDLC aggregate/plan command modules and `git diff --check` — passed.
- Batch-specific fresh PostgreSQL persistence, replay/conflict, rollback, and fresh-process CLI JSON evidence remain unclaimed until explicit disposable credentials are available.