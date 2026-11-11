# Phase 1 Physical Data-Definition Appendix

This appendix is the normative PostgreSQL contract for Phase 1 module installation,
active relationship-definition projection, and relationship-policy provenance. It
complements the conceptual ownership model in [persistence.md](./persistence.md).

It specifies the **final physical shape**, not merely the first additive migration.
Migrations `010` through `013` establish the initial tables/columns. A later numbered,
repeatable hardening migration must add any constraint or foreign key listed here that
is not already present. Do not rewrite a migration that may already have been replayed
against an operator database.

## General SQL conventions

- `TEXT` is used for Vector protocol identifiers because IDs are application-defined,
  stable strings rather than PostgreSQL UUIDs. SQL constraints reject blank values and
  enforce the relevant stable-ID grammar where the database can do so deterministically.
- `TIMESTAMPTZ` values are stored in UTC; creation defaults use `CURRENT_TIMESTAMP`.
- `JSONB` policy/configuration fields must be JSON objects, never arrays or scalar
  values.
- `ON DELETE CASCADE` is used only for deleting an entire namespace. Immutable record
  provenance uses `ON DELETE RESTRICT`: history must never be silently detached.
- A relational constraint owns only facts representable in one row or by a direct key.
  Transaction-aware services own polymorphic endpoint resolution, record logical-ID /
  namespace agreement, relationship-definition JSON semantics, and all domain policy.

## 1. `installed_modules`

`installed_modules` is the namespace-scoped active/disabled/unavailable installation
projection. The immutable `module-installation` record/version is the canonical history;
this table is the startup and operator lookup projection. A configured bootstrap
candidate has **no row** here until a successful explicit installation.

```sql
CREATE TABLE installed_modules (
  namespace                   TEXT        NOT NULL,
  module_id                   TEXT        NOT NULL,
  installation_logical_id     TEXT        NOT NULL,
  module_version              TEXT        NOT NULL,
  source_kind                 TEXT        NOT NULL,
  source_location             TEXT        NOT NULL,
  canonical_source_location   TEXT        NOT NULL,
  entrypoint                  TEXT        NOT NULL,
  source_integrity            TEXT,
  api_version                 INTEGER     NOT NULL,
  installation_record_id      TEXT,
  status                      TEXT        NOT NULL,
  installed_at                TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  installed_by                TEXT        NOT NULL DEFAULT 'system',
  updated_at                  TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT pk_installed_modules PRIMARY KEY (namespace, module_id),
  CONSTRAINT fk_installed_modules_namespace
    FOREIGN KEY (namespace) REFERENCES namespaces(name) ON DELETE CASCADE,
  CONSTRAINT fk_installed_modules_record
    FOREIGN KEY (installation_record_id) REFERENCES record_versions(record_id)
    ON DELETE RESTRICT,
  CONSTRAINT chk_installed_modules_module_id
    CHECK (module_id ~ '^[a-z][a-z0-9]*([.-][a-z0-9]+)*$'),
  CONSTRAINT chk_installed_modules_installation_logical_id
    CHECK (installation_logical_id ~ '^[a-z][a-zA-Z0-9]*([._-][a-zA-Z0-9]+)*$'),
  CONSTRAINT chk_installed_modules_module_version
    CHECK (btrim(module_version) <> ''),
  CONSTRAINT chk_installed_modules_source_kind
    CHECK (source_kind IN ('local-path', 'package')),
  CONSTRAINT chk_installed_modules_source_location
    CHECK (btrim(source_location) <> ''),
  CONSTRAINT chk_installed_modules_canonical_source_location
    CHECK (btrim(canonical_source_location) <> ''),
  CONSTRAINT chk_installed_modules_entrypoint
    CHECK (btrim(entrypoint) <> ''),
  CONSTRAINT chk_installed_modules_api_version CHECK (api_version = 1),
  CONSTRAINT chk_installed_modules_status
    CHECK (status IN ('active', 'disabled', 'unavailable')),
  CONSTRAINT chk_installed_modules_actor CHECK (btrim(installed_by) <> '')
);
```

`source_integrity` is nullable only to represent an explicitly configured
optional-integrity policy. The trusted verifier, not a SQL `CHECK`, decides whether a
given installation is permitted to omit it. `source_location`,
`canonical_source_location`, and `entrypoint` are provenance/runtime inputs and are
never foreign keys or durable-ID derivation inputs.

### Required indexes and uniqueness

```sql
CREATE UNIQUE INDEX uq_installed_modules_logical_id
  ON installed_modules(namespace, installation_logical_id);

CREATE INDEX idx_installed_modules_status_module
  ON installed_modules(status, module_id);

CREATE INDEX idx_installed_modules_runtime_identity
  ON installed_modules(
    module_id, module_version, source_kind, canonical_source_location,
    entrypoint, source_integrity, api_version
  ) WHERE status = 'active';
```

The primary key provides the required one-row-per-namespace/module concurrency guard.
The partial runtime identity index supports deterministic conflict grouping; it is not
unique because incompatible active rows must remain diagnosable rather than being
silently discarded by a database winner selection. The installation service must also
prove that a non-null `installation_record_id` denotes a
`module-installation` record version in the same namespace; that multi-column/type
predicate is intentionally transaction-validated rather than duplicated denormalized
in this projection.

## 2. `active_relationship_definitions`

This table is a replaceable, namespace-scoped projection over immutable
`relationship-type-definition` record versions. The canonical policy remains the
versioned record referenced by `definition_record_id`; `policy` is the normalized
query-time copy used for deterministic resolution.

```sql
CREATE TABLE active_relationship_definitions (
  namespace                  TEXT        NOT NULL,
  definition_logical_id      TEXT        NOT NULL,
  definition_record_id       TEXT        NOT NULL,
  definition_version         INTEGER     NOT NULL,
  module_id                  TEXT        NOT NULL,
  module_version             TEXT        NOT NULL,
  predicate                  TEXT,
  is_default                 BOOLEAN     NOT NULL DEFAULT FALSE,
  policy                     JSONB       NOT NULL,
  projection_watermark       TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT pk_active_relationship_definitions
    PRIMARY KEY (namespace, definition_logical_id),
  CONSTRAINT fk_active_relationship_definitions_namespace
    FOREIGN KEY (namespace) REFERENCES namespaces(name) ON DELETE CASCADE,
  CONSTRAINT fk_active_relationship_definitions_record
    FOREIGN KEY (definition_record_id) REFERENCES record_versions(record_id)
    ON DELETE RESTRICT,
  CONSTRAINT chk_active_relationship_definitions_logical_id
    CHECK (definition_logical_id ~ '^[a-z][a-zA-Z0-9]*([._-][a-zA-Z0-9]+)*$'),
  CONSTRAINT chk_active_relationship_definitions_version
    CHECK (definition_version > 0),
  CONSTRAINT chk_active_relationship_definitions_module_id
    CHECK (module_id ~ '^[a-z][a-z0-9]*([.-][a-z0-9]+)*$'),
  CONSTRAINT chk_active_relationship_definitions_module_version
    CHECK (btrim(module_version) <> ''),
  CONSTRAINT chk_active_relationship_definitions_predicate
    CHECK (predicate IS NULL OR predicate ~ '^[a-z][a-zA-Z0-9]*([._-][a-zA-Z0-9]+)*$'),
  CONSTRAINT chk_active_relationship_definitions_selector
    CHECK ((is_default AND predicate IS NULL) OR
           (NOT is_default AND predicate IS NOT NULL)),
  CONSTRAINT chk_active_relationship_definitions_policy_object
    CHECK (jsonb_typeof(policy) = 'object')
);
```

### Required indexes and uniqueness

```sql
CREATE UNIQUE INDEX uq_active_relationship_definitions_predicate
  ON active_relationship_definitions(namespace, predicate)
  WHERE predicate IS NOT NULL;

CREATE UNIQUE INDEX uq_active_relationship_definitions_default
  ON active_relationship_definitions(namespace)
  WHERE is_default;

CREATE INDEX idx_active_relationship_definitions_lookup
  ON active_relationship_definitions(namespace, predicate, is_default);
```

The logical-ID primary key protects a definition's active projection identity; the two
partial unique indexes protect the selector identity (`namespace + predicate` or
`namespace + default`). Installation serializes each selector with an advisory
transaction lock and checks that the immutable record is the same namespace,
`relationship-type-definition` logical ID, version, owner, and normalized policy as
the projection. The database does not attempt to duplicate all JSON policy semantics
with generated columns or JSON-path checks.

## 3. `relationships` policy-provenance columns

`relationships` retains its existing canonical authored-edge identity. These columns
capture the endpoint versions and resolved policy actually used for a governed write;
they are **not** an additional duplicate-edge identity dimension.

```sql
ALTER TABLE relationships
  ADD COLUMN from_logical_id       TEXT,
  ADD COLUMN to_logical_id         TEXT,
  ADD COLUMN from_record_id        TEXT,
  ADD COLUMN to_record_id          TEXT,
  ADD COLUMN definition_logical_id TEXT,
  ADD COLUMN definition_record_id  TEXT,
  ADD COLUMN definition_source     TEXT,
  ADD COLUMN module_id             TEXT,
  ADD COLUMN endpoint_resolution   TEXT NOT NULL DEFAULT 'unresolved-legacy';

ALTER TABLE relationships
  ADD CONSTRAINT fk_relationships_definition_record
    FOREIGN KEY (definition_record_id) REFERENCES record_versions(record_id)
    ON DELETE RESTRICT,
  ADD CONSTRAINT chk_relationships_endpoint_resolution
    CHECK (endpoint_resolution IN ('resolved', 'unresolved-legacy', 'historical')),
  ADD CONSTRAINT chk_relationships_definition_source
    CHECK (definition_source IS NULL OR definition_source IN
      ('namespace-exact', 'namespace-default', 'core-default')),
  ADD CONSTRAINT chk_relationships_provenance_identifiers
    CHECK (
      (from_logical_id IS NULL OR from_logical_id ~ '^[a-z][a-zA-Z0-9]*([._-][a-zA-Z0-9]+)*$') AND
      (to_logical_id IS NULL OR to_logical_id ~ '^[a-z][a-zA-Z0-9]*([._-][a-zA-Z0-9]+)*$') AND
      (definition_logical_id IS NULL OR definition_logical_id ~ '^[a-z][a-zA-Z0-9]*([._-][a-zA-Z0-9]+)*$') AND
      (module_id IS NULL OR module_id ~ '^[a-z][a-z0-9]*([.-][a-z0-9]+)*$')
    ),
  ADD CONSTRAINT chk_relationships_resolved_provenance
    CHECK (
      endpoint_resolution = 'unresolved-legacy' OR
      (from_logical_id IS NOT NULL AND to_logical_id IS NOT NULL AND
       from_record_id IS NOT NULL AND to_record_id IS NOT NULL AND
       definition_logical_id IS NOT NULL AND definition_record_id IS NOT NULL AND
       definition_source IS NOT NULL AND module_id IS NOT NULL)
    );
```

`unresolved-legacy` is deliberately allowed to have incomplete or absent provenance:
backfill must preserve uncertainty rather than fabricate a current version or policy.
Both `resolved` (new governed direct writes) and `historical` (a later exact-history
path) require a complete endpoint and definition tuple. A legacy row with partial
evidence may retain the safe endpoint values obtained from its original `record` or
`version` reference, but cannot claim a selected definition/owner unless that fact is
proven through the same transaction/import evidence.

Migration `015_legacy_relationship_backfill.sql` persists a deterministic
`legacy_resolution_evidence` JSON object for every backfilled legacy edge. It records
the raw endpoint reference, namespace-qualified lookup result, reason code, original
category, and `classificationResolution: unresolved-legacy`. It may resolve an exact
version only from `record_versions(namespace, record_id)` and a logical-only reference
only from `logical_records(namespace, logical_id)`; it must never use a mutable
`current_record_id`, infer definition provenance, or overwrite a prior evidence
decision on replay.

No FK is declared from `from_*`/`to_*` provenance to `logical_records` or
`record_versions`: legacy relationships support polymorphic `record` and `version`
references, and simple independent FKs cannot prove the required namespace, logical
ID, and version relationship. `RelationshipMutationCoordinator` must resolve and
validate that tuple transactionally before inserting a `resolved` row. The definition
record FK is safe because it is non-polymorphic immutable provenance.

### Required indexes and existing relationship identity

```sql
-- Existing authored-edge identity; provenance never participates in this key.
CREATE UNIQUE INDEX uq_relationships_identity
  ON relationships(
    namespace, category, relationship_type,
    from_ref_type, from_ref_id, to_ref_type, to_ref_id, system_managed
  );

CREATE INDEX idx_relationships_definition_provenance
  ON relationships(namespace, definition_logical_id, definition_record_id);

CREATE INDEX idx_relationships_resolved_source_lookup
  ON relationships(namespace, relationship_type, from_logical_id, from_record_id)
  WHERE endpoint_resolution = 'resolved';

CREATE INDEX idx_relationships_resolved_target_lookup
  ON relationships(namespace, relationship_type, to_logical_id, to_record_id)
  WHERE endpoint_resolution = 'resolved';
```

The existing `relationships.namespace → namespaces(name) ON DELETE CASCADE` FK remains
authoritative. The exact existing `category` check remains
`logical | evidentiary | lineage`; Phase 1 must not introduce a second domain semantic
category column. A semantic family is policy-record provenance, not independently
writable relationship data.

## 4. Ordered migration and verification rules

1. Create `installed_modules` and `active_relationship_definitions` with their
   namespace FKs, baseline checks, and selector/runtime lookup indexes.
2. Add `installation_logical_id`; deterministically backfill only the legacy tuple
   `(namespace, module_id)`, then make it non-null and unique. Source path and display
   fields must not appear in that derived legacy ID.
3. Add relationship provenance columns as nullable, backfill only endpoint facts
   directly represented by existing reference type/ID pairs, and set every unknown
   row to `unresolved-legacy`.
4. Add the provenance controlled-vocabulary/completeness constraints and safe
   definition-record FK only after checking legacy data. A bad historic row is never
   repaired by guessing its definition, current endpoint version, or owner module.
   Where populated databases contain unprovable historic record IDs, add the immutable
   record FK as `NOT VALID`: it protects every new/updated row without rewriting
   history. A later explicit remediation migration may validate it only after the
   remaining legacy exceptions are reconciled.
5. Create indexes after the conservative backfill; use `IF NOT EXISTS` only where the
   migration runner can replay the file safely.

Structural integration tests must query `pg_constraint`, `pg_indexes`, and
`information_schema.columns` to prove every named column, default, nullable state,
constraint, FK action, unique selector, and partial-index predicate above. Behavioral
tests must prove: duplicate namespace/module and selector rows are rejected; an active
module conflict remains observable; a resolved relationship missing any required
provenance field is rejected; an `unresolved-legacy` row remains representable; and
failed installation/definition/relationship transactions leave prior projections
unchanged.