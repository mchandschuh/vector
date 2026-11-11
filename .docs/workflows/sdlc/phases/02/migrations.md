# Phase 2 Physical Data-Definition Appendix

## Generic assertion tables

### `relationship_assertions`
Required columns include assertion ID; authoring namespace; predicate/category;
exact source/target namespace, logical, and record IDs; definition logical and
record IDs; owner module ID/version; optional exact snapshot reference; reason;
bounded confidence; actor/provenance and metadata JSON; creation time; and a
monotonic ingestion sequence.

Checks require non-empty identifiers, an allowed asserted category, exact record
IDs, complete all-or-none snapshot references, JSON objects, and no
cross-namespace endpoints in Phase 2. Foreign keys cover logical records,
versions, and definitions where namespace-safe polymorphic constraints permit;
generic service validation closes unavoidable gaps.

### `assertion_evidence_refs`
Columns are assertion ID (FK cascade), non-negative ordinal, exact evidence
namespace/logical/record IDs, and role. Primary key is `(assertion_id, ordinal)`;
the same exact ref/role is unique per assertion. Evidence records do not cascade
delete through this table.

### `mutation_idempotency_keys`
Generic source authority and key map to canonical plan fingerprint,
receipt/correlation ID, and creation time. Primary key is
`(namespace, source_authority, idempotency_key)`. Exact-fingerprint retry returns
the prior outcome; mismatch fails. No SDLC meaning is stored here.

## Required indexes
Btree indexes cover source/target logical and exact refs, predicate/category,
snapshot exact ref, definition record, owner module, ingestion order, reverse
evidence exact ref, and idempotency time. Canonical payloads too large for a
PostgreSQL btree use a fixed-size digest identity while retaining full canonical
provenance separately.

## Ordering and replay
Add numbered migrations after the Phase 1 latest migration; never edit applied
SQL. Every migration is replay-safe, catalog-verifiable, and listed in storage
and JSONL migration inventories. Constraints over legacy/generic data use staged
validation or explicit quarantine—never fabricated backfill.

## Domain records and rollback
No SDLC-specific run, Git, review, or clarification core table is added; these
remain normal module-schema records. PostgreSQL tests inject failures after each
plan operation and validator stage and prove no record, direct edge, assertion,
evidence ref, or idempotency receipt survives. Concurrent identical ingestion
yields one durable plan; conflicting fingerprints yield one stable conflict.

## Upgrade and downgrade discipline

Migrations create only generic storage infrastructure; they do not install, promote,
or delete SDLC definitions. The module upgrade transaction activates compatible
schema/policy artifacts only after the migration health check succeeds, and a failed
activation leaves the prior Phase 1 catalog selection intact. Rollback of an applied
storage migration is a separately reviewed operational plan: it must preserve
append-only assertions and report blockers rather than dropping referenced data. A
fresh database, an upgraded Phase 1 database, and a replayed migration inventory must
produce the same generic assertion/index/constraint posture before Phase 2 capability
can be advertised.