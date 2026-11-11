# Phase 2 Persistence and Migration Design

## Principle
Durable core storage is generic. SDLC payload fields remain JSON Schema-validated record content; core tables store assertions and generic plan/provenance mechanics without SDLC columns.

## Relationship assertions
Add a replay-safe numbered migration after Phase 1 migrations for an append-only `relationship_assertions` table with:
- stable `assertion_id`; namespace; predicate/category;
- source/target namespace, logical ID, and exact record ID;
- definition logical ID and exact definition record ID;
- owner module ID/version captured at authoring;
- reason, confidence, actor/provenance, canonical metadata;
- optional exact snapshot namespace/logical/record ID;
- created timestamp and monotonic ingestion sequence.

Evidence links use a normalized `assertion_evidence_refs` table keyed by assertion and ordered qualified exact record ref. Do not embed an unindexed mutable ID array as the only representation.

Required indexes cover source/target exact and logical lookup, predicate/category, snapshot, definition provenance, evidence reverse lookup, and deterministic ingestion ordering. Foreign keys enforce same-namespace record/version ownership where possible; qualified refs remain ready for Phase 4 without enabling cross-namespace writes in Phase 2.

## Immutable SDLC observations
Runs, results, reviews, evidence, snapshots, commit projections, and ref observations use ordinary immutable versioned records and module schemas. Domain identity uniqueness that cannot be expressed by generic logical IDs (for example repository authority + full OID, snapshot digest, external run ID + source) is validated by SDLC validators and indexed only through a generic module-owned identity projection contract if one is introduced. Core never adds tables named for Git or tests.

## Atomic plan execution
Plan execution occurs in one root transaction. It resolves local aliases, locks existing idempotency identities in stable order, creates record versions, writes governed direct edges/assertions, runs core and selected module validators over transaction-visible state, and commits one receipt. Any collision, applicability error, or injected failure rolls back all records/assertions.

## Idempotency
Ingestion requests carry a source authority and idempotency key. Exact repeat returns `unchanged`; same key with different canonical content fails `MUTATION_PLAN_CONFLICT`. Snapshot content identity uses canonical digest. Reruns use distinct source run IDs or invocation IDs and therefore append.

## Migration of reserved/generic data
Catalog promotion does not reinterpret existing unowned records whose logical type matches a reserved name. A separate explicit migration command may classify each as converted, quarantined, or left generic after schema/provenance checks. Existing Phase 1 direct links are not bulk-converted to assertions unless their provenance and exact endpoint versions prove the new semantics.

## JSONL and retention
Extend JSONL ordering with assertion and assertion-evidence entries after referenced records/definitions. Import prevalidates module availability, exact refs, definition ownership, snapshot refs, and idempotency before one transaction. Raw logs/artifacts are external by default; evidence retains locator/digest/availability/retention policy. Deletion cannot remove records referenced by assertions without a guarded dependency report.

### Guarded deletion and availability transition

A retention worker first produces a deterministic dependency report for the requested
record or external artifact identity. It may delete only material with no retained
assertion, record-version, snapshot, run/result, review, evidence, or clarification
history dependency, and it records the policy/actor/correlation that authorized the
action. When external raw material expires or disappears, the durable envelope/result
and locator digest remain; only its availability transitions to an explicit
`expired|deleted|unavailable` state. That transition is append-only provenance or
retention metadata, never a deletion of the historical observation or a mutation that
makes prior evidence appear verified.

## Health and diagnosis
Storage health checks required assertion tables/indexes. Module diagnose reports missing/incompatible Phase 2 schemas/policies and capture capability separately from generic database health. No migration installs SDLC definitions; module installation remains the activation path.
