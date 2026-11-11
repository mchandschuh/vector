# SDLC Phase 1 Record Schema Reference (Derived)

> **Authoritative source:** Each installable JSON Schema is embedded in its versioned
> `record-schema-definition` artifact under
> `modules/sdlc/schemas/definitions/records/`. Those artifacts are the **only editable
> schema source**. This page is a derived navigation reference; it must be updated to
> match the artifacts and must never be used to reconstruct or override them.
>
> No standalone SDLC `.schema.json` extract is checked in today. If one is introduced,
> it must be generated exclusively from `payload.jsonSchema` in the corresponding
> definition artifact, marked non-authoritative, and protected by a freshness check.

## Phase 1 installable record contracts

| Logical type | Authoritative artifact | Required payload fields | Optional payload fields |
| --- | --- | --- | --- |
| `repository` | `sdlc-record-repository.definition.json` | `canonicalUrl`, `objectFormat` | `aliases`, `defaultBranch`, `provider`, `extensions` |
| `feature` | `sdlc-record-feature.definition.json` | `status` | `owner`, `priority`, `scope`, `extensions` |
| `product` | `sdlc-record-product.definition.json` | `kind`, `status`, `productBoundary` | `summary`, `content`, `tags` |
| `application` | `sdlc-record-application.definition.json` | `kind`, `status`, `topology`, `owner` | `summary`, `content`, `tags`, `repositoryRefs`, `extensions` |
| `component` | `sdlc-record-component.definition.json` | `kind`, `identifier`, `status` | `summary`, `content`, `tags`, `version`, `owner`, `extensions` |
| `bounded-context` | `sdlc-record-bounded-context.definition.json` | `identifier`, `status`, `purpose`, `owner` | `summary`, `content`, `tags`, `extensions` |
| `data-domain` | `sdlc-record-data-domain.definition.json` | `identifier`, `kind`, `status`, `purpose`, `owner` | `summary`, `content`, `tags`, `classification`, `extensions` |
| `data-store` | `sdlc-record-data-store.definition.json` | `identifier`, `kind`, `technology`, `status`, `owner` | `summary`, `content`, `tags`, `extensions` |
| `application-interface` | `sdlc-record-application-interface.definition.json` | `identifier`, `kind`, `direction`, `protocol`, `status`, `owner` | `summary`, `content`, `tags`, `compatibility`, `extensions` |
| `event-contract` | `sdlc-record-event-contract.definition.json` | `identifier`, `version`, `status`, `messageKind`, `schemaFormat`, `schema`, `compatibility`, `owner` | `summary`, `content`, `tags`, `contentDigest`, `extensions` |
| `requirement` | `sdlc-record-requirement.definition.json` | `kind`, `status`, `acceptanceCriteria` | `priority`, `externalReferences`, `extensions` |
| `decision` | `sdlc-record-decision.definition.json` | `kind`, `status` | `alternatives`, `consequences`, `owner`, `extensions` |
| `change-request` | `sdlc-record-change-request.definition.json` | `kind`, `status` | `severity`, `reporter`, `externalReferences`, `extensions` |
| `work-item` | `sdlc-record-work-item.definition.json` | `kind`, `status` | `priority`, `assignee`, `estimate`, `externalReferences`, `extensions` |
| `code-artifact` | `sdlc-record-code-artifact.definition.json` | `kind`, `repository`, `locator` | `extensions` |
| `test-case` | `sdlc-record-test-case.definition.json` | `kind`, `status`, `steps` | `targetScope`, `automation`, `externalReferences`, `extensions` |
| `external-reference` | `sdlc-record-external-reference.definition.json` | `reference` | `observedAt`, `extensions` |

The `repository` field is a core `qualifiedLogicalRef`; the `reference` field is a
core `externalSystemRef` (`system`, `externalId`, with optional `canonicalUrl` and
`objectKind`). Refer to the authoritative artifact for every enum, conditional,
constraint, description, and reusable common-type reference.

`application` is the independently identifiable software system. `release` remains a
future-reserved versioned delivery artifact/event and `deployment` remains a future-
reserved environment-specific placement/execution observation; neither may substitute
for an application record or application identity.

## Semantic notes

### `work-item`

Allowed `kind` values begin with `task`, `investigation`, `plan`, `milestone`, and
`todo`; `status` begins with `draft`, `open`, `in-progress`, `blocked`, `completed`,
and `cancelled`. Parentage is **not** a payload field. Recursive hierarchy is
expressed by `work-item --decomposes--> work-item`.

### `code-artifact`

`locator` is a stable human/machine-addressable descriptor, not proof of a Git
snapshot. Phase 1 can store a path/symbol locator; Phase 2 binds execution claims to
immutable snapshots.

### `requirement` and `test-case`

Acceptance criteria and test steps are structured arrays so later change-impact and
evidence policies can refer to field-level intent. The `validates` relationship—not
payload IDs—declares a test’s target requirement.

## Deferred types

`execution-run`, `execution-result`, `review`, `evidence`, `code-snapshot`,
`git-commit-projection`, `ref-observation`, and `clarification-request` are
schema-reserved SDLC names catalogued as future-reserved for Phase 2. Their
artifacts can be contract-complete for design review but are not Phase 1
installable contracts; neither the names nor an artifact make a generic record
with the same logical-type string an SDLC execution, result, review, evidence,
snapshot, projection, observation, or clarification request. Existing generic
records are never upgraded automatically. See the normative
[reserved-type compatibility rule](../../relationship-catalog.md#phase-2-reserved-logical-type-compatibility).
