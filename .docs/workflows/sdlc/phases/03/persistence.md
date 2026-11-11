# Phase 03 Persistence and Projection Contract

## Persistence principle

Canonical temporal history is append-managed, generic core data. Current views are
derived, replaceable projections. Core persists enough immutable provenance to answer
both “what applied then?” and “what did Vector know then?” without recovering meaning
from an incidental current pointer or row update timestamp.

## Canonical stores

| Store | Core-owned responsibility | Key preservation rule |
| --- | --- | --- |
| `record_version_temporal_revisions` | Append-managed valid/transaction interpretation for an exact record version | Existing record ID/version/content/schema provenance remains immutable; correction adds a revision rather than changing payload/time history |
| `temporal_relationship_segments` | Canonical direct/asserted relationship identity, exact endpoints, captured definition record/policy digest, representation/assertion identity, and segment lineage | `canonical_relationship_id` preserves direct relationship or assertion identity; endpoint record IDs and captured policy bytes never update |
| `temporal_relationship_revisions` | Append-managed state/support/valid-time/transaction-time history for a segment | A correction references, but does not replace, the corrected **revision** |
| `relationship_lifecycle_events` | Auditable transition action, actor, reason, plan/receipt correlation, projection work, and monotonically ordered namespace source sequence | Events are append-only; an event cannot be made current truth by itself |
| `projection_work` | Generic durable rebuild/recompute work and idempotent completion state | Work item names source segment/policy/watermark; it cannot author arbitrary edges |
| `projection_watermarks` | Per namespace/projection canonical source cut and build status | Current readers return the selected watermark or explicit lag |

Phase 02 evidence refs, snapshot refs, actor details, definition provenance, and
assertion IDs stay normalized in their existing generic tables and are joined into an
asserted temporal segment. No payload copy may erase exact evidence/snapshot scope.

The segment stores an exact definition-record reference plus canonicalized policy JSON
and digest (or an equivalent immutable normalized child table). It must be possible to
verify the digest and reconstruct the carry decision from exported canonical data even
after the active definition changes. An unavailable current module/definition is a
diagnostic for new writes, not permission to resolve historical policy through a newer
default.

## Direct relationships and assertions

The prior tables remain important compatibility surfaces during migration:

1. `relationships` stores Phase 1 authored direct-link identity/provenance and remains
   readable while direct compatibility projection is active.
2. `relationship_assertions` retains its Phase 2 immutable evidence record identity and
   normalized evidence references.
3. `temporal_relationship_segments` becomes the only lifecycle/history authority.
4. The core current projection exposes compatible direct/assertion **read views** from
   canonical segments; it does not append derived rows to the immutable
   `relationship_assertions` source table, and projection writes cannot create a new
   canonical segment.

This avoids reifying every direct relationship as evidence and avoids giving direct
edges a separate time/carry engine. The representation discriminator tells generic
query/rendering code how to expose a segment without domain knowledge.

## Record time storage

`record_version_temporal_revisions` is keyed by exact `record_id` plus a revision ordinal
and contains fields conceptually equivalent to:

```text
valid_time_kind: known | unknown
valid_from, valid_to
valid_time_reason, valid_time_provenance
tx_from, tx_to
```

Fresh writes receive `tx_from` from the core clock. A caller may request a valid start
only through a validated generic lifecycle input; a caller never writes transaction
time. A normal successor version bounds its predecessor's valid interval only when the
adopted record policy declares that interpretation. A correction closes the prior
temporal revision's transaction interval and appends another revision rather than
rewriting historical payloads or treating `created_at` as engineering time.

DDL must encode the append-only shape wherever PostgreSQL can enforce it: non-empty
known `[valid_from, valid_to)` intervals, non-empty `[tx_from, tx_to)` intervals,
exactly one effective transaction-time revision per segment/record interpretation, and
foreign-key/uniqueness protection for lineage and revision ordinal. The implementation
must document any invariant that cannot be represented by a portable constraint and
prove it under concurrent writers; application-only checks are not an excuse to allow
two current revisions.

## Query and index contract

All temporal reads require namespace scope and bounded pagination. Core supports
current, valid-at, valid-plus-recorded-at, and canonical consistency paths. Queries
must include exact scope and output a `TemporalQueryReceipt` with resolved times and
watermark.

Required indexes are validated against actual query plans before finalizing DDL:

| Query | Candidate generic index / constraint |
| --- | --- |
| Segment incident to exact version at temporal cut | namespace + source/target record ID + valid/transaction interval fields |
| Effective revision at a temporal cut | segment/record version ID + transaction interval + revision ordinal |
| Predicate current projection | namespace + predicate + state + open interval/current marker |
| Historical logical-record resolution | namespace + logical ID + valid/transaction interval + version |
| Correction lineage | corrected/superseded/inherited segment IDs |
| Projection catch-up | projection name + namespace + source watermark/status |
| Watermark comparison | namespace + core-assigned numeric source sequence |
| Idempotent lifecycle action | canonical relationship ID + transition correlation/action fingerprint |
| Captured policy replay | definition record ID + policy digest; immutable policy snapshot uniqueness |

Do not rely on an index predicate like “now” that is unstable at plan time. The
implementation must choose PostgreSQL-supported interval/range or explicit endpoint
comparisons and retain explain-plan evidence for current and historical workloads.

## Retention and deletion

Existing Phase 2 retention dependency checks expand to temporal segments, revisions,
lifecycle events, and unfinished projection work. A retained exact record version may
not be deleted when any temporal segment or event references it. Availability changes
must be explicit, ID-bearing states; a historical query returns unavailable material
with its reason rather than silently removing a path.

Compaction is not an initial Phase 03 behavior. Any future compaction requires a
documented proof that supported recorded-time cuts, lineage, correction provenance,
and projection reproducibility survive; it cannot silently reduce history to a single
current row.

## Projection consistency model

`consistency: projection` is allowed only when the projection watermark is returned.
If the requested/known source watermark is ahead of that projection, response data
contains a structured lag condition; it must not present stale projection data as the
latest canonical graph. `consistency: canonical` filters canonical history directly and
is the forensic fallback for an unavailable, rebuilding, or stale projection. Watermark
ordering uses a core-assigned per-namespace source sequence, not lexical ordering of an
event ID or timestamp supplied by a client.

For initial Phase 03 local lifecycle writes, core updates the affected projection
synchronously in the same transaction. Imports/rebuilds may use durable catch-up work
only if the response and audit expose the pending source sequence. This is the adopted
initial operational policy in [P3-D5](./decisions.md).

Projection rows also retain the canonical source sequence and a deterministic
projection-definition/version identifier. Verification compares normalized canonical
membership and revision identity at the same valid/recorded cut; count equality alone
is insufficient because a projection can have the correct number of wrong segments.