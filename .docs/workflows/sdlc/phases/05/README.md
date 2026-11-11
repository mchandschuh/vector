# Phase 05 — Retrieval Optimization

**Status:** Phase 5A embedding infrastructure proven; P5B-01 version-embedding identity,
P5B-02 derived retrieval documents, P5B-03 impact/traceability derived structures, and
P5B-04 context-bundle compression proven (community summaries deferred), P5B-05
semantic-seeded bounded expansion proven, and P5B-06 reranking scope resolved (RRF
retained; path scoring deferred); P5B-07 budgeted progressive disclosure proven; remaining
P5B-08 semantic-only inclusion explanations proven; remaining Phase 5B retrieval-optimization
items planned.
**Parent:** [SDLC implementation plan](../../plan.md) §11 · [research roadmap](../../sdlc_deep_research.md#185-phase-5-retrieval-optimization)
**Predecessors:** [Phase 01 — Minimal Useful Topology](../01/README.md),
[Phase 02 — Traceability and Evidence](../02/README.md),
[Phase 03 — Temporal Correctness](../03/README.md),
[Phase 04 — Cross-Repository Operation](../04/README.md)
**Owner:** [Phase 05 implementation todo](./todo.md)

## Purpose

Phase 05 delivers the smallest sufficient, explainable context for each agent task.
It makes embedding generation a mandatory, reliable, background-driven property of
every applicable record (closing the current gap where embeddings are optional,
synchronous, content-only, and silently skippable), then builds the full retrieval-
optimization layer described by the research roadmap on top of that reliable
foundation: relationship-aware derived retrieval documents, intent-specific bounded
graph expansion combined with semantic seeding, context bundles and token budgets,
why-included explanations, a semantic-link proposal workflow, embedding/model
migration, and a retrieval evaluation runner.

Phase 05 is split into two ordered checkpoints because everything in the second
depends on the first being reliable:

- **Phase 5A — Embedding infrastructure.** Every eligible record has a durable,
  background-produced, whole-record embedding; a durable queue/worker replaces
  today's synchronous inline embedding; observability (`vector embeddings status`,
  `doctor`) makes the backlog and its health visible.
- **Phase 5B — Retrieval optimization.** The full research-roadmap §18.5 feature set,
  built on Phase 5A's reliable embedding substrate.

## Current-source reconciliation

Phase 05 is additive to and corrective of existing seams, not a from-scratch build.
Before any implementation item proceeds, reconcile its design against the actual
current contracts:

- **Vector, keyword, and hybrid search already exist and are real**, not proposed:
  `src/core/search/PostgresSearchProvider.ts` implements `vectorSearch` (pgvector
  `<=>` cosine distance), `keywordSearch` (PostgreSQL full-text search), and
  `hybridSearch` (real Reciprocal Rank Fusion, `1/(rank+60)` per side, weighted
  combination). The `vector search <query>` CLI command (`src/commands/search.command.ts`)
  exposes all three modes; `--hybrid` and `--keyword` flags already route correctly.
  `scripts/test/semantic_search_test.js` (`npm run test:semantic-search --strict`) is a
  real, PostgreSQL-backed operator audit proving ranking order, filter enforcement,
  and embedding-failure exclusion. **Phase 05 does not introduce semantic/hybrid
  search; it makes the embeddings that search depends on reliable and mandatory, and
  extends the ranking/context layer above it.**
- **Phase 5A replaces the former optional, synchronous, content-only behavior.**
  `EmbeddingQueueWriter` applies the generic `user`/`imported` eligibility gate to
  every normal, compound, and JSONL write route. `EmbeddingWorker` claims durable
  queue rows, produces whole-record embeddings, and persists either a completed exact
  version or a bounded terminal failure; `vector embeddings process`, `vector
  embeddings status`, `doctor`, `--wait-for-embedding`, and `vector embeddings
  requeue` provide the documented worker, observability, wait, and provider-change
  surfaces. The former inline path remains only as a transition seam; the durable queue
  is the mandatory completion contract proven by the Phase 5A gate.
- **Bounded, current-state graph context assembly already exists.**
  `src/core/context/CurrentContextService.ts` wraps the existing
  `traverseGraph` (`src/core/traversal/GraphTraversalService.ts`, deterministic,
  bounded by `maxDepth`/`maxNodes`/`maxPaths`, never invents an edge) and already
  produces an `includedBecause` explanation per included record. **Phase 5B extends
  this facade to accept a semantic-search seed set, not replace it.**
- **Federated, authorization-aware traversal already exists** (Phase 04's
  `FederatedTraversalService`/`CrossNamespacePolicy.canTraverse`). Phase 5B's
  retrieval-safety requirement (§14.10 of the research report: authorization applied
  before semantic expansion, no leakage through embedding-derived similarity) must
  reuse this seam, not introduce a second authorization mechanism.
- **The `record_versions` table already has embedding-related columns**
  (`embedding_text`, `embedding_text_hash`, `embedding_provider`, `embedding_model`,
  `embedding_dimensions`, `embedding_state`, `embedded_at`, `embedding vector(1536)`
  — `001_init.sql`). Phase 5A formalizes and enforces their contract; it does not
  introduce a parallel embedding-identity scheme.
- **Test data only.** The current database contents are test/development data. Phase
  05 is not required to design a production-safe, zero-downtime backfill migration
  for existing records; a clean drop/reinit is an acceptable transition path for this
  phase. A future production deployment revisits this constraint separately.


## Non-negotiable ownership boundary

| Core platform owns | SDLC/other module owns |
| --- | --- |
| The embedding-queue table and its generic migration; the mandatory-embedding write-path enforcement (gated on `record_kind`, not on any module vocabulary); the `vector embeddings process`/`vector embeddings status` commands; the whole-record embedding-text builder; `doctor`'s embedding-queue health check; the generic derived-retrieval-document storage/invalidation contract; the generic bounded-graph-expansion + semantic-seed facade extension; the generic retrieval-safety/authorization seam reused from Phase 04 | Any module-specific embedding-text field selection beyond the generic content/payload/title/summary/tags default (if a module needs a different composition); SDLC-specific derived-document templates (e.g. "Requirement X is implemented by Y, validated by Z"); SDLC-specific evaluation gold datasets and benchmark fixtures |

No production code under `src/core/` may switch on `sdlc`, a specific namespace ID,
or a module-specific logical type when enforcing the mandatory-embedding policy — the
`record_kind` gate (`user`/`imported` required, `system`/`schema` exempt) is a generic
core distinction already used elsewhere in the codebase, not a module-specific branch.

## Artifact map

**Phase 5A artifacts are present and authoritative:** `decisions.md`,
`interfaces.md`, `persistence.md`, `migrations.md`, `data-flows.md`, `commands.md`,
`validation.md`, and `audit-matrix.md` define the proven embedding-infrastructure
contract.
`domain-model.md` contains P5B-01 through P5B-03 contracts. P5B-03's derived-structure
cache is process-local and navigation-only; it neither replaces the Phase 04 live impact
query nor becomes Phase 02 evidence. Later P5B sections, `examples.md`, and `test-plan.md`
remain planning targets, not evidence of implementation. Check the owning row in
[todo.md](./todo.md) before treating any Phase 5B link as implemented.

| Document | Purpose |
| --- | --- |
| [decisions.md](./decisions.md) | Adopted `P5-D#` Phase 5A decisions and retained open questions |
| [todo.md](./todo.md) | Authoritative ordered implementation checklist and the two phase gates |
| [steps/](./steps/README.md) | Standalone agent prompts, one per `todo.md` row |
| interfaces.md | Proven Phase 5A queue/worker contracts; Phase 5B derived-document and semantic-seed extensions remain planned |
| persistence.md | Proven Phase 5A embedding queue; Phase 5B derived-document/context-bundle storage remains planned |
| migrations.md | Proven `034_embedding_queue` migration appendix |
| [domain-model.md](./domain-model.md) | Proven P5B-01 identity, P5B-02 derived documents, and P5B-03 generic cache/SDLC projection shapes; later context-bundle shapes planned |
| data-flows.md | Proven Phase 5A enqueue → claim → outcome/requeue and P5B-02 derived-document invalidation; later Phase 5B flows planned |
| commands.md | Proven Phase 5A process/status/wait/requeue commands; Phase 5B proposal commands planned |
| examples.md | Future canonical Phase 5B request/response envelopes |
| validation.md | Proven Phase 5A mandatory-embedding and observability rules; Phase 5B safety rules planned |
| audit-matrix.md | Proven Phase 5A audit rules and operator ownership |
| test-plan.md | Future consolidated Phase 5B test plan |

`todo.md` is the completion ledger. The [steps/](./steps/README.md) package turns
each todo row into a standalone agent prompt and must not be treated as an
independent source of scope — it only executes what the design documents already
specify.


## In scope

### Phase 5A — Embedding infrastructure

1. A durable, generic core embedding-queue table (new migration, numbered after the
   current tail) with row-level claim/lock (e.g. `SELECT ... FOR UPDATE SKIP LOCKED`),
   a bounded-retry-with-exponential-backoff policy, and a terminal `failed` state.
2. A whole-record embedding-text builder: content, payload, title, summary, and tags
   (metadata remains excluded as the existing security boundary).
3. Mandatory embedding for `record_kind ∈ {user, imported}`; `system`/`schema` records
   remain exempt. A write with no embedding provider configured is still accepted and
   queued indefinitely; `doctor` reports this as a hard error, not a warning.
4. `vector embeddings process` (global default across namespaces; `--namespace` to
   narrow) and `vector embeddings status` (queue depth/throughput/ETA from a rolling,
   non-persisted window) commands.
5. `add`/`update` gain `--wait-for-embedding`; the default remains non-blocking.
6. JSONL import reconciliation: a declared provider/model is trusted; a mismatch or
   absence enqueues the record without blocking the import.
7. A documented, acknowledged-as-major model/provider-change procedure that
   re-queues every eligible record for recalculation.

### Phase 5B — Retrieval optimization

8. Relationship-aware derived retrieval documents with `sourceAssertionIds`,
   `sourceVersionIds`, `sourceWatermark`, valid/transaction scope, embedding
   model/version, and algorithm version, invalidated/rebuilt when any source
   assertion changes.
9. Impact indexes, traceability matrices, context bundles, and community summaries as
   derived structures.
10. Intent-specific bounded graph expansion combined with semantic seeding, extending
    the existing `CurrentContextService`/`traverseGraph` facade.
11. Hybrid reranking and path scoring beyond the existing RRF fusion (scope confirmed
    per-row; see `todo.md` P5B-06).
12. Context token budgets and progressive disclosure.
13. Why-included explanations, extending the existing `includedBecause` mechanism to
    semantic-only candidates.
14. A semantic-link proposal workflow: proposed, not asserted, links pending explicit
    review before becoming governed relationships.
15. Embedding/model migration: old and new indexes retained during evaluation.
16. A retrieval evaluation runner: precision/recall/nDCG, multi-hop all-support
    recall, context-token efficiency, stale-embedding/derived-summary invalidation,
    authorization-leakage red-team, and agent-task-completion ablation studies.
17. Retrieval safety/authorization: authorization applied before semantic expansion
    or derived-summary creation; embedding indexes and cached context bundles
    partitioned/filtered by authorization scope; index tombstones on deletion/access
    revocation.


## Explicitly deferred

- Native hypergraph storage.
- Automatic causal assertion without review.
- Unrestricted ontology inference.
- Globally embedding every raw execution/log record.
- Learned retrieval policies before sufficient gold feedback exists.
- Hash-based multi-queue/multi-worker routing (see
  `.docs/long-term-planning/phase5_embedding_queue_scaling_notes.md`, to be written by
  P5A-02) — the queue is single-family for this phase; multi-queue routing is deferred
  until a model/provider change actually requires horizontal worker scaling.
- A private, never-embedded, locally-plaintext-searchable-only record class (see the
  same long-term-planning note) — this phase's mandatory-embedding policy assumes
  every eligible record may be sent to the configured embedding provider.
- Any weakening of Phase 02 exact-evidence scope, Phase 03 temporal/carry-policy
  guarantees, or Phase 04 cross-namespace authorization.

## Phase gates

Phase 05 has two ordered gates. Phase 5B's gate cannot be attempted until Phase 5A's
gate has fresh named evidence; Phase 5B implementation must not begin against an
unproven Phase 5A row.

### Phase 5A gate

Complete only when a fixture proves all of the following:

1. every `record_kind ∈ {user, imported}` write (via `add`, `update`, or JSONL import)
   results in either a completed whole-record embedding or a durably queued pending
   row — no write silently produces a permanently unembedded record kind that
   requires one;
2. `system`/`schema` records are exempt and are never enqueued;
3. a failed embedding attempt retries with bounded exponential backoff and reaches a
   terminal `failed` state visible to `vector embeddings status`, not a silent
   permanent `pending`;
4. two concurrent `vector embeddings process` invocations never double-process or
   corrupt the same queue row;
5. `--wait-for-embedding` blocks until completion/failure and returns the resulting
   state; the default path returns immediately regardless of embedding outcome;
6. `doctor` reports a hard error (not a warning) when no embedding provider is
   configured while eligible records are pending; and
7. every fixture's setup/teardown is proven, including namespace-absence checks after
   cleanup.

### Phase 5B gate

Complete only when a fixture proves all of the following, on top of a fresh Phase 5A
gate:

1. a relationship-aware derived retrieval document is generated with exact source
   provenance and is invalidated/rebuilt when any source assertion changes;
2. intent-specific bounded graph expansion combined with a semantic seed set returns
   deterministic, explainable results with an `includedBecause` reason per item,
   including for semantic-only candidates;
3. an authorization-denied or unavailable neighbor is never disclosed through
   semantic-similarity-derived expansion, matching Phase 04's existing
   disclosure-safety envelope;
4. a context bundle respects a stated token budget with progressive disclosure rather
   than truncation-by-accident;
5. the retrieval evaluation runner produces reproducible precision/recall/nDCG results
   against a fixed gold fixture, with exact search configuration preserved in the
   result record;
6. a semantic-link proposal never becomes a governed relationship without an explicit
   review/approval step; and
7. every fixture's setup/teardown is proven, including namespace-absence checks after
   cleanup.
