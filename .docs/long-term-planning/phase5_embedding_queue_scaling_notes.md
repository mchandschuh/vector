# Phase 5 embedding queue: future scaling and privacy notes

**Date:** 2026-09-11
**Context:** Captured while scoping
[Phase 05 — Retrieval Optimization](../workflows/sdlc/phases/05/README.md) and its
embedding-infrastructure decisions
([`phases/05/decisions.md`](../workflows/sdlc/phases/05/decisions.md), P5-D3/P5-D5).
Both items below were explicitly deferred out of Phase 05's scope during
requirements discussion, but are recorded here so they aren't lost.

## 1. Hash-based multi-queue/multi-worker routing

Phase 05 ships a **single, simple embedding queue** with a row-level claim/lock
(`SELECT ... FOR UPDATE SKIP LOCKED` or equivalent) that is safe under concurrent
`vector embeddings process` invocations, but does not implement multiple named
queues or deterministic routing between them.

The anticipated future need: when an embedding-provider or model change requires
re-embedding the entire corpus (Phase 05's P5A-09/P5-D6 "acknowledged major
operation"), a single queue may become a throughput bottleneck at scale, and an
operator will want multiple workers pulling from *different* queues in parallel
without needing coordinated claim contention across the whole backlog.

**Proposed future direction (not designed in detail, not scheduled):** route each
record deterministically to one of N queues using a stable hash of the record's
identifier (e.g. `hash(namespace, logicalId) % N`), rather than randomly assigning
queue membership at enqueue time. This guarantees:

- the same record always lands in the same queue on any given day (useful for
  reasoning about worker assignment, debugging, and per-queue backpressure);
- horizontal scaling by adding more queues/workers without changing the claim
  mechanism within any one queue (each queue is still internally simple/lockable);
- no need for a central coordinator deciding which worker gets which record — the
  hash function *is* the router, so it's a hash-based routing scheme.

The exact hash function, `N` (queue count), and whether `N` can change without a full
rehash/redistribution of the existing backlog are all open questions for whoever
picks this up. This is explicitly **not** part of Phase 05; revisit only once a real
model/provider change at meaningful data volume demonstrates the single-queue model
is actually a bottleneck, per the project's general "implement when justified, not
speculatively" bias.

## 2. A private, never-embedded, locally-plaintext-searchable-only record class

Today, Vector's record structure has no concept of a field or record that is
excluded from being sent to a remote embedding provider while still being useful for
retrieval. Phase 05's mandatory-embedding policy (P5-D1) explicitly assumes every
`user`/`imported`-kind record's content/payload/title/summary/tags may be sent to
whatever embedding provider is configured — `metadata` is excluded only because it
may carry operational/secret-bearing fields, not because the system has a general
privacy boundary.

**Observation:** if a future use case requires storing genuinely private data (never
transmitted to any external provider, embedding or otherwise), the current design
has no way to express that at the record level — a record is either embedded (sent
externally) or currently just silently un-embedded (pending forever), neither of
which is a real privacy guarantee.

**Proposed future direction (not designed in detail, not scheduled):** introduce a
record class (or a field/flag on the existing record shape) whose content is
guaranteed **never** sent to any embedding provider, and which is retrievable only
through local, in-database plaintext/keyword search (PostgreSQL full-text search,
which already runs entirely inside the database with no external call) — never
through vector/semantic search. This would need:

- an explicit, enforced boundary preventing such a record's content from ever
  reaching `embedCommittedRecord`/the embedding queue, not just an operator
  convention;
- a documented limitation that such a record is not semantically searchable, ranked
  only by keyword match, and excluded from hybrid RRF fusion's vector component;
- a decision on whether this class also needs its own encryption-at-rest story, or
  whether "never sent to an external embedding provider" is a sufficient privacy
  bar on its own.

This is explicitly **not** part of Phase 05, which assumes every eligible record can
be embedded. Revisit only if a concrete use case requires storing genuinely private
data that must never leave the local PostgreSQL instance.

## References

- [`phases/05/README.md`](../workflows/sdlc/phases/05/README.md) — Phase 05
  overview; "Explicitly deferred" section links both items here.
- [`phases/05/decisions.md`](../workflows/sdlc/phases/05/decisions.md) — P5-D3
  (generic core queue ownership) and P5-D5 (concurrent-worker safety even in the
  simple single-queue model) are the decisions this note's §1 is a future extension
  of; P5-D2 (whole-record embedding text, metadata still excluded) is the decision
  this note's §2 is a future alternative to.
- [`phases/05/todo.md`](../workflows/sdlc/phases/05/todo.md) row P5A-02 — the
  migration row that establishes the single-queue table this note's §1 would later
  extend.
