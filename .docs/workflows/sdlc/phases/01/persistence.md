# Phase 1 Persistence Design

> **Physical DDL:** [migrations.md](./migrations.md) is the normative appendix for
> exact PostgreSQL columns, defaults, nullable state, checks, foreign keys, indexes,
> uniqueness, migration order, and structural verification. This document retains the
> lifecycle/ownership rationale.

## Ownership model

The existing versioned-record tables remain canonical for schema records and all
domain records. Phase 1 adds query-oriented core tables/projections; each projection
links back to a versioned core record where policy history is needed.

| Durable concept | Canonical representation | Fast lookup/projection |
|---|---|---|
| module installation | `module-installation` record/version | `installed_modules` |
| relationship policy | `relationship-type-definition` record/version | `active_relationship_definitions` |
| direct relationship | existing `relationships` row | same row, extended provenance columns |
| future assertion | `relationship-assertion` record/version | none required in Phase 1 |

## Proposed tables

### `installed_modules`

One active installation per `(namespace, module_id)`. Fields include namespace,
module ID/version, source kind/location, entrypoint, integrity, installation record
ID, status, installed timestamp/by, and update timestamp. Keep disabled and
unavailable status durable for diagnosis.

Indexes: unique `(namespace, module_id)`; lookup `(status, module_id)`; composite
runtime-identity index over active rows (`module_id`, version, source kind,
canonical source location, entrypoint, integrity, API version) for deterministic
conflict grouping. The persisted fields are the canonical input to the complete
runtime identity; no path is compared before trusted-root canonicalization.

At startup, core groups active rows by `module_id` and requires one distinct identity
per group. Multiple identities are durable diagnostic state, not an instruction to
select a winner. See [module runtime identity and conflict policy](./interfaces.md#module-runtime-identity-and-conflict-policy).

### `active_relationship_definitions`

One active policy per `(namespace, predicate)` plus exactly one namespace default.
Store definition logical ID/current record ID/module ID/module version, predicate,
is-default, normalized policy JSON, and projection watermark. Enforce uniqueness with
partial indexes for predicate and default rows.

The protected core default lives in the `default` namespace as the versioned
`relationship_definition_core_default` record and is consulted only after a
namespace-specific default is absent. Its projection is seeded/repaired only by the
verified core bootstrap installer; public definition operations cannot replace it.
See [core default-policy ownership](./relationship-catalog.md#core-default-policy-ownership)
for controlled core upgrades, namespace override boundaries, and operator provenance.

### `relationships` additions

Add nullable columns (or a staged equivalent with indexed JSON metadata) for:

```text
from_logical_id, to_logical_id,
from_record_id, to_record_id,
definition_logical_id, definition_record_id,
definition_source, module_id, endpoint_resolution
```

Do **not** add a second persisted relationship category enum. `category` remains the
existing core check-constrained lifecycle/authority field (`logical | evidentiary |
lineage`). `semanticFamily` remains canonical in the immutable resolved definition
record/projection and is returned as provenance. A later denormalized
`definition_semantic_family` column is permitted only as a derived, indexed read
projection with definition-record provenance; it must never be an independently
authoritative or user-writable classification.

Phase 1 direct relationship identity remains compatible with the current unique
constraint. The new endpoint version columns are provenance, not a duplicate-edge
dimension. `endpoint_resolution` distinguishes `resolved`, `unresolved-legacy`, and
later `historical` states.

## Migration and backfill

1. Create new tables/columns/indexes without invalidating current rows.
2. Install core schemas through the normal default-schema installer.
3. Backfill only namespace-qualified immutable evidence: a `version` reference may
   populate its `record_id` and `logical_id` only from a matching
   `record_versions(namespace, record_id)` row; a `record` reference may populate its
   logical ID only from a matching `logical_records(namespace, logical_id)` row. Never
   derive a version from mutable `logical_records.current_record_id`.
4. Mark uncertain legacy endpoint versions `unresolved-legacy`; never infer them from
   current state. Persist deterministic `legacy_resolution_evidence` with the raw
   reference, resolution/reason codes, original category, and
   `classificationResolution: unresolved-legacy`; it has no timestamps or inferred
   policy/semantic-family data and is never overwritten on replay.
5. Seed the core permissive default definition and its active projection.
6. Do not create SDLC installation records until an explicit `module install`.
   A configured bootstrap candidate is not persisted and is never represented by an
   `installed_modules` row before a successful explicit install.
7. Preserve every legacy category unchanged. Do not infer semantic family from an old
   free-form predicate; expose `semanticFamily: null` and
   `classificationResolution: unresolved-legacy` where such provenance is requested.
8. Treat system-managed legacy `previous-version` lineage rows as a read-compatible
   alias for protected `revisionOf`; preserve their raw type and stable IDs. Backfill
   version reference/provenance only when `record_versions` proves each endpoint and
   both versions share logical ID/namespace. New lifecycle rows use
   `relationship_type = revisionOf`, `from_ref_type = to_ref_type = version`.

Every migration is repeatable under the repository migration runner and must be safe
on populated installations.

## Transaction rules

Commands use core services only; `PostgresModuleInstallationRepository` owns
`installed_modules` SQL and persistence-to-`InstalledModule` mapping, while
`PostgresActiveRelationshipDefinitionRepository` owns active-definition projection
reads, selector locks, writes, and policy JSON mapping. Services own lifecycle/domain
decisions and pass a caller-owned transaction to those repositories; CLI commands do
not issue projection SQL or map database JSON.

Storage health distinguishes a PostgreSQL connection/catalog-query failure from a
reachable but incomplete module infrastructure. It reports the two projection tables
and the named installed-module/active-definition lookup and uniqueness indexes; doctor
surfaces missing prerequisites as `checks.moduleInfrastructure`, separately from core
migration and module-runtime activation checks.

### Module installation lifecycle and deletion

`active`, `disabled`, and `unavailable` are durable projection states. Disable and
unavailable transitions retain the stable `(namespace, module_id)` installation logical
ID, source provenance, schemas, immutable definition history, active-definition
projection, and historical relationship provenance; non-active rows are diagnostic and
are never executable runtime dependencies. A verified reinstall reactivates the same
installation row rather than creating a replacement history.

Phase 1 exposes no public module hard-delete command. The internal administrative
purge seam fails closed if the namespace/module still owns any active definition
projection, resolved/historical governed relationship, or current module-owned schema.
It returns stable dependency counts and never cascades to immutable records or direct
relationships. The protected core module cannot be transitioned or purged through this
seam. A later canonical `module-installation` record lifecycle owns durable
operator-reason/event history; the mutable projection does not invent such an audit
field.

Definition replacement creates a new immutable revision and swaps the active
projection under its selector lock in the same transaction. Restore requires an exact
immutable record ID, preserves `latest_version` monotonicity, and repoints the current
record/projection atomically. Existing relationships retain their captured
`definition_record_id`; replacement or restore changes future resolution only.

### Concurrent projection writers

The `(namespace, module_id)` primary key is the final database guard for one durable
installation projection. Before schemas, definitions, and that projection are changed,
the installation service obtains a transaction-scoped advisory lock keyed by that same
stable tuple. Thus concurrent install/reinstall requests serialize their full compound
lifecycle, rather than merely racing on the final upsert.

`active_relationship_definitions` has a primary key for logical definition identity
and partial unique indexes for each namespace exact-predicate selector and namespace
default selector. Definition lifecycle writes obtain a transaction-scoped advisory lock
on the stable namespace/selector before locking/replacing the projection. The indexes
remain the final fail-closed database protection; a competing owner cannot yield two
active exact/default rows even if a caller bypasses the service lock.

### Namespace and schema resolution precedence

Schema lookup is deterministic: first resolve one current schema in the requested
namespace for the target logical type; only when absent, fall back to an unowned/core
schema in `default`; otherwise return no schema. A default-namespace **module-owned**
schema never falls back into another namespace, because a module installation is
namespace-scoped. This prevents a module installed in `default` from silently governing
unrelated tenant/user data.

A local module-owned schema is eligible only when the same namespace has an active
installation for its stable module ID and the persisted installation module version
matches the schema metadata module version. A missing, disabled/unavailable, or version
mismatched installation fails closed rather than selecting a stale schema. Unowned user
schemas and protected core/bootstrap schemas do not require module-installation checks.

Module installation may revise only a local schema with the same stable schema logical
ID, the same target logical type, and its own `moduleId` metadata. It rejects both a
logical-ID collision and a different local current schema already governing the target
type, including an unowned user schema. The existing one-current-managed-target index
remains the final database guard.

Module install/upgrade writes schemas, definition records, active-definition
projection, and installed-module state in one transaction. Register, update, and an
explicit immutable-version restore of a `relationship-type-definition` update its
current-record pointer and active-definition projection in that same transaction; the
resolver therefore cannot observe an eventual/reconciliation gap. A restore selects an
exact record ID, retains the monotonic latest-version counter, and must never use the
generic record restore path or infer a policy from a mutable current row. An aligned upgrade or
rollback updates every active namespace for the module ID, with its installation
record and compatibility result, in that same transaction; failure leaves the prior
identity active everywhere. Relationship mutation writes its candidate direct row and
provenance first, runs validators through the same transaction handle, then commits or
rolls back everything.

No network/module loading occurs while holding a database transaction: trusted source
location and integrity verification happen before transaction start; the verified
module object is then used for the transactional install.
