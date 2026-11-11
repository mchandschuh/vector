# Phase 05 — Retrieval domain model

**Owning rows:** [`todo.md`](./todo.md) → `P5B-01` (version-embedding identity),
`P5B-02` (derived retrieval documents), `P5B-09` (semantic-link proposals).

## Per-version embedding identity

Each `record_versions` row owns an immutable embedding lifecycle for that exact record
version. A completed vector's durable identity is the tuple:

```text
(embedding_text_hash, embedding_provider, embedding_model, embedding_dimensions)
```

- `embedding_text_hash` is `sha256:<lowercase-hex>` over the exact UTF-8 text submitted
  to the provider after the canonical whole-record builder has normalized/omitted fields
  and applied its length bound. It is not a hash of raw content or metadata.
- `embedding_provider`, `embedding_model`, and `embedding_dimensions` are copied from
  the successful provider result that produced the persisted vector.
- `embedding_state = 'completed'` is required for the tuple to be current.
  `embedded_at` is provenance time, not part of the identity: a repeat with the same
  tuple is not stale merely because its timestamp differs.

The `EmbeddingWorker` completion path must persist the exact text/hash and
provider/model/dimensions on the specific `record_id` before completing the owned
`embedding_queue` row. C2 of P5B-01 implements that producer obligation. The queue
lease remains the concurrency authority, preserving P5A's atomic exact-version outcome.

### Staleness comparison

`src/core/embeddings/EmbeddingIdentity.ts` is the generic comparison contract. A stored
identity is stale when any of these conditions holds, in stable reported order:

1. its state is not `completed`;
2. the stored text hash is absent or differs from the hash of text now to be embedded;
3. the stored provider or model is absent or differs from the requested provider/model;
4. the stored dimensions are absent or differ from the requested dimensions.

This detects edits to content, payload, title, summary, or tags only through the
resulting canonical embedding text hash. Metadata remains excluded by P5-D2 and cannot
affect identity. No new persistence column is needed: `001_init.sql` already provides
the fields and `002_indexes.sql` already has
`idx_record_versions_embedding_text_hash` for stale-detection lookups.

### Scope and non-goals

This contract is generic core behavior; it does not interpret module vocabulary and
does not create module DDL. It supplies the identity prerequisite for later derived
retrieval documents (P5B-02) and dual-vector migration (P5B-10), but implements neither.
The legacy `RecordService.embedCommittedRecord` path is a transition seam and is not
made an identity producer in P5B-01; consumers must therefore treat any row lacking the
full tuple as stale rather than assuming its vector is comparable.

## Generic derived retrieval documents

`derived_retrieval_documents` is a disposable, generic retrieval-accelerator store.
It is not a record type, assertion, relationship, evidence envelope, or applicability
decision. Its document row records content; `source_watermark`; closed `valid_scope`
and `transaction_scope` JSON objects; the P5B-01 embedding identity fields; algorithm
version; creation time; and `active`/`invalidated` state. Its two ordered membership
tables preserve exact `sourceAssertionIds` and exact `sourceVersionIds` separately.

The source watermark is the highest represented global
`relationship_assertions.ingestion_sequence`, stored as a decimal string at the service
boundary and a positive PostgreSQL `BIGINT`. The distinct membership tables are
necessary because a document may summarize multiple assertions and each assertion may
reference multiple exact versions. Assertions are append-only, so a graph change is a
new assertion at the shared persistence boundary. That new input can alter selection for
any active graph-context document in its namespace; it atomically invalidates those
active documents. Membership remains the exact provenance of the preceding
materialization. A document can be invalidated but not rewritten; rebuild creates another
complete materialization with its own exact provenance.

`DerivedRetrievalDocumentService.materialize` orders selected assertion IDs, resolves
each assertion's exact source, target, definition, evidence, and snapshot version IDs,
derives generic `source --predicate--> target` lines, and validates the supplied
embedding text hash against those exact lines before persistence. Rebuilding is another
materialization after invalidation and receives a new document ID.

This is core-owned domain-neutral storage. SDLC templates and interpretations remain
out of scope. P5B-02 generation/invalidation wiring is implemented by its later C2;
this C1 model/persistence slice alone does not claim documents are generated.

## Derived structures: impact indexes and traceability matrices

P5B-03 adds `DerivedStructureFacade`, a process-local generic cache keyed by
`(namespace, kind, key)`. Each refresh atomically replaces that one cache entry and
records opaque content, sorted exact source IDs, algorithm version, and refresh time.
Core neither recognizes an impact index nor interprets a traceability matrix. Module code
owns those shapes and projects them from authoritative live queries/observations.

These entries are disposable navigation accelerators. They never replace a live query,
assertion, evidence applicability decision, or Phase 04 authorization check; a new
process begins with an empty cache and must refresh from its authoritative source.

## Context bundles and community-summary assessment

P5B-04's `ContextBundleService.assemble` is a pure generic assembly step over caller-ranked
candidates. It emits one item per logical ID, chooses the lowest rank deterministically,
keeps full text only for that bundle's highest-ranked item, preserves title/reason and
sorted source assertion IDs for the rest, and summarizes multiple distinct paths through
a common intermediary. P5B-07 separately adds `assembleWithinBudget`; the original
unbudgeted assembly does not drop items or impose a token bound.

`assembleWithinBudget` takes caller-declared generic context classes and a positive total
estimated-token budget. It retains every complete title/reason/provenance summary and
promotes whole source text first within P5B-07's provisional §14.8 class shares, then by
remaining global capacity in deterministic `(rank, logicalId)` order. It reports estimated
usage and rejects an infeasible summary-only bundle instead of truncating a field or
silently dropping an item. The whitespace-unit estimate is portable accounting, not an
embedding/model tokenizer; no persistence, CLI, traversal, search, authorization, or module
behavior is implied.

**Community summaries deferred.** The research source is §19.7 question 2 (the cited
§19.7.2 heading does not exist). It asks whether GraphRAG summaries help global
architecture questions or whether graphs are too structured/small. The current bounded
100-node traversal, small fixture corpus, process-local derived cache, absent global-query
runtime, and absent P5B-11 evaluation evidence do not justify a generic community index.
Reconsider only after a global-query workload and measured P5B-11 benefit; no silent drop.

## Generic semantic-link proposals

P5B-09 stores a reviewable semantic candidate as an immutable-versioned generic core
record with `logicalType: 'semantic-link-proposal'` and `recordKind: 'internal'`. It is
therefore retained provenance but is not a user retrieval candidate or embedding input.
Its closed payload contains:

```text
status: proposed | accepted | rejected
source: { namespace, logicalId, recordId, version }  # exact embedded candidate version
target: { namespace, logicalId, recordId, version }  # exact embedded candidate version
similarity: number in [0, 1]
predicate: string
category: logical | evidentiary
proposedBy, proposedAt
reviewedBy?, reviewedAt?, acceptedAssertionId?
```

`propose` is an operator action: it calculates the current active embedded pair's
cosine similarity and rejects values below the supplied threshold. It creates only the
`proposed` record. `review` is read-only. `reject` writes an immutable `rejected`
successor and cannot create any relationship. `accept` alone resolves the active
relationship definition and writes one governed append-only assertion through
`RelationshipAssertionService`; only after that succeeds does it append an `accepted`
proposal successor carrying the assertion ID. The assertion metadata retains the proposal
logical ID and similarity, so the proposal remains provenance rather than becoming a
relationship itself. This reuses Phase 02's immutable record/successor review pattern;
it does not create a second review store or turn similarity into a fact.