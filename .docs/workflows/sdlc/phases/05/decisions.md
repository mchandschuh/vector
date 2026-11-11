# Phase 05 Decision Register

`P5-D1` through `P5-D8` were adopted by
[D12](../../../../decisions.md#d12--phase-5-embedding-and-retrieval-are-mandatory-queued-retry-bounded-and-authorization-safe)
on 2026-09-11, following the pattern established by [D9](../../../../decisions.md#d9--phase-2-evidence-is-exact-append-only-and-module-owned),
[D10](../../../../decisions.md#d10--phase-3-temporal-correctness-is-generic-bitemporal-and-fail-closed),
and [D11](../../../../decisions.md#d11--phase-4-cross-repository-operation-is-qualified-policy-gated-and-disclosure-safe).
The decision-adoption registry mapping each `P5-D` ID to its owner, constraints,
affected routes, and authoritative document is in
[decision-adoption.json](./decision-adoption.json). Runtime behavior remains
pending until each decision's owning Phase 05 item has implemented and proven
the relevant contract.

## Adoption rule

These decisions describe the intended core boundary, not a license to change existing
Phase 01–04 behavior. Every adopted decision must preserve namespace logical-isolation
(D8), append-only evidence (D9), immutable historical policy snapshots (D10), and
qualified/policy-gated cross-namespace operation (D11) exactly as already implemented.

## P5-D1 — Embedding is mandatory for user-facing record kinds

- **Decision:** A record with `record_kind ∈ {user, imported}` must have a durable
  embedding lifecycle outcome (`completed` or a bounded terminal `failed` after
  retries) reachable from every write path, including compound/mutation-plan writes.
  `record_kind ∈ {system, schema}` remains exempt from this requirement. A write is
  never rejected solely because no embedding provider is configured; it is queued and
  the absence of a working provider is surfaced as an operator-facing hard error
  (`doctor`), not silently tolerated.
- **Rationale:** Reliable retrieval context for agent roles depends on every relevant
  record actually being embedded. The current implementation makes embedding optional
  (skipped entirely if no provider is configured), content-gated (a payload-only
  record is never embedded), and unreachable from the compound write path — none of
  which is acceptable once retrieval quality depends on completeness.
- **Required evidence:** a fixture proving a `payload`-only record is embedded; a
  fixture proving a compound/mutation-plan write's version eventually reaches
  `completed` or terminal `failed` through the queue; a fixture proving `doctor`
  reports a hard error when no provider is configured while records are pending.

## P5-D2 — Embedding text is built from the whole record, not content alone

- **Decision:** The embedding-text builder composes content, payload, title,
  summary, and tags. `metadata` remains excluded, preserving the existing rationale
  that metadata may carry operational or secret-bearing fields that must not be sent
  to a remote embedding provider.
- **Rationale:** A record with no `content` but a meaningful `payload` (e.g. a
  structured decision or schema record) is currently invisible to semantic search
  even with a working provider. Excluding `metadata` remains necessary because this
  system's record structure has no private/redacted field concept (see the
  long-term-planning note on a future private-record class).
- **Required evidence:** a fixture proving a payload-only record's embedding text
  includes payload content; a fixture proving `metadata` fields never appear in the
  text sent to the embedding provider.

## P5-D3 — Core owns a generic, durable embedding queue; no bespoke worker per module

- **Decision:** Core owns a single generic embedding-queue table (new migration) and
  the `vector embeddings process`/`vector embeddings status` commands. A module never
  ships its own embedding worker, queue table, or scheduling mechanism; it may only
  contribute a different field-selection policy for its own embedding text through a
  documented core extension point, if one is added.
- **Rationale:** Mirrors the existing module-database-boundary rule
  (`.cline/skills/process/SKILL.md` §9): a module never owns or ships PostgreSQL DDL.
  Embedding is a domain-neutral capability every module's records benefit from
  identically; a per-module worker would fragment retry/backoff/observability
  behavior.
- **Required evidence:** a static scan proving no `.sql` file or DDL-issuing code
  path exists under `modules/`; a portability fixture proving a synthetic non-SDLC
  module's records flow through the same generic queue.

## P5-D4 — Queue retry is bounded with exponential backoff; failure is terminal, not silent

- **Decision:** A failed embedding attempt is retried automatically with exponential
  backoff up to a bounded attempt count tracked on the queue row. After the bound is
  exhausted, the row transitions to a terminal `failed` state requiring an explicit
  operator/CLI requeue action. No unbounded automatic retry exists.
- **Rationale:** Unbounded retry against a persistently failing provider
  (misconfigured API key, quota exhaustion) would silently burn cost/time forever
  with no operator signal. A bounded terminal state is the honest, cheap-to-observe
  outcome the operator must act on.
- **Required evidence:** a fixture proving a rigged-to-always-fail row reaches
  `failed` after exactly its configured bound of attempts, with backoff timing
  observable in the row's own history.

## P5-D5 — Concurrent workers never double-process a row

- **Decision:** The queue's row-claim mechanism (e.g. `SELECT ... FOR UPDATE SKIP
  LOCKED`) guarantees that two or more concurrently running `vector embeddings
  process` invocations never claim, embed, or write the outcome for the same queue
  row twice. This holds even though Phase 5A ships only a simple single-queue model
  (no hash-based multi-queue routing yet — see the long-term-planning note).
- **Rationale:** "Simple" must not mean "unsafe under the concurrency an operator can
  trivially create by running two cron-triggered workers that overlap." Correctness
  under concurrency is required regardless of whether multi-queue routing is ever
  built.
- **Required evidence:** a concurrency fixture starting two worker processes against
  a shared pending backlog, proving the row-count claimed across both processes
  equals the queue depth exactly once each, with no duplicate completion writes.


## P5-D6 — A cross-namespace/model change is an acknowledged major operation

- **Decision:** Changing the configured embedding provider or model is treated as an
  intentionally disruptive operator action: it re-queues every eligible record for
  recalculation under the new provider/model. `doctor`/`vector embeddings status`
  must report queue depth and a throughput-derived estimated-time-remaining (computed
  from a rolling, non-persisted window of recent worker completions) so the operator
  can gauge the operation's duration.
- **Rationale:** A provider/model swap invalidates every existing vector's
  comparability; there is no partial or incremental path that preserves ranking
  correctness across mixed old/new vectors within one search. The operator must
  expect and be informed of the full-recalculation cost, not be surprised by it.
- **Required evidence:** a fixture proving a simulated provider/model change enqueues
  every eligible record; a fixture proving the ETA calculation responds to a
  synthetic throughput sample without requiring persisted state.

## P5-D7 — Derived retrieval documents are accelerators, never proof

- **Decision:** A relationship-aware derived retrieval document (Phase 5B) always
  records its exact `sourceAssertionIds`, `sourceVersionIds`, `sourceWatermark`,
  valid/transaction scope, embedding model/version, and algorithm version. It is
  invalidated and rebuilt whenever any source assertion changes, and it is never
  treated as proof of the relationship it summarizes — only the underlying assertions
  are proof-eligible per Phase 02's evidence model.
- **Rationale:** Mirrors the deep-research report's explicit warning (§14.4): a
  derived document is a retrieval accelerator, not independent evidence. Confusing
  the two would let a stale or malformed summary silently outrank or replace real
  assertion-backed evidence.
- **Required evidence:** a fixture proving a derived document is rebuilt after its
  source assertion changes; a fixture proving no command/audit accepts a derived
  document as satisfying an evidence-applicability check that requires an assertion.

## P5-D8 — Retrieval-safety authorization reuses Phase 04's disclosure seam

- **Decision:** Any Phase 5B semantic expansion, derived-summary creation, or
  context-bundle assembly that could disclose existence/type/title/content across an
  authorization boundary evaluates the same `CrossNamespacePolicy.canTraverse`
  decision Phase 04 already uses, before expansion — not a second, independently
  implemented authorization mechanism.
- **Rationale:** A second authorization implementation is a second place to get
  disclosure-safety wrong. Reusing the already-proven Phase 04 seam preserves the
  existing denied/unavailable/present envelope and its no-content-leakage guarantee.
- **Required evidence:** a fixture proving a denied cross-namespace neighbor is never
  surfaced through embedding-similarity-derived expansion even when its similarity
  score is high; a fixture proving the reused seam is the same code path Phase 04's
  own tests exercise (no duplicate implementation).

## Open questions retained

- Final field-selection extension point for a module needing embedding text
  different from the generic content/payload/title/summary/tags default (P5-D2 does
  not resolve this; it only fixes the generic default).
- Whether hybrid reranking/path scoring beyond RRF (P5B-06) is adopted as in-scope
  runtime work or narrowed back to a documentation-only exploration — deferred to
  that row's own Design step per the todo ledger.
- Exact backoff schedule constants (base delay, multiplier, max attempts) for P5-D4 —
  left to P5A-02's Design step to fix against real provider rate-limit behavior.

## P5B-06 amendment — RRF remains the direct-search ranking boundary

- **Date:** 2026-09-14
- **Status:** Resolved for Phase 5B; no new runtime path scoring adopted.
- **Decision:** Retain the existing `PostgresSearchProvider.hybridSearch` weighted RRF
  ranking for direct vector/keyword search. Do not add path scoring or reranking to
  P5B-05's semantic-seeded context expansion in this phase.
- **Rationale:** P5B-05 uses caller-provided semantic similarity only to deterministically
  order additional BFS anchors. Its `CurrentContextResult` is bounded and explainable but
  intentionally has no ranked-item score contract. Adding path scoring would require a
  scored context output, predicate/distance weighting and tie-break policy, Phase 04/P5B-12
  authorization review, and P5B-11 evaluation evidence. None is defined or proven here.
- **Deferred boundary:** The retained open-question bullet above remains verbatim for
  decision-audit/history compatibility. A future adoption must introduce a separately
  specified generic scored context contract and prove ranking, disclosure safety, and
  evaluation benefit before changing retrieval behavior.
