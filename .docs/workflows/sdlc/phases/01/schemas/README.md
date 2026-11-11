# Phase 1 Schema Catalog

## Artifact convention

Machine-readable artifacts use one of these names:

```text
{core|<module>}-record-{name}.schema.json             # reusable core meta-contract
{core|<module>}-record-{name}.definition.json         # installable record-schema definition
{core|<module>}-relationship-{name}.definition.json   # installable predicate definition
```

The system has a **single source of truth per installed definition**. A per-record or
per-predicate `.schema.json` must not duplicate a definition artifact. Core schemas
validate definition records; module-owned `.definition.json` files are the actual
registration inputs.

## Authoritative module roots

Static assets live in repository-root [`modules/`](../../../../../modules/), not in
`.docs`. This document is an index/design explanation only. A future trusted module
manifest identifies `schemas/definitions` relative to its verified module source.

```text
modules/
  core/
    schemas/
      common-types/core-common-types.schema.json
      definitions/
        records/core-record-*.schema.json
        relationships/core-relationship-*.definition.json
  sdlc/
    schemas/definitions/
      records/sdlc-record-*.definition.json
      relationships/sdlc-relationship-*.definition.json
```

Each record definition is an installable `schema` record containing a stable logical
ID, target logical type, complete embedded JSON Schema for Vector’s persisted record
envelope, and module provenance. Each relationship definition is an installable
`relationship-type-definition` record containing its stable logical ID, module
ownership, and complete policy payload.

## Core common types

[`modules/core/schemas/common-types/core-common-types.schema.json`](../../../../../modules/core/schemas/common-types/core-common-types.schema.json)
is the trusted, versioned resource for reusable payload shapes. It has the stable
resource ID `vdb://schemas/core/common-types/1` and provides:

- namespace-qualified logical/version references;
- external-system references;
- algorithm-qualified content digests;
- actors/issuers;
- time instants and intervals;
- repository revisions and artifact locators; and
- controlled `extensions` objects keyed by a reverse-DNS module identifier.

Module schemas reference these types with an absolute `$ref`. They cannot load remote
schema resources: the pre-load auditor registers only this checked-in core resource
with the production `SchemaValidator` before compiling a module definition.

## Required field documentation

Every property in a core schema, common-type resource, or embedded module record
schema must include a detailed semantic `description` of at least 20 characters.
`DefinitionArtifactAuditor` enforces this with `MISSING_FIELD_DESCRIPTION`; therefore
`npm run audit:definitions` fails before loading any definition with an undocumented
field.

## Module catalogs and installation eligibility

Each trusted module owns a `module-catalog.json` beside its schemas. Catalog entries
classify artifacts as `phase-1-enabled`, `future-reserved`, `core-bootstrap`, or
`core-system`. The catalog is trusted module-release metadata and drives installation
selection through `getInstallableDefinitions()`/`getInstallableArtifactPaths()`; it is
never copied into a persisted definition payload. `npm run generate:module-catalog`
renders the combined record/relationship inventory and `npm run check:module-catalog`
proves it is current. The strict definition audit requires every artifact to appear
exactly once in its module catalog.

## Runtime boundaries and audit

All embedded schemas describe Vector’s persisted record shape: top-level `title`,
`summary`, `content`, `payload`, `metadata`, and `tags`. The loader assigns the
system-managed timestamp before validating/persisting a materialized record.

Run `npm run audit:definitions` before loading/installing definitions. The strict
audit uses the production `DefinitionArtifactAuditor` and `SchemaValidator` to parse,
materialize, validate, and compile the core common-types resource and every definition
artifact without persistence.

The complete record/predicate inventory is in
[`../relationship-catalog.md`](../relationship-catalog.md). The temporary hard-coded
module filter controls which definitions are loaded, but activation state is never
persisted in a schema, record, relationship, or definition.
