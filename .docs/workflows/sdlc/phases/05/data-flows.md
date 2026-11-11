# Phase 05 — Embedding-queue data flows (P5A-09)

**Owning row(s):** [`../todo.md`](../todo.md) → `P5A-09` (this slice); future
`P5B-02` will extend with the derived-document invalidation flow (see §5).
**Authoritative table + claim query contract:** [`./interfaces.md`](./interfaces.md).
**Authoritative queue-table spec:** [`./persistence.md`](./persistence.md).
**Authoritative migration note:** [`./migrations.md`](./migrations.md).
**Authoritative command contracts:** [`./commands.md`](./commands.md).
**Authoritative observability contract:** [`./validation.md`](./validation.md).

This file fixes the runtime data flows of the embedding queue
introduced by `P5A-02`, populated by `P5A-04` / `P5A-08`,
drained by `P5A-05`, observed by `P5A-07`, and re-queued by
`P5A-09`. No new tables or DDL are introduced by these flows; every
transition uses the existing generic core queue and helpers.

The **derived-retrieval-document invalidation flow** is reserved
for `P5B-02` (relationship-aware derived retrieval documents). It is
intentionally NOT in this slice so that P5A-09 stays scoped to
"every eligible record is re-queued under the new provider/model"
without overlapping the Phase 5B work.

## §0 Purpose

Four node kinds participate in the embedding-queue data flow:

| Node | Role | Owner |
| --- | --- | --- |
| `record_versions` | The source of truth for "an eligible record". | Core (existing Phase 02 table). |
| `embedding_queue` | The durable per-record lifecycle row. | Core (P5A-02 migration). |
| `EmbeddingWorker` | The consumer that claims rows, embeds, writes outcomes. | Core (P5A-05 service). |
| `doctor` / `vector embeddings status` | Observability pair. | Core (P5A-07 commands). |

A fifth node, `EmbeddingRequeue`, is introduced by P5A-09 (§3). It
populates the queue from `record_versions` when the operator changes
the embedding provider/model — the P5-D6 "acknowledged major
operation" path. It does not replace any of the four above; it
extends the steady-state flow with a one-shot bulk-insert path.

No new tables. No new DDL. No module-owned DDL (per
`.cline/skills/process/SKILL.md` §9 and
`.cline/skills/domain-module-development/SKILL.md` "Non-negotiable
boundary"). No `LISTEN/NOTIFY` channel. No persisted throughput or
ETA cache.

## §1 Steady-state enqueue flow (P5A-04 → P5A-02)

This is the canonical write path that produces a queue row for every
eligible (user / imported) record version.

```text
add / update / mutation-plan / compound write
        │
        ▼
storage.withTransaction(tx => …)
        │
        ├── INSERT INTO record_versions (...)   -- Phase 02 write
        │
        ├── this.enqueueEmbeddingQueueRow(tx, { -- P5A-04 call site
        │       recordId, namespace, logicalId, recordKind
        │   })
        │       │  (one-line forward to enqueueEligibleEmbeddingQueueRow)
        │       ▼
        │   enqueueEligibleEmbeddingQueueRow(tx, params)   -- P5A-08 helper
        │       │  gate: if (recordKind !== 'user' &&
        │       │          recordKind !== 'imported') return;
        │       ▼
        │   INSERT INTO embedding_queue (record_id, namespace, logical_id)
        │     VALUES ($1, $2, $3)
        │     ON CONFLICT (record_id) DO NOTHING
        │
        └── COMMIT (record_versions + embedding_queue atomic)
```

Parallel branch — JSONL import (P5A-08): `JsonlTransferService.import()`
and `JsonlTransferService.importTemporal()` invoke
`reconcileImportedEmbeddingQueue(tx, …)` inside the same
`storage.withTransaction` after `insertRecord`. The helper resolves
the currently configured embedding provider/model once via
`embeddings.modelInfo()` and calls
`enqueueEligibleEmbeddingQueueRow(tx, …)` for each imported
user/imported row whose declared `embedding_provider` /
`embedding_model` either mismatch or are absent. Matching
declared-and-current rows are left alone.

Reconciliation pointers:
- [`decisions.md#P5-D1`](./decisions.md) — mandatory embedding for
  `record_kind ∈ {user, imported}`; the queue exists because writes
  are never rejected for missing embeddings.
- [`decisions.md#P5-D3`](./decisions.md) — generic core queue
  ownership; this flow is a core service, not a module-owned DDL
  or scheduling mechanism.
- [`interfaces.md`](./interfaces.md) — claim query contract;
  `embedding_queue` row identity.
- [`persistence.md`](./persistence.md) — `embedding_queue` table
  spec; canonical INSERT shape.
- [`src/core/embeddings/EmbeddingQueueWriter.ts`](../../../../src/core/embeddings/EmbeddingQueueWriter.ts)
  — the P5-D1 gate predicate lives here, byte-for-byte.

## §2 Worker drain flow (P5A-05)

This is the consumer side of the steady-state flow. The
`vector embeddings process` worker command reads pending rows,
embeds them, and writes lifecycle outcomes back under P5-D4 bounded
retry and P5-D5 concurrent-worker safety.

```text
vector embeddings process
        │
        ▼
new EmbeddingWorker({ storage, embeddings }).run({ namespaces, ... })
        │
        ▼ loop until empty / maxRecords reached
        │
        ├── claimBatch({ namespaces, limit, workerId })
        │       │
        │       ├── SELECT record_id, namespace, logical_id, attempt_count
        │       │   FROM embedding_queue
        │       │  WHERE status IN ('pending')
        │       │    AND next_attempt_at <= NOW()
        │       │    AND (claimed_at IS NULL
        │       │         OR claimed_at < NOW() - INTERVAL '5 minutes')
        │       │  ORDER BY next_attempt_at, enqueued_at
        │       │  LIMIT $1
        │       │  FOR UPDATE SKIP LOCKED
        │       │
        │       └── UPDATE embedding_queue
        │              SET status='in_progress', claimed_by=$workerId,
        │                  claimed_at=NOW()
        │            WHERE record_id = ANY($claimedIds)
        │
        ├── for each claimed row:
        │       │
        │       ├── embeddings.modelInfo()  → { provider, model, ... }
        │       ├── build embedding text (content/payload/title/summary/tags)
        │       ├── embeddings.embed({ model, input })
        │       │
        │       └── success path (short owned-lease outcome tx):
        │              SELECT queue row FOR UPDATE WHERE in_progress + claimed_by
        │              UPDATE exact record_versions SET embedding, provider, model,
        │                dimensions, embedding_state='completed', embedded_at=…
        │              UPDATE same owned queue row SET status='completed',
        │                completed_at=NOW(), last_error=NULL, claimed_by=NULL,
        │                claimed_at=NULL
        │       └── failure path with attempt_count + 1 < max_attempts:
        │              markRetry(...) → UPDATE … SET status='pending',
        │                                            attempt_count+=1,
        │                                            next_attempt_at=NOW()
        │                                              + (5s × 2^(attempt-1)),
        │                                            last_error=…
        │       └── failure path with attempt_count + 1 >= max_attempts:
        │              markFailed(...) → atomically UPDATE exact version and
        │                                  owned queue row to status='failed'
        │
        └── sleep(1s) on empty claim (or exit if --once)
```

The `FOR UPDATE SKIP LOCKED` lock is held only across the short
claim transaction (not across the embedding network call), so
concurrent workers can claim different rows in parallel (P5-D5).
Each outcome transaction verifies that the row remains `in_progress` and owned by
the worker before it mutates either table, so a lost lease cannot overwrite a later
worker's outcome. Queue completion is committed atomically with durable exact-version
embedding persistence.

Reconciliation pointers:
- [`decisions.md#P5-D4`](./decisions.md) — bounded retry with
  exponential backoff; terminal `failed` requires an explicit
  requeue.
- [`decisions.md#P5-D5`](./decisions.md) — concurrent-worker safety
  via `SELECT … FOR UPDATE SKIP LOCKED`.
- [`interfaces.md`](./interfaces.md) "Claim query contract" and
  "Companion queries" verbatim.
- [`persistence.md`](./persistence.md) "Backoff schedule" — the
  canonical `base_delay_ms = 5000`, `multiplier = 2.0`,
  `max_attempts = 5` constants.

## §3 Provider/model-change requeue flow (P5A-09)

This is the bulk-insert path introduced by P5A-09 — the operator-
facing trigger for the P5-D6 acknowledged major operation.

```text
1. Operator changes config.embedding.provider / config.embedding.model
   (env / file config / CLI override) and restarts the CLI.
   ContextFactory.createOpenRouterEmbeddingProvider(config) constructs
   the new EmbeddingProvider.  No code path mutates config.embedding
   in-process.

2. Operator invokes:
        vector embeddings requeue [--namespace <name>]...

3. embeddingsRequeueCommand.run(input, context) calls:
        new EmbeddingRequeue({ storage: context.storage })
            .requeueAllEligible({ namespaces })

4. EmbeddingRequeue.requeueAllEligible opens ONE
   storage.withTransaction(tx => …):
        │
        ├── SELECT record_id, namespace, logical_id, record_kind
        │   FROM record_versions
        │  WHERE is_current = true
        │    AND status = 'active'
        │    AND record_kind IN ('user', 'imported')
        │    [AND namespace = ANY($1::text[])]
        │
        └── for each row:
                enqueueEligibleEmbeddingQueueRow(tx, {
                    recordId, namespace, logicalId, recordKind,
                })
                    │  gate (P5-D1, byte-for-byte):
                    │  if (recordKind !== 'user' &&
                    │      recordKind !== 'imported') return;
                    ▼
                INSERT INTO embedding_queue (record_id, namespace,
                    logical_id) VALUES ($1, $2, $3)
                    ON CONFLICT (record_id) DO NOTHING

5. Command returns:
        { namespaces, eligible: <SELECT count>, requeued: <same>,
          dryRun: false }

6. Operator monitors progress with the EXISTING P5A-07 commands:
        vector embeddings status [--namespace <name>] [--window <s>]
        → depth.{pending, inProgress, failed, completed},
          throughputPerSecond, etaSeconds, generatedAt
        vector doctor
        → embeddingQueue.status === 'error' if no provider configured
          while pending backlog > 0
```

### §3.1 Why a CLI trigger, not a documented manual procedure

The P5-D6 invariant "re-queues every eligible record" requires the
SELECT and INSERTs to live in one core-owned function so the
`ON CONFLICT (record_id) DO NOTHING` deduplication, the gate
predicate, and the per-row transaction semantics are auditable
end-to-end with a single named fixture. A "manual SQL recipe" would
push the gate predicate and deduplication into an operator script
outside the core boundary (violating `.cline/skills/process/SKILL.md`
§9) and would create a race window between a partial bulk insert
and the worker's `FOR UPDATE SKIP LOCKED` claim. P5A-09 ships
`vector embeddings requeue` as the primary path; no manual recipe is
documented as an alternative.

### §3.2 Idempotency contract

The canonical `INSERT … ON CONFLICT (record_id) DO NOTHING` makes
the requeue safe to repeat. Three row states are observed:

| Pre-requeue `embedding_queue.status` | Post-requeue behavior |
| --- | --- |
| `pending` | No-op (ON CONFLICT preserves existing row; the worker still owns the lease). |
| `in_progress` | No-op (worker's lease is preserved; the requeue is serialized by the FK). |
| `completed` | No-op (existing row preserved; the new embedding will NOT overwrite the previous vector under P5A-09 — P5B-10 owns the explicit `completed → pending` reset path). |
| `failed` | No-op (existing `failed` row preserved; P5B-10 owns the explicit requeue-from-`failed` action). |
| absent | Insert with `status='pending'`; the worker claims it on its next drain. |

### §3.3 Eligible-set selection rule

The requeue SELECT is exactly:

```sql
WHERE is_current = true
  AND status = 'active'
  AND record_kind IN ('user', 'imported')
```

Practical exclusions (each verified by the integration test's
negative-control assertions):

- `is_current = false` rows (superseded by a newer version) are NOT
  selected.
- `status NOT IN ('active')` rows (`deleted`, `superseded`,
  `draft`) are NOT selected.
- `record_kind IN ('system', 'internal')` rows are NOT selected.

Rationale: P5-D1 lifecycle is per-version; only the current active
user/imported version contributes to retrieval. Re-embedding a
superseded version wastes compute and pollutes the audit trail.

### §3.4 Concurrent-worker safety preserved

The requeue tx holds no `FOR UPDATE` / `LISTEN/NOTIFY`. The worker's
`FOR UPDATE SKIP LOCKED` claim path (P5-D5) does not contend with
the bulk SELECT-and-insert pattern. Concurrent requeue invocations
are serialized by PostgreSQL row locks on the underlying
`record_versions` reads, but no application-level lock is needed.
The bulk INSERT writes one row per eligible `record_id`; the
worker's claim query joins on the same primary key, so two parallel
requeue invocations cannot produce duplicate `embedding_queue` rows
for the same `record_id` (the PK constraint + ON CONFLICT together
prevent that).

### §3.5 Operator experience

1. Operator changes `VDB_EMBEDDING_PROVIDER` / `VDB_EMBEDDING_MODEL`
   (or `vdb.config.json`'s `embedding` block, or `--embedding-provider`
   on the CLI).
2. Operator restarts the CLI / worker process(es).
3. Operator runs `vector embeddings requeue` (optionally with
   `--dry-run` first to confirm the count).
4. Operator runs `vector embeddings status` repeatedly to watch
   the depth / throughput / ETA drain.
5. When `depth.pending === 0` and `depth.completed` matches the
   pre-requeue total, the operation is complete.

The `doctor` command's existing `embeddingQueue` hard-error check
(P5A-07) still fires if a provider is unconfigured while a backlog
exists — the same one-line pointer in `embeddingQueue.message`
instructs the operator to run `vector embeddings status`.

Reconciliation pointers:
- [`decisions.md#P5-D3`](./decisions.md) — generic core queue
  ownership; the requeue is a core service, not a module-owned DDL
  or scheduling mechanism.
- [`decisions.md#P5-D5`](./decisions.md) — concurrent-worker
  safety; the requeue tx holds no claim lock, and the worker's
  `FOR UPDATE SKIP LOCKED` claim path is unaffected.
- [`decisions.md#P5-D6`](./decisions.md) — provider/model change
  is an acknowledged major operation; full re-embed is the
  intended behavior.
- [`interfaces.md`](./interfaces.md) — `embedding_queue` row
  identity, claim query contract.
- [`persistence.md`](./persistence.md) — canonical INSERT shape.
- [`commands.md`](./commands.md) §"`vector embeddings requeue`
  (P5A-09)" — grammar, options, output shape.
- [`README.md`](./README.md) "Phase 5A gate criterion #6" — the
  doctor hard-error check already exists; P5A-09 makes it useful in
  the requeue context.

## §4 Reconciliation pointers (data-flow ↔ decision)

- **Steady-state enqueue (§1)** ↔ `decisions.md#P5-D1`,
  `#P5-D3`, `interfaces.md`, `persistence.md`,
  `src/core/embeddings/EmbeddingQueueWriter.ts`.
- **Worker drain (§2)** ↔ `decisions.md#P5-D4`, `#P5-D5`,
  `interfaces.md` "Claim query contract" + "Companion queries",
  `persistence.md` "Backoff schedule",
  `src/core/embeddings/EmbeddingWorker.ts`.
- **Requeue (§3)** ↔ `decisions.md#P5-D6`, `interfaces.md`,
  `persistence.md`, `commands.md` §"`vector embeddings requeue`
  (P5A-09)", `src/core/embeddings/EmbeddingRequeue.ts` (P5A-09).
- **Observability (§1+§2+§3)** ↔ P5A-07's
  `vector embeddings status` / `doctor` (`validation.md`).

## §5 Derived retrieval document persistence (P5B-02 C1)

P5B-02's generic persistence slice introduces durable but disposable retrieval
accelerators. It does not alter canonical assertion/evidence meaning:

```text
generic generation service (C2) → derived_retrieval_documents
                                      ├─ source assertion membership (exact IDs)
                                      └─ source version membership (exact IDs)
```

The generator supplies the maximum represented assertion `ingestion_sequence` as the
source watermark, valid/transaction scope, P5B-01 embedding identity, and algorithm
version. Because assertion writes are append-only graph changes, the C2 generic
assertion-write observer atomically changes active documents in the assertion namespace
to `invalidated` after canonical assertion/temporal persistence succeeds but before the
root transaction commits. A rebuild creates a new document instead of treating a derived
row as canonical proof. Phase 02 applicability continues to consume only assertions.

## §6 Embedding/model migration retention (P5B-10)

`vector embeddings requeue` is the existing explicit operator trigger. For each eligible
current active user/imported version, one transaction copies the current vector and its
provider/model/dimensions/text-hash/timestamp into generic `prior_embedding*` fields,
clears the replacement fields, and resets a terminal queue row to `pending`. The existing
worker then writes the new provider result into `embedding*` but leaves `prior_embedding*`
intact. This is the active evaluation window: `vector search ... --vector-source current`
uses the replacement index, `--vector-source prior` uses the old index, and the default
`automatic` source uses replacement when present or prior while it is pending. Thus search
never disappears during migration and an operator can compare old/new results.

Old vectors are discarded only by the explicit core-owned `vector embeddings migration
finalize [--namespace <name>]...` command after evaluation. The command clears only prior
fields; it never changes replacement vectors or queue state. There is no automatic cutover,
background deletion, module-owned DDL, or cross-dimension conversion. Migration `036` is
additive and provides a separate HNSW index for retained vectors.

## §7 Out of scope / Reserved for later rows

- **Derived-retrieval-document template semantics** — the generic C2 materializer emits
  relationship-context lines only. SDLC-specific templates remain reserved for later
  module-owned work; C1/C2 own only generic model/storage/generation/invalidation.
- **Automatic migration cutover or old-vector deletion** — P5B-10 deliberately
  requires explicit `embeddings migration finalize` after operator evaluation;
  no background operation may discard comparison vectors.
- **Re-queueing non-current (superseded) versions** — out of scope
  per P5-D1 lifecycle (superseded versions no longer contribute to
  retrieval).
- **Changing `record_versions.embedding` column dimensionality** —
  out of scope; `001_init.sql` is `vector(1536)` and P5B-10 owns any
  change. A model that emits vectors of different dimensionality
  will fail at write time; the operator must revert configuration
  and re-run.
- **Hash-based multi-queue / multi-worker routing** — deferred per
  `.docs/long-term-planning/phase5_embedding_queue_scaling_notes.md`
  §1.
