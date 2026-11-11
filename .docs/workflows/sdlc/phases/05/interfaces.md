# Phase 05 — Embedding queue interface contract (P5A-02)

**Owning row:** `todo.md` → `P5A-02`.
**Phase:** 5A (embedding infrastructure).
**Authoritative table:** `embedding_queue` created by
`src/core/storage/postgres/sql/034_embedding_queue.sql`.

## Purpose & ownership boundary

This file fixes the runtime contract of the generic core embedding queue
introduced by `P5A-02`. The queue is a single, simple, **generic core**
table; **no module-owned DDL** is permitted (per
`.cline/skills/process/SKILL.md` §9 and
`.cline/skills/domain-module-development/SKILL.md` "Non-negotiable boundary").
The queue is single-family in this phase; hash-based multi-queue/multi-worker
routing is explicitly deferred per
[`.docs/long-term-planning/phase5_embedding_queue_scaling_notes.md`](../../../../long-term-planning/phase5_embedding_queue_scaling_notes.md)
§1.

`P5-D2`'s open question about a module-needing-extension-point for embedding
text is **out of scope** for this row; the queue is text-agnostic and stores
no embedded text itself.

## Row identity

- **Primary key:** `record_id`. Each queue row represents the embedding
  lifecycle of *one version* of a record. Different versions of the same
  logical record produce different rows (re-emit a new version → new row).
- **FK:** `record_id REFERENCES record_versions(record_id) ON DELETE CASCADE`.
  A deleted underlying record leaves no orphan queue row.
- **Denormalized identifiers:** `namespace`, `logical_id`. Carried alongside
  `record_id` so namespace-scoped lookups (requeue, status view) do not
  require joining `record_versions`.

## Lifecycle states

- **`status IN ('pending', 'in_progress', 'completed', 'failed')`** — fixed
  enum, enforced by the `chk_embedding_queue_status` CHECK constraint.
- **Default `'pending'`** on enqueue.
- **`'completed'`** is terminal success. `completed_at` is set non-null.
- **`'failed'`** is **terminal failure** and requires an **explicit requeue**
  to re-enter `'pending'`. There is **no automatic retry from `'failed'`**.
  This matches `P5-D4`'s "bounded retry… terminal `failed` requiring an
  explicit requeue; no unbounded automatic retry" rule.

## Retry & backoff fields

- `attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0)` —
  monotonic per row, incremented on each failed claim attempt.
- `next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW()` — pushed forward on
  each failure by the backoff schedule.
- `last_error TEXT` — nullable; stores the most recent provider error
  verbatim for the operator.

A retry cycle is:

```
pending → in_progress → (success path: completed, attempt_count unchanged)
                     → (failure path with attempt_count + 1 < max_attempts:
                        pending with next_attempt_at = NOW() + delay_{attempt_count + 1})
                     → (failure path with attempt_count + 1 >= max_attempts:
                        failed; requires explicit requeue)
```

## Worker lease fields

- `claimed_by TEXT` — worker identity (e.g. process UUID).
- `claimed_at TIMESTAMPTZ` — when the worker acquired the row.

The CHECK `chk_embedding_queue_in_progress_lease` enforces the
biconditional invariant `(status = 'in_progress') = (claimed_by IS NOT NULL
AND claimed_at IS NOT NULL)` — a row cannot be `in_progress` without a
lease, and a lease cannot exist on a non-`in_progress` row.

The **5-minute stale-lease window** is a worker-side concern, not a table
CHECK. It is encoded only in the claim query (`WHERE claimed_at IS NULL OR
claimed_at < NOW() - INTERVAL '5 minutes'`). This keeps time-based policy
out of the schema, matching the precedent set by `projection_work` in
`026_temporal_projection.sql`.

## Audit fields

- `enqueued_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`.
- `completed_at TIMESTAMPTZ` — set when the row transitions to `completed`.

## Claim query contract (P5-D5)

The canonical claim, written out as the SQL the future worker (P5A-05) **must**
use. The `FOR UPDATE SKIP LOCKED` primitive is the concurrency-safety
mechanism called out in `decisions.md#P5-D5`; D12's item 5: "two or more
concurrent `vector embeddings process` invocations never claim, embed, or
write the outcome for the same queue row twice".

```sql
BEGIN;
SELECT record_id, namespace, logical_id, attempt_count
FROM embedding_queue
WHERE status IN ('pending')
  AND next_attempt_at <= NOW()
  AND (claimed_at IS NULL OR claimed_at < NOW() - INTERVAL '5 minutes')
ORDER BY next_attempt_at, enqueued_at
LIMIT $1
FOR UPDATE SKIP LOCKED;

-- within the same transaction, after the SELECT identifies candidates:
UPDATE embedding_queue
SET status = 'in_progress',
    claimed_by = $workerId,
    claimed_at = NOW()
WHERE record_id = ANY($claimedIds);
COMMIT;
```

Companion queries (prose only; P5A-05 authors their SQL):

- **Release / lease-expiry** (worker died mid-flight): `UPDATE
  embedding_queue SET status = 'pending', claimed_by = NULL, claimed_at =
  NULL WHERE record_id = $1 AND claimed_by = $workerId`.
- **Mark complete (success):** `UPDATE embedding_queue SET status =
  'completed', completed_at = NOW(), last_error = NULL, claimed_by =
  NULL, claimed_at = NULL WHERE record_id = $1`.
- **Mark failed with backoff (retry cycle):** `UPDATE embedding_queue SET
  status = CASE WHEN attempt_count + 1 >= $max_attempts THEN 'failed' ELSE
  'pending' END, attempt_count = attempt_count + 1, next_attempt_at =
  NOW() + (interval '$base_delay ms' * pow($multiplier, attempt_count)),
  last_error = $err, claimed_by = NULL, claimed_at = NULL WHERE record_id
  = $1`.
- **Explicit requeue from `'failed'`:** `UPDATE embedding_queue SET status
  = 'pending', attempt_count = 0, next_attempt_at = NOW(), last_error =
  NULL WHERE record_id = $1 AND status = 'failed'`.

## Backoff schedule

The exact constants (closing `decisions.md`'s
`p5-d4-exact-backoff-schedule-constants` open question; canonical reference
is [`persistence.md`](./persistence.md)):

- `base_delay_ms = 5000` (5 s).
- `multiplier    = 2.0` (delay_n = base × 2^(attempt_n − 1)).
- `max_attempts  = 5`.

Per-attempt delays: 5 s, 10 s, 20 s, 40 s, 80 s → cumulative wait before
terminal `failed` ≈ 155 s.

A worker **must not** re-enqueue or re-claim a row in terminal `'failed'`
without an explicit requeue call.

## Reconciliation pointers

- `decisions.md#P5-D3` — generic core queue ownership; no module-owned
  DDL.
- `decisions.md#P5-D4` — bounded retry; terminal `failed`; explicit
  requeue.
- `decisions.md#P5-D5` — `SELECT … FOR UPDATE SKIP LOCKED` claim
  mechanism.
- `decisions.md#P5-D8` — retrieval-safety authorization reuse (this row is
  not on the Phase 5B path; P5B-* consumes `CrossNamespacePolicy.canTraverse`
  before expansion).

## Semantic-seeded current context (P5B-05)

`CurrentContextRequest.anchor` remains required for existing callers. P5B-05 adds an
optional `semanticSeeds` array of `{ logicalId, similarity }` from a prior search result;
this facade does not call a search provider. Current context discards blank, non-finite,
unknown, primary-anchor, and duplicate seed IDs; it orders retained seeds by descending
similarity then logical ID and delegates their IDs as `TraversalRequest.additionalAnchors`.

`traverseGraph` initializes bounded BFS from the required primary anchor followed by the
deduplicated additional anchors. Existing `maxDepth`, `maxNodes`, `maxPaths`, predicate
allow-list, cycle protection, deterministic edge ordering, and truncation reporting apply
to the full multi-anchor result. A direct seed with no graph path receives
`includedBecause: 'semantic-seed'`; anchor and graph-path reasons remain unchanged.
P5B-08 owns score-specific semantic-only reason wording, P5B-06 reranking, P5B-07 token
budgets, and P5B-12 cross-namespace authorization wiring.

## Semantic-only inclusion explanation (P5B-08)

A retained semantic seed with no graph path is reported as
`includedBecause: 'semantic-only, similarity <score>'`, where `<score>` is the retained
finite similarity rounded to two fixed decimal places. Anchor and graph-path explanations
take precedence; this is explanatory only and neither changes seed ordering/ranking nor
invokes semantic search.

## Budgeted context bundles (P5B-07)

`ContextBundleService.assembleWithinBudget` is a pure generic projection over
caller-ranked candidates. Each candidate supplies one `contextClass`; core does not infer
its meaning from a logical type, namespace, module, or predicate. A `ContextTokenBudget`
supplies a positive integer `totalTokens` and uses these provisional §14.8 detail shares:

| Context class | Detail share |
| --- | ---: |
| `target-task` | 30% |
| `requirements-decisions` | 20% |
| `tests-evidence` | 20% |
| `dependencies-impact` | 15% |
| `history` | 10% |
| `uncertainty` | 5% |

The budget counts a deterministic estimate of emitted string fields: trim the string;
zero for empty input; otherwise count whitespace-separated units. This is deliberately a
portable estimate, not a provider/model tokenizer. The result reports `usedTokens`,
`remainingTokens`, and `totalTokens` so callers cannot mistake it for an exact model token
count.

Assembly first deduplicates exactly as the structural bundle does. It must retain every
deduplicated item as a complete title/reason/provenance summary, then promotes full `text`
only as a whole item. Within each class it promotes in ascending `(rank, logicalId)` order
without exceeding that class's share or the total; remaining unused detail capacity is then
reclaimed in the same global deterministic order. An item is never partially text-truncated
or silently removed. If even all complete summaries exceed `totalTokens`, assembly rejects
with the deterministic required minimum rather than returning an incomplete result.

This contract supplies only local projection. It does not change P5B-05 traversal bounds or
reasons, introduce token-aware CLI options, search/reranking, a provider tokenizer,
authorization filtering, persistence, module policy, or P5B-08 semantic-only wording.
