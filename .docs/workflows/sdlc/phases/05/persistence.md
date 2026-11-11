# Phase 05 — Embedding queue persistence (P5A-02)

**Owning row:** `todo.md` → `P5A-02`.
**Authoritative table:** `embedding_queue` created by
`src/core/storage/postgres/sql/034_embedding_queue.sql`.
**Authoritative interface contract:** [`interfaces.md`](./interfaces.md).
**Authoritative migration note:** [`migrations.md`](./migrations.md).

## Storage strategy

A single generic core table owned by `src/core/storage/postgres/`. No
module-side helper, no bespoke per-module queue table, no projection or
read-side view (those are P5A-07's concern). The module-database-boundary
rule (`process/SKILL.md` §9) is reaffirmed: only
`src/core/storage/postgres/migrationInventory.ts` and its numbered files
under `src/core/storage/postgres/sql/` may create/alter tables/indexes/
constraints; a module directory may not contain any `.sql` file.

## Table spec

The full `CREATE TABLE IF NOT EXISTS embedding_queue (...)` definition;
text **must match the migration byte-for-byte**:

```sql
CREATE TABLE IF NOT EXISTS embedding_queue (
  record_id        TEXT NOT NULL PRIMARY KEY,
  namespace        TEXT        NOT NULL,
  logical_id       TEXT        NOT NULL,

  status           TEXT        NOT NULL DEFAULT 'pending',
  attempt_count    INTEGER     NOT NULL DEFAULT 0,
  next_attempt_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_error       TEXT,

  claimed_by       TEXT,
  claimed_at       TIMESTAMPTZ,

  enqueued_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at     TIMESTAMPTZ,

  CONSTRAINT fk_embedding_queue_record
    FOREIGN KEY (record_id) REFERENCES record_versions(record_id) ON DELETE CASCADE,
  CONSTRAINT chk_embedding_queue_status
    CHECK (status IN ('pending', 'in_progress', 'completed', 'failed')),
  CONSTRAINT chk_embedding_queue_attempt_count
    CHECK (attempt_count >= 0),
  CONSTRAINT chk_embedding_queue_identifiers_nonblank
    CHECK (btrim(record_id) <> '' AND btrim(namespace) <> '' AND btrim(logical_id) <> ''),
  CONSTRAINT chk_embedding_queue_in_progress_lease
    CHECK ((status = 'in_progress') = (claimed_by IS NOT NULL AND claimed_at IS NOT NULL))
);
```

## Index strategy

Three indexes, each justified. All use `IF NOT EXISTS` so the migration is
replay-safe (per `033_cross_namespace_assertions.sql`'s convention).

- **`idx_embedding_queue_claim` ON `(next_attempt_at)` WHERE `status IN
  ('pending', 'in_progress')`** — the **claim-scan partial index**. The
  worker's `ORDER BY next_attempt_at, enqueued_at LIMIT $1` plan uses this
  index; the partial `WHERE` keeps the index small (terminal `completed` /
  `failed` rows are excluded). This is the index that makes the
  `FOR UPDATE SKIP LOCKED` claim query cheap.

- **`idx_embedding_queue_namespace_logical` ON `(namespace, logical_id)`**
  — supports explicit-requeue lookups (re-queue a known logical identity)
  and the namespace-scoped status view (P5A-07's `vector embeddings
  status --namespace <ns>`).

- **`idx_embedding_queue_status` ON `(status)` WHERE `status IN
  ('pending', 'failed')`** — supports the `vector embeddings status`
  count view (P5A-07) and the operator's "how many stuck rows" view.
  `completed` rows are excluded by the partial `WHERE` because they are
  not interesting for operator triage.

## Constraint strategy

Five CHECK constraints, all enforced by the table DDL:

- **`chk_embedding_queue_status`** — `status IN ('pending', 'in_progress',
  'completed', 'failed')`. The fixed enum.
- **`chk_embedding_queue_attempt_count`** — `attempt_count >= 0`. Monotonic,
  non-negative.
- **`chk_embedding_queue_identifiers_nonblank`** — `btrim(record_id) <> ''
  AND btrim(namespace) <> '' AND btrim(logical_id) <> ''`. Empty-string
  guards on the three identifier columns. This pattern mirrors
  `projection_work`'s `chk_projection_work_values` in
  `026_temporal_projection.sql`.
- **`chk_embedding_queue_in_progress_lease`** — `(status = 'in_progress')
  = (claimed_by IS NOT NULL AND claimed_at IS NOT NULL)`. Biconditional
  invariant: a row cannot be `in_progress` without a lease, and a lease
  cannot exist on a non-`in_progress` row. The `(condition) = (condition)`
  idiom mirrors `projection_work`'s CHECK pattern.
- The **FK constraint `fk_embedding_queue_record`** is also enforced as a
  table constraint (see FK strategy below).

## FK strategy

`record_id REFERENCES record_versions(record_id) ON DELETE CASCADE`:

- CASCADE matches the rule "a deleted underlying record must not leave
  orphan queue rows" and parallels `projection_work`'s CASCADE pattern
  in `026_temporal_projection.sql` (which CASCADEs from `namespaces(name)`).
- The queue table is **record-kind-agnostic** — it does not encode
  `record_kind ∈ {user, imported}` itself. The kind filter is the
  enqueue-time responsibility of `P5A-04`, not this row. A future
  invariant change (e.g. a private never-embedded record class per the
  long-term-planning note) does not require another migration: the same
  queue table is reused, and only the enqueue-time predicate changes.

## Backoff schedule (canonical)

The exact constants (closing `decisions.md`'s
`p5-d4-exact-backoff-schedule-constants` open question). Mirrored in the
SQL header comment at the top of `034_embedding_queue.sql`, in
[`interfaces.md`](./interfaces.md) "Backoff schedule", and in
[`migrations.md`](./migrations.md):

- `base_delay_ms = 5000`.
- `multiplier    = 2.0`.
- `max_attempts  = 5`.

Formula: `delay_n = base_delay_ms × multiplier^(attempt_n - 1)`.

Per-attempt delays: 5 s, 10 s, 20 s, 40 s, 80 s. Cumulative wait before
terminal `failed` ≈ 155 s.

Rationale: conservative for an OpenRouter-class rate-limited endpoint.
Five attempts covers a one60-second-class rate-limit window with a
comfortable margin. The constants are fixed at the SQL header comment,
the three design docs, and the static audit's B4 step; they are NOT
persisted as runtime data (no second table) — the worker (P5A-05) reads
them from the design doc or the SQL header comment.

**Important:** the open-question bullet in `phases/05/decisions.md`
("Exact backoff schedule constants (base delay, multiplier, max attempts)
for P5-D4 — left to P5A-02's Design step to fix against real provider
rate-limit behavior.") is **not** deleted from `decisions.md`. Editing
`decisions.md` would break P5A-01's `audit.phase5-decision-adoption` N1
invariant. The bullet is closed *here* (and in the SQL header), with the
"`decisions.md` retains the open question verbatim" note recorded in
`.docs/current-task/notes.md`.

## Reconciliation against the current migration tail

`033_cross_namespace_assertions.sql` (last entry before `034`) adds
`cross_namespace` to `relationship_assertions` and adds a partial index.
P5A-02's queue is **purely additive**:

- New table (`embedding_queue`); no prior table is altered.
- New indexes; no prior index is altered.
- New CHECK constraints; no prior constraint is altered.
- `POSTGRES_MIGRATION_INVENTORY` is appended to (one new entry at the end);
  no earlier entry is reordered or rewritten. The inventory's preamble
  ("ordered, append-only… existing entries must never be reordered or
  changed") is honored.
- The `009`-skip carve-out in `PostgresStorageProvider.migrate()` does
  not apply to P5A-02 — there is no prior P5A-02 migration to coexist
  with.

No Phase 02/03/04 invariant is reworded. The queue's durable row state
preserves D10's immutable historical policy snapshot guarantee (the
queue's durable row state is preserved as the canonical record of
pending/terminal outcomes). P5-D8's reuse-of-`canTraverse` rule is
inherited by Phase 5B consumers (P5B-05 / P5B-12); P5A-02 does not
itself touch any retrieval-safety code path.
