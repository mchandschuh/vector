# Phase 1 Definition Catalog

The canonical combined inventory is generated from trusted module-owned catalogs:

- [Combined Markdown catalog](./generated/module-catalog.md)
- [Combined machine-readable catalog](./generated/module-catalog.json)
- [`modules/core/module-catalog.json`](../../../../../modules/core/module-catalog.json)
- [`modules/sdlc/module-catalog.json`](../../../../../modules/sdlc/module-catalog.json)
- [`modules/personal/module-catalog.json`](../../../../../modules/personal/module-catalog.json)
- [`modules/temporal-portability-audit/module-catalog.json`](../../../../../modules/temporal-portability-audit/module-catalog.json)

Regenerate after changing a definition artifact or module catalog:

```bash
npm run generate:module-catalog
npm run check:module-catalog
```

## Status is installation metadata, not definition state

Each module catalog is trusted static release metadata consumed by the module installer
selection API. It is **not** copied into a persisted `schema` or
`relationship-type-definition` payload, and it is not mutable namespace activation
state.

| Status | Meaning |
|---|---|
| `phase-1-enabled` | Complete direct-current-state definition selected as an installation input. |
| `future-reserved` | Vocabulary and intended role are reserved; artifact compiles/audits but is deliberately omitted from installation until its runtime and full contract exist. |
| `core-bootstrap` | Core initialization definition selected only for generic/bootstrap mechanics. |
| `core-system` | Protected core lifecycle policy; never user or module authored. |

The current enabled SDLC slice includes the first-class B0025 record families and fifteen
direct predicates.
In particular, execution, evidence, snapshot, Git, build, release, deployment, review,
assertion, and similarity definitions are **future reserved**, not audit-grade runtime
support merely because an artifact is present. `revisionOf` is a `core-system` policy:
it represents immediate immutable record-version ancestry and is not an SDLC-authored
relationship. `supersedes` remains future-reserved asserted domain vocabulary.

## Phase 1 vocabulary boundary

This matrix reconciles the research minimum with the earlier approximately-18 predicate
baseline and is normative for Phase 1 status reporting. It distinguishes a definition
artifact from runtime enforcement: a catalog entry or pre-runtime scenario must **not be
presented as semantically complete** until the corresponding transaction, persistence,
and command-path evidence exists.

| Status | Meaning |
|---|---|
| **implemented** | The predicate's Phase 1 write authority and core semantics are active and independently proven. |
| **registered-but-not-enforced** | A catalog-selected definition and static/pre-runtime policy contract exist, but the separately tracked runtime installation/direct-validation work has not yet proven governed writes. |
| **deferred** | The artifact is release-reserved only, is excluded from installation selection, and has no supported runtime semantic claim. |

| Predicate | Phase 1 status | Boundary |
|---|---|---|
| `revisionOf` | **implemented** | Protected `core-system` immediate-version lineage. Only record lifecycle or verified migration/repair code may author it; public, module, and import writes are rejected. |
| `contains`, `decomposes`, `addresses`, `requires`, `dependsOn`, `constrains`, `implements`, `validates`, `references`, `realizes`, `owns`, `exposes`, `publishes`, `subscribesTo`, `persists` | **registered-but-not-enforced** | Catalog-selected SDLC direct policies with artifact/evaluator constraints. They become runtime-enforced only with the later definition-resolution, transaction-aware direct-validation, installation, and CLI proof. B0025 adds product realization, ownership, interface/contract, and data persistence vocabulary without granting runtime authority. |
| `tracks`, `justifiedBy`, `modifies`, `produces`, `supports`, `contradicts`, `executedAgainst`, `committedIn`, `supersedes` | **deferred** | `future-reserved` SDLC policies; not installation inputs. Assertion, evidence, Git/snapshot, and supersession behavior remains future work. |

`related` and `relatedTo` are intentionally outside this SDLC matrix: they remain
permissive generic logical relationships through the protected logical core default.
Generic evidentiary predicates (for example `supported-by`) resolve only through the
separate protected evidentiary core default. No unavailable SDLC predicate may be
represented as a weaker synonym for a governed relation.

## Phase 2 reserved logical-type compatibility

`execution-run`, `review`, and `code-snapshot` are **schema-reserved SDLC logical-type
names**, not absent names. Their checked-in definition artifacts reserve stable
ownership and are reviewed by the static definition audit, but their catalog entries
remain `future-reserved`; they are not selected as module installation inputs and no
Phase 1 SDLC creation contract may expose them.

The core remains generically extensible. Until a future generic reserved-name registry
exists, a user can create a **generic, ungoverned record** using one of these strings
when no installed schema resolves for it. Such a record has no SDLC schema validation,
module provenance, execution/review/snapshot semantics, or evidentiary meaning. It
must not be labeled as an SDLC Phase 2 entity by commands, audit, exports, or docs.

Promotion requires one compatible future release to enable the artifacts and provide
complete record contracts, module install/runtime validation, command support,
relationship/evidence/snapshot semantics, migration behavior, and fresh integration
plus CLI-audit proof. Existing generic records are **not retroactively reclassified**:
they remain generic unless an explicit migration validates and converts them.

### `revisionOf` is the canonical lineage mapping

Phase 1 maps version ancestry to the protected core policy
`relationship_definition_core_revision_of`; it is not merely a catalog placeholder.
On a successful new record version, the record lifecycle is the exclusive writer and
materializes one canonical edge:

```text
newer record-version --revisionOf--> immediate predecessor record-version
```

Both endpoints are version references belonging to the same logical record and
namespace. The reverse traversal label is `hasRevision`; it does not create a second
stored relationship. `revisionOf` does not represent domain replacement: SDLC
`supersedes` remains a separate future asserted predicate.

Existing system-managed `previous-version` rows are a legacy storage alias. Migration
retains their stable relationship IDs/raw value, proves endpoint versions where
possible, and exposes them through `lineage`/`relationships --include-lineage` as
canonical `revisionOf` with `lineageResolution: legacy-alias`. New lifecycle writes use
the canonical predicate and version references. Rows without proof remain visible as
`lineageResolution: unresolved-legacy`; neither migration nor reads invent an endpoint
or transform arbitrary user-authored lineage-like rows.

No public `relate`, module facade, schema/definition command, import, or generic module
API may create, modify, delete, or replace `revisionOf`/`hasRevision`. The existing
public attempt to request `--category lineage` fails before persistence. Only the core
record lifecycle and protected migration/repair path can materialize lineage. Audit
reports non-system lineage, invalid endpoints, wrong logical-record pairing, duplicate
immediate predecessors, or an attempted override as a blocking core integrity finding.

## Core default-policy ownership

Core fallback is a category-specific set of **protected versioned
`relationship-type-definition` records and bootstrap-projected policies**. Each
category has one durable default selector, not competing defaults:

1. The editable release sources are
   `core-relationship-default.definition.json` (`relationship_definition_core_default`,
   category `logical`) and `core-relationship-evidentiary-default.definition.json`
   (`relationship_definition_core_evidentiary_default`, category `evidentiary`). Their
   `core-bootstrap` catalog status makes them initialization inputs only.
2. `init`/the core bootstrap installer materializes both artifacts as versioned core
   definition records in the `default` namespace and synchronously creates their
   category-specific rows in `active_relationship_definitions`.
3. Runtime resolution reads the projection. Bootstrap code is permitted only to seed
   or repair a missing/invalid projection from the verified core artifact; it must not
   provide an unversioned, in-memory fallback that differs from persisted policy.

Each record has `isDefault: true`, no predicate, and no constraint controls. Omitted
controls are deliberately permissive within its category: the logical policy covers
`related`, `relatedTo`, and other unregistered logical predicates; the evidentiary
policy covers generic evidence predicates such as `supported-by`. Fallback resolution
uses exact predicate → namespace default **of the requested category** → protected
core default **of the requested category**. It must never resolve evidentiary input to
the logical default and defer rejection to contract validation.

### Protection, replacement, and override

- Public schema/definition registration, restore, delete, and module installation
  commands cannot mutate, disable, delete, or replace the protected core default.
  An attempted mutation fails with a core protected-policy validation error.
- A Vector release may intentionally publish a new immutable version of the same
  stable logical ID through the core bootstrap/migration path. It validates the new
  version first, atomically advances the core projection, and preserves older record
  versions for provenance. This is a controlled core upgrade, not a user override.
- A namespace may install **one explicit namespace default per supported category**
  under its own ownership; it applies only in that namespace and wins over the matching
  core-category default. It never mutates
  the core record/projection. Exact namespace predicate definitions continue to win
  over either default. A namespace default must be a validated, versioned definition
  with its owner/module provenance and may not impersonate the core logical ID.

### Operator-visible provenance

Every resolved-policy result and persisted direct relationship reports:

```json
{
  "definitionLogicalId": "relationship_definition_core_default",
  "definitionRecordId": "<immutable-version-id>",
  "definitionSource": "core-default",
  "definitionOrigin": "protected-core-bootstrap",
  "definitionNamespace": "default",
  "moduleId": "core"
}
```

For a namespace override, `definitionSource` is `namespace-default` and
`definitionOrigin` is `namespace-installed`; for a named policy it is `exact` and
`namespace-installed` or `core-bootstrap` as applicable. `module show`,
`schema show`, relationship creation results, `relationships`, `explain`, `doctor`,
and `sdlc audit` must expose these fields rather than merely saying “default”.

## Relationship category and semantic-family decision

Relationship classification has two deliberately separate axes:

| Axis | Stored/owned by | Values | Purpose |
|---|---|---|---|
| `category` | core `relationships.category`, selected/validated against the resolved policy | `logical`, `evidentiary`, `lineage` | Lifecycle and authority behavior. `lineage` is exclusively system-managed immutable version provenance. |
| `semanticFamily` | module-owned `relationship-type-definition` policy and its provenance | opaque module identifiers, conventionally namespaced | Human/domain classification such as SDLC structural, dependency, constraint, validation, and implementation. |

The SDLC research taxonomy is therefore **not** a request to extend the core category
enum. It is represented by module definition `semanticFamily` values. Core does not
know their vocabulary, infer one from a predicate, or use one to authorize a write.
For example, `decomposes` is `category: logical` plus
`semanticFamily: sdlc.structural`; a future evidence predicate may be
`category: evidentiary` plus `semanticFamily: sdlc.validation`.

Existing SDLC artifacts that use unqualified family strings are valid release-source
metadata during the transition. The catalog normalization task will convert enabled
definitions to module-qualified values before public filtering becomes available;
there is no automatic legacy-string rewrite at runtime.
