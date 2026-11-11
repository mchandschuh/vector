# Phase 05 — Embedding queue migrations (P5A-02)

**Owning row:** `todo.md` → `P5A-02`.
**Authoritative persistence spec:** [`persistence.md`](./persistence.md).
**Authoritative interface contract:** [`interfaces.md`](./interfaces.md).

## New migration: `034_embedding_queue.sql`

- **File path:** `src/core/storage/postgres/sql/034_embedding_queue.sql`.
- **Numbered position:** next after the current migration tail
  (`033_cross_namespace_assertions.sql`).
- **Phase / row:** Phase 5A, `P5A-02`. The migration's header comment
  names both.
- **What it creates (in order):**
  1. The `embedding_queue` table — 11 columns + 5 CHECK constraints +
     the FK constraint to `record_versions(record_id) ON DELETE CASCADE`.
  2. Three indexes (`idx_embedding_queue_claim`,
     `idx_embedding_queue_namespace_logical`,
     `idx_embedding_queue_status`).
- **Idempotency / replay-safety:** every DDL statement uses
  `IF NOT EXISTS` (table, indexes) or is purely additive (CHECK
  constraints and FK are first-time declarations; no `DROP CONSTRAINT IF
  EXISTS` is needed because no prior constraint of the same name exists).
  Replaying `provider.migrate()` is a no-op. The migration follows the
  replay-safety pattern of `033_cross_namespace_assertions.sql` (which
  uses `ALTER TABLE … ADD COLUMN IF NOT EXISTS` + `DROP CONSTRAINT IF
  EXISTS` + `ADD CONSTRAINT` for its prior-constraint relax).
- **Module-database-boundary note:** this file and the (read-only)
  `POSTGRES_MIGRATION_INVENTORY` in `src/core/storage/postgres/migrationInventory.ts`
  are the **only** files creating DDL in this row. No module directory
  gains a `.sql` file. No `CREATE TABLE`/`ALTER TABLE` appears anywhere
  under `src/core/storage/RecordService.ts`, `modules/`, or `tests/`.
  Enforced by the static audit's B5 step.
- **Backoff constants in the header comment:** the SQL header comment at
  the top of the migration file lists the canonical backoff constants
  (`base_delay_ms = 5000`, `multiplier = 2.0`, `max_attempts = 5`) so
  the constants are visible to anyone reading the migration without
  needing to read the design docs.

## `POSTGRES_MIGRATION_INVENTORY` change

- **File:** `src/core/storage/postgres/migrationInventory.ts`.
- **Change:** append the literal entry `'034_embedding_queue.sql',` to
  the `POSTGRES_MIGRATION_INVENTORY` array as the last entry.
- **Append-only:** no earlier entry is reordered or rewritten. The
  file's preamble ("ordered, append-only PostgreSQL migration
  inventory… existing entries must never be reordered or changed") is
  honored.
- **`JSONL_TRANSFER_MIGRATION_INVENTORY`:** unchanged. It aliases
  `POSTGRES_MIGRATION_INVENTORY`, so the new entry is automatically
  picked up. No separate edit needed.

## Module-database-boundary note

The module-database-boundary rule (`process/SKILL.md` §9) is reaffirmed
here:

> Only `src/core/storage/postgres/migrationInventory.ts` and its numbered
> files under `src/core/storage/postgres/sql/` may create or alter
> tables/indexes/constraints. A module directory must contain no `.sql`
> file and no code path that issues `CREATE TABLE`, `ALTER TABLE`, or
> similar DDL.

`P5A-02` honors this:

- The new migration is in `src/core/storage/postgres/sql/034_embedding_queue.sql`.
- `src/core/storage/postgres/migrationInventory.ts` is updated with one
  appended line.
- No file under `modules/` is touched.
- No file under `src/core/storage/RecordService.ts`,
  `src/core/storage/UnitOfWork.ts`,
  `src/core/storage/JsonlTransferService.ts`, or any other `src/core/`
  file is touched (no application code beyond what's needed to prove
  the migration applies cleanly).

The static audit's B5 invariant (`PHASE5_EMBEDDING_QUEUE_HAS_NO_MODULE_DDL`)
glob-walks `modules/<id>/src/**.ts` and asserts no `CREATE TABLE` /
`ALTER TABLE` substring appears in those files, in
`src/core/storage/RecordService.ts`, or in
`src/core/storage/UnitOfWork.ts` /
`src/core/storage/JsonlTransferService.ts`.

## Test evidence scope

The two integration tests that prove this migration applies cleanly and
behaves correctly under contention:

- **Migration-application test** —
  `tests/integration/embeddings/embeddingQueueMigration.integration.test.ts`:
  - Calls `provider.migrate()` on a fresh PostgreSQL.
  - Inspects `information_schema.tables` to confirm `embedding_queue`
    exists as `BASE TABLE`.
  - Inspects `information_schema.columns` to confirm every designed
    column exists with the right `data_type` and `is_nullable`.
  - Inspects `pg_constraint` to confirm all five CHECK constraints and
    the FK exist with the right definitions.
  - Inspects `pg_indexes` to confirm all three indexes exist with the
    right `indexdef` (column list + `WHERE` clause).
  - Re-runs `provider.migrate()` and asserts no error and no duplicate
    constraint names (replay-safety).
  - Inserts a fake row with a non-existent `record_id`; expects
    `error.code = '23503'` (foreign_key_violation).
  - Inserts a row and attempts to UPDATE `status` to `'in_progress'`
    while leaving `claimed_by` NULL; expects CHECK violation.

- **Concurrency-oriented claim-query test** —
  `tests/integration/embeddings/embeddingQueueClaim.integration.test.ts`:
  - Opens two simultaneous `pg.Client` transactions against the same
    queue rows.
  - Both clients run the claim query `FOR UPDATE SKIP LOCKED` with
    `LIMIT 1`.
  - Asserts the second client sees zero rows from the locked tuple
    (`SKIP LOCKED` semantic).
  - Asserts fairness across K rows / M>K concurrent claimers.
  - Asserts the stale-lease fence reclaims an aged-out row.

The static audit (`scripts/test/phase5_embedding_queue_migration_test.js`)
complements the integration tests with five string-check steps (B1
inventory / replay-safe ordering; B2 table DDL; B3 indexes; B4 design
docs / backoff constants / SKIP LOCKED contract; B5 module-database-
boundary) and four invariants. It runs under
`node scripts/test/phase5_embedding_queue_migration_test.js --strict`
and exits 0 when all four invariants are `PROVEN`.
