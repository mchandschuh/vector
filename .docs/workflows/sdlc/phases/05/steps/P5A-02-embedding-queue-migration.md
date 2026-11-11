# Step P5A-02 — Generic embedding-queue migration

## Ledger row

Owning row: [`../todo.md`](../todo.md) → `P5A-02`. Refresh
`.docs/current-task/{todo,notes,review}.md` for this step before making any change,
per [`.cline/skills/process/SKILL.md`](../../../../../../.cline/skills/process/SKILL.md).
Prerequisite: `P5A-01` proven.

## Required reading (in order)

1. `.docs/workflows/sdlc/phases/05/README.md` (current-source reconciliation, ownership
   boundary)
2. `.docs/workflows/sdlc/phases/05/decisions.md#P5-D3`, `#P5-D4`, `#P5-D5` (generic
   queue ownership, bounded retry, concurrent-worker safety)
3. `phases/05/interfaces.md`/`persistence.md`/`migrations.md` (write these docs as
   part of step 1 if not yet present)
4. `.cline/skills/process/SKILL.md` §9 (module-database boundary rule)
5. `src/core/storage/postgres/sql/033_cross_namespace_assertions.sql` (current
   migration tail) and `src/core/storage/postgres/migrationInventory.ts`
   (`POSTGRES_MIGRATION_INVENTORY` contract)
6. `.docs/long-term-planning/phase5_embedding_queue_scaling_notes.md` (explicitly
   deferred multi-queue/multi-worker routing; this row ships only the single-queue
   model)

## Objective

Establish the durable embedding-queue table with row-level claim/lock, retry-count/
backoff tracking, and a terminal `failed` state, as a generic core migration (no
module-owned DDL).

## Non-negotiable boundary for this step

| Core owns | Module owns |
| --- | --- |
| The embedding-queue table and its generic migration | Nothing in this step — this is a purely generic core capability |

## Numbered delivery steps

1. **Design:** Write `interfaces.md`/`persistence.md`/`migrations.md` defining the
   queue table shape (record identity, attempt count, `next_attempt_at`, `status`,
   `last_error`), the claim query contract (`SELECT ... FOR UPDATE SKIP LOCKED`), and
   the exact backoff schedule constants (base delay, multiplier, max attempts) per
   `decisions.md`'s open question. Reconcile against the current migration tail
   (`033_cross_namespace_assertions.sql`) and the module-database-boundary rule in
   `.cline/skills/process/SKILL.md` §9.
2. **Implementation:** Add the numbered migration (next after the current tail) and
   its `POSTGRES_MIGRATION_INVENTORY` entry. Add no application code in this row
   beyond what is needed to prove the migration applies cleanly.
3. **Tests/audit:** Add a migration-application test proving the table, indexes, and
   constraints exist with the designed shape; a concurrency-oriented unit test
   proving the claim query's `SKIP LOCKED` semantics against two simulated
   concurrent readers.
4. **Commit:** `P5A-02-embedding-queue-migration: Add generic embedding queue table`.

## Explicit non-goals for this step

Do not implement mandatory-embedding enforcement wiring (P5A-04), the worker command
(P5A-05), or hash-based multi-queue/multi-worker routing (explicitly deferred; see the
long-term-planning note) — this row only creates the table/migration.

## Definition of done

- `P5A-02` in `phases/05/todo.md` is checked and `proven` with fresh named evidence.
- `.docs/current-task/review.md` has a passing finding for this step.
- The migration applies cleanly on a fresh database and the concurrency-oriented
  claim-query test passes.
