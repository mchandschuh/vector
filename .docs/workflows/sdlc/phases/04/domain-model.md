# Phase 04 SDLC Domain Model

## Promotion rule

Every artifact below remains module-owned under `modules/sdlc/schemas/definitions/`
and is catalogued `future-reserved` in `modules/sdlc/module-catalog.json` until a later
Phase 04 item (P4-04 through P4-10) proves its write path, CLI command, or persistence
table. This document does not claim runtime enforcement; it only fixes the logical
identity, endpoint contract, and cross-namespace posture that later items must
implement without redefining. It follows the catalog convention established by
[Phase 01 relationship-catalog.md](../01/relationship-catalog.md): logical ID,
canonical direction, inverse label, category, endpoint types, cardinality, acyclic
behavior, storage mode, cross-namespace posture, carry policy, and owner.

## Cross-namespace-permission field (P4-D2)

Every predicate below declares `crossNamespace` using the existing core-enforced
declarative field (`src/core/relationships/relationshipDefinition.ts`,
`'allow' | 'deny' | 'inherit'`), validated today by `DefaultRelationshipContractValidator`
for same-namespace-only rejection. This is the "explicit cross-namespace-permission
field" required by this step's objective. The separate question of *how* a namespace
pair is authorized once a predicate declares `allow` (allow-list vs. delegated policy)
is P4-D2's own generic `CrossNamespaceAuthorizationPolicy` seam (P4-02, `src/core/`)
and P4-04's write-path adapter — neither is redefined here. A predicate declaring
`crossNamespace: allow` is necessary but not sufficient for a cross-namespace write:
P4-04's assertion-creation transaction still evaluates `CrossNamespaceAuthorizationPolicy.canCreate`
for both endpoint namespaces before any edge is persisted (P4-D3).

## Records

| Logical ID (`schema_sdlc_*`) | Target type | Role | Owner module |
| --- | --- | --- | --- |
| `schema_sdlc_component` | `component` | Shared library/service/module/package/api unit that can be depended on across repositories | sdlc |
| `schema_sdlc_external_dependency` | `external-dependency` | Third-party package/ecosystem dependency outside Vector-tracked repositories | sdlc |
| `schema_sdlc_release` | `release` | Versioned, published/withdrawable unit that bundles one or more components/builds | sdlc |
| `schema_sdlc_deployment` | `deployment` | One environment-scoped deployment attempt of a release/build/snapshot | sdlc |
| `schema_sdlc_workspace_snapshot` | `workspace-snapshot` | Immutable multi-repository composition of Phase 02 per-repository snapshots (P4-D4) | sdlc |
| `schema_sdlc_repository_alias` | `repository-alias` | Deterministically detected candidate duplicate/alias of a canonical `repository`/`component`/`external-dependency`, pending an explicit auditable merge (P4-D6) | sdlc |

`component`, `external-dependency`, `release`, `deployment`, and `workspace-snapshot`
schemas already exist as `future-reserved` artifacts from earlier phases and are
unchanged by this step except for this document's reconciliation. `repository-alias`
is new in this step; it never silently merges into its canonical target — reconciliation
disposition (`unreviewed` / `confirmed-duplicate` / `confirmed-distinct`) is recorded on
the alias record itself and any actual merge is a separate P4-10 auditable operation.

## Relationships

| Predicate | Canonical direction | Inverse | Category | Source types | Target types | Cardinality | Acyclic | Storage mode | Cross-namespace | Carry policy | Owner |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `dependsOn` | source depends on target | `dependedOnBy` | logical | `component`, `code-artifact`, `repository` | `component`, `external-dependency`, `repository` | many:many | no | direct | `inherit` | `revalidate` | sdlc |
| `requires` | source requires target | `requiredBy` | logical | `requirement`, `work-item`, `component` | `requirement`, `component`, `external-dependency` | many:many | no | direct | `inherit` | `revalidate` | sdlc |
| `implements` | source implements target | `implementedBy` | logical | `code-artifact`, `component`, `work-item` | `requirement`, `decision` | many:many | no | direct | `inherit` | `revalidate` | sdlc |
| `builtAs` | source is built as target | `buildOf` | logical | `code-snapshot`, `workspace-snapshot`, `code-artifact` | `build` | many:many | no | asserted | `allow` | `never` | sdlc |
| `deployedAs` | source is deployed as target | `deploys` | evidentiary | `code-snapshot`, `workspace-snapshot`, `build`, `release` | `deployment` | many:many | no | asserted | `inherit` | `never` | sdlc |
| `compatibleWith` | source is compatible with target | `compatibleWith` (symmetric) | logical | `release`, `component`, `external-dependency` | `release`, `component`, `external-dependency` | many:many | no | direct | `allow` | `revalidate` | sdlc |
| `providedBy` | source is provided by target | `provides` | logical | `component`, `external-dependency` | `repository`, `repository-alias` | many:many | no | direct | `allow` | `revalidate` | sdlc |
| `consumes` | source consumes target | `consumedBy` | logical | `component`, `repository` | `external-dependency`, `component` | many:many | no | direct | `allow` | `revalidate` | sdlc |
| `releaseContains` | source (release) contains target | `containedInRelease` | logical | `release` | `component`, `build`, `code-snapshot`, `external-dependency` | many:many | no | asserted | `allow` | `never` | sdlc |

`dependsOn`, `requires`, and `implements` already exist as `phase-1-enabled` artifacts
with `crossNamespace: inherit`; this step reconciles them against the Phase 04 endpoint
list without narrowing their existing Phase 01 same-namespace contract. `deployedAs`
already exists as a `future-reserved` artifact with `crossNamespace: inherit`. The five
new predicates (`builtAs`, `compatibleWith`, `providedBy`, `consumes`,
`releaseContains`) are added by this step and each declares `crossNamespace: allow`
because cross-repository description is their entire purpose — a shared library
`component` in one namespace being `consumedBy` a service `component` in another
namespace is the canonical Phase 04 scenario named in the README phase gate.

## Non-goals carried forward

No row above is installed (`getInstallableDefinitions` selects only `phase-N-enabled`/
`core-bootstrap`; every artifact here remains `future-reserved`), no write path exists,
and no CLI command is added. `crossNamespace: allow` is a static declaration audited by
`DefinitionArtifactAuditor`/`DefaultRelationshipContractValidator` conformance tests; it
grants no runtime authorization until P4-02's `CrossNamespaceAuthorizationPolicy` seam
and P4-04's assertion-creation transaction are wired to enforce it end to end.
