# Phase 05 — Embeddings worker command contracts (P5A-05), add/update `--wait-for-embedding` (P5A-06), `vector embeddings status` (P5A-07), `vector embeddings requeue` (P5A-09), and semantic-link proposals (P5B-09)

**Owning rows:** [`../todo.md`](../todo.md) → `P5A-05`, `P5A-06`, `P5A-07`, `P5A-09`, `P5B-09`.
**Authoritative table + claim query contract:** [`interfaces.md`](./interfaces.md).
**Authoritative storage spec:** [`persistence.md`](./persistence.md).
**Authoritative migration note:** [`migrations.md`](./migrations.md).
**Authoritative observability contract:** [`validation.md`](./validation.md).
**Step files:** [`steps/P5A-05-embeddings-process-worker.md`](./steps/P5A-05-embeddings-process-worker.md), [`steps/P5A-06-wait-for-embedding-flag.md`](./steps/P5A-06-wait-for-embedding-flag.md), [`steps/P5A-07-embeddings-status-and-doctor.md`](./steps/P5A-07-embeddings-status-and-doctor.md).

This file fixes the runtime contract of the `vector embeddings process`
worker command introduced by `P5A-05` and the `--wait-for-embedding`
flag added to `add`/`update` by `P5A-06`. The worker and the wait are
generic core services; **no module-owned DDL** is permitted (per
`.cline/skills/process/SKILL.md` §9 and
`.cline/skills/domain-module-development/SKILL.md` "Non-negotiable
boundary"). The queue is single-family in this phase; hash-based
multi-queue/multi-worker routing is explicitly deferred per
[`.docs/long-term-planning/phase5_embedding_queue_scaling_notes.md`](../../../../long-term-planning/phase5_embedding_queue_scaling_notes.md)
§1.

The `--wait-for-embedding` flag is a **read-only observation** of the
queue row's `status` column; it introduces no new table, no new
column, no `LISTEN/NOTIFY` channel, and no `FOR UPDATE`. The wait
fires only on the non-`dryRun` path after the write commits.

`P5-D2`'s open question about a module-needing-extension-point for
embedding text is **out of scope** for this row; the worker reuses the
canonical content/payload/title/summary/tags default that P5A-03 fixed.

## Grammar

```text
vector embeddings process [--namespace <name>]... [--batch-size <n>] [--max-records <n>] [--claim-limit <n>] [--once] [--json] [--dry-run] [--verbose]

Options:
  --namespace <name>   Repeatable. Narrows the worker to one or more
                       specific namespaces; default is global
                       (claim rows from every namespace). Empty-
                       string values are dropped. The list is de-
                       duplicated.
  --batch-size <n>     Maximum number of rows claimed per inner loop
                       iteration; default 10.
  --max-records <n>    Total upper bound on rows processed per
                       invocation; default unlimited (worker drains
                       the queue until empty).
  --claim-limit <n>    Per-iteration `LIMIT $1` passed to the claim
                       query; default 1.
  --once               If present, exit after the first empty claim
                       (the default behavior is to loop until
                       --max-records is reached or no rows are
                       claimable for one second).
```

The global options `--json`, `--dry-run`, `--namespace` (single
string), and `--verbose` from `applyGlobalOptions` (see
`src/core/cli/commandAdapter.ts`) still apply. The global
`--namespace` selects the operator's "current namespace" context but
the subcommand-local `--namespace` (repeatable array) is what narrows
the queue scope. The two are deliberately distinct; the command's
`parse()` must NOT collapse them.

## `vector semantic links` (P5B-09)

```text
vector semantic links propose --source-id <logical-id> --target-id <logical-id>
  --predicate <predicate> --threshold <0..1> [--category logical|evidentiary]
  [--actor-id <id>] [--namespace <name>] [--dry-run] [--json]
vector semantic links review <proposal-logical-id> [--namespace <name>] [--json]
vector semantic links accept <proposal-logical-id> [--actor-id <id>]
  [--actor-kind human|agent|service] [--namespace <name>] [--dry-run] [--json]
vector semantic links reject <proposal-logical-id> [--actor-id <id>]
  [--actor-kind human|agent|service] [--namespace <name>] [--dry-run] [--json]
```

`propose` is explicitly operator-triggered. It reads the named current, active, embedded
pair in the selected namespace and creates a generic internal proposal only if its cosine
similarity is at least `--threshold`; it never creates an assertion or legacy direct
relationship. `review` is read-only. `reject` appends a rejected proposal version and
never creates a relationship. `accept` is the sole mutation that can create a governed
relationship: it resolves the current active policy, requires asserted storage, and calls
the existing `RelationshipAssertionService` path with the proposal's exact candidate
versions. Its result includes the accepted proposal and governed assertion receipt. If the
assertion is rejected, no accepted proposal successor is written. `--dry-run` returns the
planned proposal/assertion shape without persistence.

Examples:

```bash
vector embeddings process
vector embeddings process --namespace myns --namespace otherns
vector embeddings process --batch-size 25 --max-records 100
vector embeddings process --once --json
```

## Scope

- **No `--namespace` flag** → claim rows from every namespace
  (`embedding_queue` rows whose `status = 'pending'` regardless of
  `namespace`). This is the documented "global-by-default" behavior.
- **One or more `--namespace <name>` flags** → the worker's claim
  query appends `AND namespace = ANY($namespaces::text[])` to the
  canonical `WHERE` clause in `interfaces.md`. The list is de-
  duplicated and empty-string entries are dropped before binding.
- **Unknown namespace** → not an error at parse time; the claim query
  simply returns zero rows. (The worker does not enumerate
  namespaces.) A future status command (P5A-07) will surface depth.

## Claim / embed / write-outcome transaction shape

The worker implements the canonical claim transaction from
`interfaces.md` lines 86–112 byte-for-byte (except for the optional
namespace clause), performs the embedding work AFTER `COMMIT` of the
claim transaction (so the row lock window is short), then performs a
separate write-outcome transaction (`complete` or `fail-with-backoff`
or `release-lease`) using the companion queries already documented in
`interfaces.md` lines 114–130. The shape:

```text
┌─────────────────────────────────────────────────────────────────────┐
│ Claim transaction (short; row locks held only inside this tx)       │
│                                                                     │
│   BEGIN;                                                            │
│   SELECT record_id, namespace, logical_id, attempt_count            │
│     FROM embedding_queue                                            │
│    WHERE status IN ('pending')                                      │
│      AND next_attempt_at <= NOW()                                   │
│      AND (claimed_at IS NULL OR claimed_at < NOW() - INTERVAL '5 minutes') │
│      [AND namespace = ANY($namespaces::text[])]                     │
│    ORDER BY next_attempt_at, enqueued_at                            │
│    LIMIT $1                                                         │
│    FOR UPDATE SKIP LOCKED;                                          │
│                                                                     │
│   UPDATE embedding_queue                                            │
│      SET status = 'in_progress',                                    │
│          claimed_by = $workerId,                                    │
│          claimed_at = NOW()                                         │
│    WHERE record_id = ANY($claimedIds);                              │
│   COMMIT;                                                           │
└─────────────────────────────────────────────────────────────────────┘
                                  │
                                  ▼
┌─────────────────────────────────────────────────────────────────────┐
│ Embedding work (outside any tx; per claimed row)                   │
│                                                                     │
│   SELECT record_kind, title, summary, content, payload, tags        │
│     FROM record_versions WHERE record_id = $1 AND ...;              │
│   call embeddings.embed({ model, input: buildEmbeddingTextForWorker(record) }); │
│   on success: retain the complete EmbeddingResult                   │
│   on failure: capture err.message                                   │
└─────────────────────────────────────────────────────────────────────┘
                                  │
                                  ▼
┌─────────────────────────────────────────────────────────────────────┐
│ Write-outcome transaction (short; one row per outcome)              │
│                                                                     │
│   Success → verify `in_progress` owned lease with `FOR UPDATE`;      │
│             update exact `record_versions` embedding, provider,      │
│             model, dimensions, state, and timestamp; then update     │
│             the same owned queue row to `completed`, in one tx.      │
│   Failure, attempt_count + 1 < max_attempts:                        │
│          → "Mark failed with backoff" from interfaces.md:122–127    │
│            (CASE WHEN … THEN 'failed' ELSE 'pending';               │
│             attempt_count = attempt_count + 1;                      │
│             next_attempt_at = NOW() + interval …;                   │
│             last_error = $err)                                      │
│   Failure, attempt_count + 1 >= max_attempts:                       │
│          → verify owned lease; atomically mark exact version and     │
│            queue row terminally `failed`.                            │
│   Worker died mid-flight (caught at next-loop boundary):           │
│          → "Release / lease-expiry" from interfaces.md:114–118      │
│            on any rows this worker previously claimed but never     │
│            wrote an outcome for. (The WHERE claimed_by = $workerId │
│            guard ensures we only release our OWN lease.)            │
└─────────────────────────────────────────────────────────────────────┘
```

**Critical: row locks held only across the claim tx.** The embedding
work is the slow step (a network call to the provider). Holding the
`FOR UPDATE SKIP LOCKED` lock across it would block every other worker
in the database for the duration of the network round-trip, which would
defeat `P5-D5`'s purpose. The "set lease in the same tx, release it
in a separate tx" pattern is the correct shape.

**Completion truthfulness:** a queue row may transition to `completed` only in
the same short, owned-lease outcome transaction that persists its full
`EmbeddingResult` on the exact `record_versions` row: `embedding`,
`embedding_provider`, `embedding_model`, `embedding_dimensions`,
`embedding_state = 'completed'`, and `embedded_at`. If the worker no longer
owns an `in_progress` queue row, it changes neither table and does not report a
completed outcome. Retry attempts leave the version `pending`; the fifth failed
attempt atomically changes the owned queue row and exact version to `failed`.

## Bounded retry and backoff

The exact constants (canonical reference:
[`persistence.md`](./persistence.md), mirrored at the top of
`src/core/storage/postgres/sql/034_embedding_queue.sql`):

- `base_delay_ms = 5000` (5 s).
- `multiplier    = 2.0` (`delay_n = base × 2^(attempt_n − 1)`).
- `max_attempts  = 5`.

Per-attempt delays: 5 s, 10 s, 20 s, 40 s, 80 s. Cumulative wait
before terminal `failed` ≈ 155 s. The worker reads these constants
from the design doc (not persisted as runtime data). The companion
query in `interfaces.md` computes `NOW() + (interval '$base_delay ms'
* pow($multiplier, attempt_count))` so the SQL formula matches the JS
formula exactly.

A worker **must not** re-enqueue or re-claim a row in terminal
`'failed'` without an explicit requeue call (P5A-07's concern).

## Embedding text builder

The worker has its own local helper `buildEmbeddingTextForWorker`
(byte-equivalent to `RecordService.buildEmbeddingText` at
`src/core/storage/RecordService.ts:488`). The composer is the canonical
P5A-03 labeled-section shape: Title / Summary / Content / Payload /
Tags, `\n`-joined, hard-truncated at `MAX_EMBEDDING_TEXT_LENGTH =
10_000`. `metadata` is excluded (per P5-D2). The duplication is
deliberate because `RecordService.buildEmbeddingText` is `private`;
consolidating it into a shared private helper is a future cleanup
step, not P5A-05's scope.

## Loop cadence

When the loop's claim returns 0 rows, the worker sleeps 1 s before
retrying (so a busy-loop does not hammer PostgreSQL). The operator can
opt out with `--once`, which exits after the first empty claim.

## No-material guard

P5A-04's enqueue-time gate (`record_kind ∈ {user, imported}`) is the
upstream filter; the worker trusts the gate. If, despite the gate, a
row whose `buildEmbeddingTextForWorker` returns an empty string
reaches the worker, the worker still calls `embeddings.embed()` (with
the empty input) and writes a successful queue outcome. Defense in
depth; no separate guard needed.

## Reconciliation pointers

- `decisions.md#P5-D3` — generic core queue ownership; no module-owned
  DDL.
- `decisions.md#P5-D4` — bounded retry; terminal `failed`; explicit
  requeue.
- `decisions.md#P5-D5` — `SELECT … FOR UPDATE SKIP LOCKED` claim
  mechanism.
- `decisions.md#P5-D8` — retrieval-safety authorization reuse (this row
  is not on the Phase 5B path; P5B-* consumes
  `CrossNamespacePolicy.canTraverse` before expansion).
- `decisions.md#P5-D3` — queue-row lifecycle (the `--wait-for-embedding`
  flag added by `P5A-06` observes the terminal outcomes the worker
  writes; no new core mechanism, no module ownership).
- `phases/05/decisions.md` retains the open-question bullet on backoff
  schedule constants verbatim per P5A-01 audit N1 invariant; P5A-02's
  Design step closed the bullet canonically in `persistence.md` and
  mirrored it here.

## Co-existence with P5A-04 (transition window)

`RecordService.embedCommittedRecord` (lines 1492–1515) still runs on
the public `create()` / `update()` write paths during the P5A-04
transition window. P5A-05's worker covers the queue-row path with its
own claim/embed/write-outcome loop. The worker owns durable outcome persistence
for the queue path: success atomically stores the full result on the exact
version and completes its owned queue row; terminal failure atomically marks
both exact rows failed. Consolidating or retiring the legacy inline path is a
future step after P5A-09 evaluates model change.

## Add/update `--wait-for-embedding` flag (P5A-06)

### Grammar (extension of `add`/`update`)

```text
vector add    ... [--wait-for-embedding] [--wait-timeout <seconds>]
vector update  ... [--wait-for-embedding] [--wait-timeout <seconds>]
```

### Options

- **`--wait-for-embedding`** (boolean, default `false`).

  If present, block the command until the queued embedding for the
  just-written version reaches a terminal state (`completed` or
  `failed`) or the timeout elapses. Default: omit → return
  immediately after the write commits, regardless of embedding
  outcome (P5-D1 / P5-D3 unchanged). The default is the documented
  non-breaking invariant for callers and existing scripts.

- **`--wait-timeout <seconds>`** (number, optional).

  Seconds to wait before giving up. Default `60` (i.e.
  `DEFAULT_WAIT_TIMEOUT_MS = 60_000`). Minimum `1`. Values that are
  non-finite or `< 1` are clamped to `undefined` (default applied).
  Ignored unless `--wait-for-embedding` is also present.

### Polling mechanism

Bounded polling of the `embedding_queue` row keyed by
`record_id = result.recordId`. Poll every `POLL_INTERVAL_MS = 250`
(fixed; not configurable in this step). The poll is a single
`SELECT status, attempt_count, last_error, completed_at FROM
embedding_queue WHERE record_id = $1` issued via
`context.storage.query`. **No `FOR UPDATE`, no `LISTEN/NOTIFY`** — the
wait is purely a read; it does not contend with the worker's
`FOR UPDATE SKIP LOCKED` claim lock. The wait does not mutate the
queue row, the record version, or `CreateRecordResult`.

### Terminal states observed

| Queue row `status` | Wait outcome |
| --- | --- |
| `'completed'` | `terminal = 'completed'` — success; loop exits. |
| `'failed'` | `terminal = 'failed'` — terminal failure (P5-D4 bounded retry exhausted); loop exits. |
| `'pending'` or `'in_progress'` | Intermediate; loop continues. |
| row absent | `terminal = 'absent'` — P5A-04 exempt kind (`system` / `internal`); wait returns immediately. |

### Timeout behavior

When `elapsedMs >= timeoutMs`, the wait returns the command's base
`AddResult` / `UpdateResult` with `terminal = 'timeout'`,
`timedOut = true`, and `embeddingState` reflecting whatever
`RecordService` set on `record_versions.embedding_state` (P5A-04's
inline path may have set it to `'completed'` synchronously even
though the queue row was still `'pending'`). A timeout is a
documented non-blocking outcome; the operator consults
`vector embeddings status` (P5A-07) or re-runs with a larger
`--wait-timeout`.

### No-row case

If the polled `record_id` does not exist in `embedding_queue`, the
wait returns the command's base result immediately. This matches the
"nothing to wait on" semantics for P5A-04 exempt kinds
(`system` / `internal`) and is documented as the no-op path. The
default (no-flag) path is unchanged.

### Non-blocking default

The flag is off by default on both `add` and `update`. Omitting it
preserves the existing behavior — the command returns as soon as the
write commits, even if no embedding provider is configured or the
worker hasn't claimed the row yet. This is the documented
non-breaking invariant.

### Out of scope for this row

- `vector embeddings status` command (P5A-07).
- `doctor` hard-error change (P5A-07).
- JSONL import embedding reconciliation (P5A-08).
- Provider/model-change procedure (P5A-09).
- Audit-matrix update (P5A-10).
- Phase 5B retrieval work (P5B-*).
- A new flag on `vector embeddings process` (a worker-side concern; a
  separate row if ever needed).
## `vector embeddings status` (P5A-07)

This section fixes the runtime contract of the `vector embeddings
status` observability command introduced by `P5A-07`. The status
command is a **read-only** view over the `embedding_queue` table
created by `P5A-02` and drained by `P5A-05`'s worker. It implements
P5-D6's "report queue depth and a throughput-derived
estimated-time-remaining (computed from a rolling, non-persisted
window of recent worker completions)" rule. No new table, no new
column, no `LISTEN/NOTIFY`, no `FOR UPDATE`; the status command only
runs two aggregate `SELECT`s and computes its result in memory.

`vector embeddings status` is a sibling of `vector embeddings process`
in the `embeddings` family. The two commands share the same
namespace-scoping convention (repeatable `--namespace`, global by
default, unknown-namespace returns zero rows, not an error) but
`status` adds the rolling-window knob and never mutates the queue.

### Grammar

```text
vector embeddings status [--namespace <name>]... [--window <seconds>] [--json]
```

Options:

- `--namespace <name>` Repeatable. Narrows the status view to one or
  more specific namespaces; default is global (every namespace).
  Empty-string values are dropped. The list is de-duplicated. The
  global `--namespace` from `applyGlobalOptions` (single string) is
  distinct from this subcommand-local repeatable option — they are
  not collapsed.
- `--window <seconds>` Number of seconds the rolling window covers for
  the throughput calculation. Default `WINDOW_SECONDS_DEFAULT = 300`
  (5 minutes — mirrors the `embedding_queue` 5-minute stale-lease
  fence in `interfaces.md` and `034_embedding_queue.sql`).
  `MIN_WINDOW_SECONDS = 1`; values `< 1` clamp to default (mirrors
  `--wait-timeout`'s clamping in P5A-06). The flag is integer seconds.
- `--json` (boolean, default `false`). Machine-readable output.
  Global; applies to every command.

The global options `--dry-run`, `--verbose`, and `--command-file` from
`applyGlobalOptions` still apply. `vector embeddings status` is a
read-only command; `--dry-run` is a no-op (the status query has no
side effects regardless of `--dry-run`). `supportsCommandFile: true`.

Examples:

```bash
vector embeddings status
vector embeddings status --json
vector embeddings status --namespace myns --namespace otherns
vector embeddings status --window 60
vector embeddings status --window 60 --namespace myns --json
```

### Scope semantics

- **No `--namespace` flag** → report depth/throughput/ETA for every
  namespace.
- **One or more `--namespace` flags** → report only for the listed
  namespaces. The status query's `WHERE namespace = ANY($1::text[])`
  clause is included only when `namespaces.length > 0` (mirroring
  `claimBatch`'s branch on `namespaces.length > 0` in
  `EmbeddingWorker.ts`).
- **Unknown namespace** → not an error at parse time; the
  count-by-status `GROUP BY` query simply returns zero rows for that
  namespace's slice, and the operator sees zero counts (mirroring
  `process`'s "unknown namespace → not an error at parse time; the
  claim query simply returns zero rows" rule).

### Output shape

The status command produces one structured result. The
`OutputFormatter` renders it as JSON (`--json`) or human-readable
text.

JSON:

```json
{
  "namespaces": ["ns1", "ns2"],
  "windowSeconds": 300,
  "depth": {
    "pending": 42,
    "inProgress": 3,
    "failed": 5,
    "completed": 1000
  },
  "throughputPerSecond": 0.06666666666666667,
  "etaSeconds": 630,
  "generatedAt": "2026-09-11T14:32:17.123Z"
}
```

Field semantics:

- `namespaces`: the (de-duplicated, non-empty trimmed) list of
  namespaces the operator passed; the empty list means "global" (every
  namespace).
- `windowSeconds`: the rolling-window duration used for throughput
  computation. Echoes the resolved `--window` value or the default.
- `depth.pending`: count of `embedding_queue` rows with
  `status = 'pending'`. Drives the ETA.
- `depth.inProgress`: count of rows with `status = 'in_progress'`
  (claimed by a worker, not yet finished).
- `depth.failed`: count of terminal `failed` rows (P5-D4 bounded
  retry exhausted; requires an explicit requeue, deferred to P5A-08 /
  P5A-09).
- `depth.completed`: count of terminal `completed` rows.
- `throughputPerSecond`: rolling-window average completions per
  second, computed in-memory from a single `SELECT COUNT(*)`
  against `embedding_queue`. Cold-start (`count = 0`) yields `0`.
- `etaSeconds`: estimated seconds to drain the pending backlog,
  computed in-memory as `pending > 0 && throughput > 0
  ? Math.round(pending / throughput) : null`. `null` means no
  throughput sample is available (cold-start) OR no pending rows.
- `generatedAt`: ISO-8601 timestamp the read completed; pure metadata
  for the operator; not used in any computation.

Human-readable output is a multi-line block:

```text
Embedding queue status
  namespaces:    <list, "all" if empty>
  window:        <n> seconds
  depth:
    pending:     <int>
    in_progress: <int>
    failed:      <int>
    completed:   <int>
  throughput:    <n.nnn> /sec
  ETA:           <n> seconds   (or "n/a (no throughput sample)" / "n/a (no pending rows)")
  generated_at:  <ISO-8601>
```

### Throughput calculation (in-memory only)

The throughput calculation is **in-memory only** per P5-D6's "rolling,
non-persisted window of recent worker completions" rule. There is no
persisted throughput-rate table, no cache, no exponential moving
average stored on disk; the status command computes the rate from a
single fresh `SELECT COUNT(*)` on each invocation.

```sql
SELECT COUNT(*)::int AS n
  FROM embedding_queue
 WHERE status = 'completed'
   AND completed_at >= NOW() - ($1::int * INTERVAL '1 second');
```

`throughputPerSecond = count / windowSeconds`. The result is a
floating-point number with up to double-precision rounding
(`count / windowSeconds` in JavaScript). Cold-start semantics: when
`count = 0` (or when `pending = 0`), the status command returns
`throughputPerSecond = 0` and `etaSeconds = null`. The operator sees
"ETA: n/a (no throughput sample)" or "ETA: n/a (no pending rows)" —
this is the P5-D6 "cold-start is acceptable" rule.

The query rides the `idx_embedding_queue_status` partial index (P5A-02
contribution; index `WHERE status IN ('pending', 'failed')`) — the
status command's depth query and the doctor's `pendingCount` query
both use this index, so a busy queue does not slow the status command
beyond the cost of the count.

### ETA calculation (in-memory only)

`etaSeconds = pending > 0 && throughputPerSecond > 0
? Math.round(pending / throughputPerSecond) : null`.

The ETA is computed **at command-invocation time** from the two
fresh `SELECT`s; no second-rate lookup, no persisted
`last_throughput` table. The P5-D6-required evidence ("a fixture
proving the ETA calculation responds to a synthetic throughput sample
without requiring persisted state") is proven by the T2 integration
fixture in `tests/integration/embeddingStatus.integration.test.ts`,
which seeds two states (zero completed rows in window, then N
recently-completed rows) and shows that the same in-memory computation
returns `etaSeconds = null` in the first state and `etaSeconds =
Math.round(pending / (N / 300))` in the second.

### Depth-count query (read-only)

```sql
SELECT status, COUNT(*)::int AS n
  FROM embedding_queue
[WHERE namespace = ANY($1::text[])]
 GROUP BY status;
```

The result rows are mapped to the four `depth.*` fields
(`pending / inProgress / failed / completed`). The optional `WHERE`
clause is omitted when `namespaces.length === 0` (global scope).

### Reconciliation pointers

- [`decisions.md#P5-D3`](./decisions.md) — generic core queue
  ownership; the status command is a core service, not a module-owned
  DDL or scheduling mechanism.
- [`decisions.md#P5-D6`](./decisions.md) — "rolling, non-persisted
  window of recent worker completions" + "cold-start is acceptable".
  The status command implements both rules: throughput is computed
  in-memory; cold-start yields `etaSeconds = null`.
- [`interfaces.md`](./interfaces.md) — claim query contract
  (`SELECT … FOR UPDATE SKIP LOCKED`); the status command does NOT
  use this query (it uses bare aggregate `SELECT`s).
- [`persistence.md`](./persistence.md) — `embedding_queue` table
  spec; status command reads `status`, `completed_at` columns.

### Out of scope for this row

- The `vector embeddings process` worker command (P5A-05).
- The `--wait-for-embedding` flag on `add`/`update` (P5A-06).
- JSONL import embedding reconciliation (P5A-08).
- Provider/model-change requeue command (P5A-09).
- Audit-matrix update (P5A-10).
- A `--json`-output schema version bump or migration; the result
  shape is additive (Phase 5B consumers can ignore new fields).
- Phase 5B retrieval work (P5B-*).

## `vector embeddings requeue` (P5A-09)

This section fixes the runtime contract of the `vector embeddings
requeue` command introduced by `P5A-09`. It is the operator-facing
trigger for the acknowledged-major-operation re-embed-everything
path documented in [`decisions.md#P5-D6`](./decisions.md). The
requeue uses the canonical
`INSERT INTO embedding_queue (record_id, namespace, logical_id)
VALUES ($1, $2, $3) ON CONFLICT (record_id) DO NOTHING` shape via
the P5-D1 gate at
`src/core/embeddings/EmbeddingQueueWriter.ts` (P5A-08); the gate
predicate is reused byte-for-byte and never reimplemented.

The requeue holds no `FOR UPDATE` / `LISTEN/NOTIFY`. Concurrent-
worker safety (P5-D5) is preserved by the worker's claim query,
which is unaffected by the bulk-insert pattern. Monitoring reuses
P5A-07's `vector embeddings status` / `doctor` verbatim — no new
observability mechanism is introduced.

### Grammar

```text
vector embeddings requeue [--namespace <name>]... [--json] [--dry-run] [--verbose]

Options:
  --namespace <name>   Repeatable. Narrows the requeue to one or
                       more specific namespaces; default is global
                       (re-queue every eligible current record
                       across every namespace). Empty-string values
                       are dropped. The list is de-duplicated.
```

The global options `--json`, `--dry-run`, `--namespace` (single
string), and `--verbose` from `applyGlobalOptions` (see
`src/core/cli/commandAdapter.ts`) still apply. The global
`--namespace` selects the operator's "current namespace" context but
the subcommand-local `--namespace` (repeatable array) is what
narrows the requeue scope. The two are deliberately distinct; the
command's `parse()` must NOT collapse them (matches the P5A-05
grammar note).

Examples:

```bash
vector embeddings requeue
vector embeddings requeue --namespace myns --namespace otherns
vector embeddings requeue --json
vector embeddings requeue --dry-run
```

### Output shape

`EmbeddingsRequeueResult`:

```ts
{
  namespaces: string[];          // de-duplicated namespaces the requeue ran against
  eligible: number;              // SELECT row count for the eligible set
  requeued: number;              // same value as `eligible` (see "Idempotency" below)
  dryRun: boolean;               // true when --dry-run is set; no writes performed
}
```

`eligible` is the `SELECT COUNT(*)` against `record_versions WHERE
is_current = true AND status = 'active' AND record_kind IN
('user','imported') [AND namespace = ANY($1::text[])]`. Under the
canonical `INSERT … ON CONFLICT (record_id) DO NOTHING`, every
eligible row is either freshly inserted (`pending`) or already
enqueued (preserved); the contract is "every eligible row is in the
eligible set", not "every eligible row is freshly inserted". The
audit fixture asserts `eligible === requeued` under the normal path
and `count(DISTINCT embedding_queue.record_id WHERE namespace =
$1) <= eligible` (no duplicates ever exceed the eligible count).

### `--dry-run` semantics

`--dry-run` runs the SELECT count via a non-tx `storage.query` (NOT
inside `withTransaction`) so no write locks are acquired. Returns:

```ts
{
  namespaces: string[];
  eligible: <count>;     // SELECT count
  requeued: 0;            // never writes
  dryRun: true;
}
```

A dry-run that returns `0` is unhelpful for the operator planning a
major operation; reporting the candidate count is consistent with
P5A-05's `vector embeddings process` dry-run shape (no write, but
reports the candidate set).

### Transaction semantics

One `storage.withTransaction` wraps the bulk SELECT and the per-row
`enqueueEligibleEmbeddingQueueRow` calls. The transaction commits or
rolls back as a unit. No `FOR UPDATE` on the SELECT (it is a bulk
read against `record_versions`; the `embedding_queue` inserts use the
canonical `ON CONFLICT (record_id) DO NOTHING` shape). Concurrent-
worker safety (P5-D5) is preserved by the worker's `FOR UPDATE SKIP
LOCKED` claim path; the requeue does not acquire any claim locks.

### Idempotency

The canonical `INSERT … ON CONFLICT (record_id) DO NOTHING` makes the
requeue safe to repeat. Four pre-requeue row states are observed:

| Pre-requeue `embedding_queue.status` | Post-requeue behavior |
| --- | --- |
| `pending` | No-op (preserves the existing row; the worker still owns the lease). |
| `in_progress` | No-op (preserves the worker's lease). |
| `completed` | No-op (preserves the existing `completed` row; the new embedding will NOT overwrite the previous vector under P5A-09 — `P5B-10` owns the explicit `completed → pending` reset path). |
| `failed` | No-op (preserves the existing `failed` row; `P5B-10` owns the explicit requeue-from-`failed` action). |
| absent | Insert with `status='pending'`; the worker claims it on its next drain. |

### Reconciliation pointers

- [`decisions.md#P5-D6`](./decisions.md) — provider/model change is
  an acknowledged major operation; the requeue is the operator-
  facing trigger.
- [`decisions.md#P5-D3`](./decisions.md) — generic core queue
  ownership; the requeue is a core service, not a module-owned DDL
  or scheduling mechanism.
- [`decisions.md#P5-D5`](./decisions.md) — concurrent-worker safety
  is preserved; the requeue tx holds no claim lock.
- [`interfaces.md`](./interfaces.md) — `embedding_queue` claim
  query contract; the requeue does not use the claim query (it uses
  the canonical INSERT).
- [`persistence.md`](./persistence.md) — `embedding_queue` table
  spec; canonical INSERT shape.
- [`data-flows.md`](./data-flows.md) §3 — the requeue data flow.
- [`src/core/embeddings/EmbeddingRequeue.ts`](../../../../src/core/embeddings/EmbeddingRequeue.ts) — the core helper.

### Out of scope for this row

- Dual-vector retention during the re-embed window (`P5B-10`).
- Re-queueing terminal `'failed'` rows as a separate operator
  action (`P5B-10`).
- Audit-matrix update (`P5A-10`).
- Phase 5A phase gate (`P5A-11`).
- Phase 5B retrieval work (`P5B-*`).
- A new `--window` / throughput / ETA surface on the requeue
  command (monitoring reuses P5A-07's `vector embeddings status`).
- Module-owned DDL; hash-based multi-queue / multi-worker routing
  (deferred per `.docs/long-term-planning/phase5_embedding_queue_scaling_notes.md`).
