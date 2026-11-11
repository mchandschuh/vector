# SDLC vocabulary

This document is the usage guide for the complete SDLC vocabulary contributed by the
`sdlc` module. It describes every catalogued record type and relationship predicate,
including reserved vocabulary, object-graph usage, identity/reference rules, lifecycle
boundaries, and explicit non-claims. The authoritative machine-readable contracts remain
the module-owned definition artifacts and `module-catalog.json`; this document explains
how to use those contracts and must not replace them.

## Scope and status

The vocabulary models the complete SDLC graph as immutable, versioned Vector records
connected by typed relationship assertions. The B0025 amendment added these first-class
product/application/architecture/data record families:

```text
product
application
component
bounded-context
application-interface
event-contract
data-domain
data-store
```

Those records participate with the existing product, planning, source-control, execution,
evidence, testing, traceability, workflow, delivery, and reserved record families. The
vocabulary preserves the distinction between product intent, capability, software identity,
source observations, planning, execution, evidence, delivery, and placement.

Catalog status is installation metadata, not semantic completeness or runtime proof:

| Catalog status | Meaning |
| --- | --- |
| `phase-1-enabled` | Direct current-state record or relationship contract selected as a Phase 1 installation input. |
| `phase-2-enabled` | Contract selected by the module release; behavior remains limited to the separately implemented generic/module capabilities. |
| `phase-6-enabled` | Workflow/planning contract selected by Phase 6. |
| `phase-7-enabled` | Exact traceability contract selected by Phase 7. |
| `phase-9-enabled` | Product-discovery/design contract selected by Phase 9. |
| `future-reserved` | Vocabulary artifact is audited and available for design review, but is omitted from installation and has no supported runtime semantic claim. |

The catalog currently contains **41 record definitions**: 17 Phase 1, 12 Phase 2, four
Phase 6, one Phase 7, one Phase 9, and six future-reserved. It contains **44 SDLC
relationship definitions**: 15 Phase 1, 15 Phase 2, and 14 future-reserved.

The registered relationship definitions provide endpoint, cardinality, storage,
cross-namespace, and carry-policy contracts. Registered-but-not-enforced policy must not be
read as proof of complete persisted relationship writes, PostgreSQL behavior, public CLI
integration, broker delivery, deployment behavior, or evidence authority.

Authoritative sources:

- [`module-catalog.json`](./module-catalog.json)
- [`schemas/definitions/records/`](./schemas/definitions/records/)
- [`schemas/definitions/relationships/`](./schemas/definitions/relationships/)
- [Phase 1 definition catalog](../../.docs/workflows/sdlc/phases/01/relationship-catalog.md)
- [B0025 vocabulary contract](../../.docs/bugfixes/B0025/README.md)
- [Phase 2 domain model](../../.docs/workflows/sdlc/phases/02/domain-model.md)
- [Phase 6 domain model](../../.docs/workflows/sdlc/phases/06/domain-model.md)
- [Phase 9 domain model](../../.docs/workflows/sdlc/phases/09/domain-model.md)

## Complete record coverage index

Every record in `modules/sdlc/module-catalog.json` has a dedicated section below. The
required fields are the required fields of the record payload; the common immutable record
envelope is described separately in [Common record identity](#common-record-identity).

| Logical type | Status | Vocabulary role | Required payload fields |
| --- | --- | --- | --- |
| `application` | Phase 1 | Product-realizing software identity | `kind`, `status`, `topology`, `owner` |
| `application-interface` | Phase 1 | Callable/query/command/integration boundary | `identifier`, `kind`, `direction`, `protocol`, `status`, `owner` |
| `bounded-context` | Phase 1 | Explicit domain boundary | `identifier`, `status`, `purpose`, `owner` |
| `build` | Reserved | Build execution/delivery placeholder | `status`, `interval` |
| `change-request` | Phase 1 | Reported change, incident, risk, or improvement | `kind`, `status` |
| `clarification-request` | Phase 2 | Versioned human-question bundle | `status`, `requestedBy`, `intendedAnswerer`, `questions`, `assumptions`, `createdAt` |
| `code-artifact` | Phase 1 | Repository-bound file/symbol/module/API artifact | `kind`, `repository`, `locator` |
| `code-snapshot` | Phase 2 | Exact captured repository state | `formatVersion`, `capturedAt`, `repository`, `canonicalDigest`, `completeness`, `components` |
| `component` | Phase 1 | Application-internal implementation part | `kind`, `identifier`, `status` |
| `criterion-allocator` | Phase 2 | Product-scoped criterion-number allocation state | `kind`, `productScope`, `nextNumber`, `allocationPolicyVersion`, `maxRetries`, `allocations` |
| `criterion-correspondence` | Phase 2 | Exact criterion successor correspondence | `kind`, `policy`, `rule`, `disposition`, `previous`, `successor`, `authority`, `traceability`, `provenance` |
| `data-domain` | Phase 1 | Governed business/data ownership domain | `identifier`, `kind`, `status`, `purpose`, `owner` |
| `data-store` | Phase 1 | Physical/logical persistence resource | `identifier`, `kind`, `technology`, `status`, `owner` |
| `decision` | Phase 1 | Attributed product/architecture/process decision | `kind`, `status` |
| `deployment` | Reserved | Environment placement/execution observation | `environment`, `status`, `externalReferences` |
| `design-brief` | Phase 6 | Planned-commit-scoped design exploration | `plannedCommit`, `repository`, `baseSnapshot`, `findings`, `validationPlan` |
| `design-spec` | Phase 9 | Pre-commit product/system design proposal | `contractVersion`, `product`, `designScope`, `lifecycle`, `governingPolicy`, `producer`, `finalizationAuthority`, `sourceRefs`, `inputDigest`, `assumptions`, `exclusions`, `unresolvedIssueRefs`, `sectionApplicability` |
| `event-contract` | Phase 1 | Versioned event/message schema contract | `identifier`, `version`, `status`, `messageKind`, `schemaFormat`, `schema`, `compatibility`, `owner` |
| `evidence` | Phase 2 | Observed attestation/report/log/measurement | `kind`, `observedAt`, `source`, `issuer`, `mediaType`, `artifact`, `verification` |
| `execution-package` | Phase 6 | Finalized planning-time execution inputs | `plannedCommit`, `designBrief`, `policy`, `inputDigest`, `instructions`, `validationCheckpoints`, `stopContract`, `inferenceProvenance` |
| `execution-policy-profile` | Phase 6 | Versioned readiness/execution policy | `policyId`, `selectionRule`, `minimumConfidence`, `budgets`, `approvalMode`, `requiredArtifacts`, `evaluator`, `eligibility` |
| `execution-result` | Phase 2 | Normalized result of an execution run | `outcome`, `observedAt`, `summary`, `coverage`, `artifact` |
| `execution-run` | Phase 2 | Caller-observed invocation | `kind`, `sourceAuthority`, `idempotencyKey`, `invokedAt`, `runner`, `command`, `completeness` |
| `external-dependency` | Reserved | External package/service dependency | `ecosystem`, `packageName` |
| `external-reference` | Phase 1 | External-system identity/reference | `reference` |
| `feature` | Phase 1 | Product capability or slice | `status` |
| `git-commit-projection` | Phase 2 | Immutable Git commit/tree projection | `repository`, `objectFormat`, `oid`, `treeOid`, `parents`, `author`, `committer`, `committedAt`, `signature` |
| `interaction-profile` | Phase 2 | Presentation-only product interaction preferences | `kind`, `product`, `preferences`, `authority`, `sourceRefs`, `lifecycle` |
| `planned-commit` | Phase 6 | Atomic implementation planning boundary | `status`, `parentWorkItem`, `acceptanceCriteria`, `plannedTests`, `changeBoundary`, `predecessors`, `rollbackBoundary`, `repository`, `branch`, `baseSnapshot`, `executionPolicy`, `executionPackage`, `readinessInputs`, `completionPolicy`, `updatePolicy` |
| `planning-issue` | Phase 2 | Assumption/ambiguity/contradiction | `kind`, `state`, `materiality`, `statement`, `product`, `owner`, `sourceRefs`, `affectedRefs`, `affectedGates` |
| `product` | Phase 1 | Durable product identity and boundary | `kind`, `status`, `productBoundary` |
| `ref-observation` | Phase 2 | Mutable branch/tag/ref observation | `repository`, `refKind`, `refName`, `targetOid`, `observedAt`, `source`, `movement`, `completeness` |
| `release` | Reserved | Versioned delivery artifact/event | `version`, `status` |
| `repository` | Phase 1 | Canonical source repository identity | `canonicalUrl`, `objectFormat` |
| `repository-alias` | Reserved | Candidate repository identity reconciliation | `canonicalCandidate`, `reconciliationStatus` |
| `requirement` | Phase 1 | Product/feature obligation | `kind`, `status`, `acceptanceCriteria` |
| `review` | Phase 2 | Review observation over a scope/snapshot | `round`, `reviewer`, `reviewedAt`, `disposition`, `completeness` |
| `test-case` | Phase 1 | Planned test procedure | `kind`, `status`, `steps` |
| `traceability-map` | Phase 7 | Exact criterion/invariant-to-test/checkpoint tuple | `subject`, `test`, `checkpoint` |
| `work-item` | Phase 1 | Scoped task/investigation/plan/milestone | `kind`, `status` |
| `workspace-snapshot` | Reserved | Multi-repository workspace capture | `capturedAt`, `repositories` |

## Graph model in one view

The central product-realization path is:

```text
product
  ├── contains ───────────────> feature
  │                              └── contains ─────────────> requirement
  └── realizedBy <──────────── application
                                   ├── contains ────────────> component
                                   ├── owns ────────────────> bounded-context
                                   │                             ├── contains ───> application-interface
                                   │                             └── owns ──────> data-domain
                                   ├── exposes ─────────────> application-interface
                                   └── dependsOn ───────────> application

application-interface
  ├── publishes ───────────────> event-contract
  └── subscribesTo ────────────> event-contract
data-store ── persists ────────> data-domain
```

The graph is intentionally not a single containment tree:

- `contains` provides structural membership and navigation.
- `realizes` says which application realizes which product.
- `owns` gives the explicit one-owner boundary for contexts and data domains.
- `dependsOn` connects applications or internal components to their dependencies.
- `exposes`, `publishes`, and `subscribesTo` connect architecture and contracts. The
  installed `implements` policy remains the existing implementation-to-requirement/decision
  relation; it does not currently connect a component to an application interface.
- `persists` connects a physical/logical store to the governed meaning it stores.
- release and deployment edges form a separate delivery/placement subgraph.

## Common record identity

Every record is a closed immutable Vector record envelope. The schema definition for each
logical type includes the following top-level fields; `title`, `payload`, and
`metadata.timestamp` are required, while the navigation/context fields are optional unless
the individual record contract says otherwise:

| Field | Usage |
| --- | --- |
| `title` | Human-readable name for this record version. |
| `summary` | Optional concise navigation or role summary. |
| `content` | Optional durable human-readable context. |
| `tags` | Optional non-empty navigation labels. |
| `payload` | Closed logical-type-specific identity and lifecycle data. |
| `metadata.timestamp` | System-managed timestamp for the immutable record version. |

Relationships do not use informal names or embedded membership fields as substitutes for
record identity. Relationship endpoints are qualified immutable references containing the
namespace, logical ID, record ID, and version of the endpoint record. A relationship
definition is itself versioned policy metadata and is captured with the relationship
assertion by the generic relationship machinery.

### Exact product references

Consumers that require a product must resolve and carry an exact qualified record-version
reference with all of:

```json
{
  "namespace": "<namespace>",
  "logicalId": "<product-logical-id>",
  "recordId": "<immutable-product-record-id>",
  "version": 1
}
```

The resolved record must have `logicalType: "product"`. A `feature` record is not a
compatible product reference. Services and P9 consumers reject a feature-as-product
reference without mutating the candidate or persisted state. There is no compatibility
reader and no silent historical reclassification of feature records.

## Record vocabulary

### `product`

**Status:** `phase-1-enabled`.

**Meaning:** durable product identity and product boundary. A product is the stable
planning and realization boundary for an outcome, not a feature, release, deployment, or
repository.

**Required payload:**

- `kind`: `digital`, `service`, `platform`, `internal`, or `other`;
- `status`: `draft`, `active`, `deprecated`, or `retired`;
- `productBoundary`, containing:
  - intended users;
  - desired observable outcome;
  - v1 inclusions;
  - explicit exclusions;
  - accountable authority;
  - repository disposition.

`repositoryDisposition.state` is either `unbound` or `bound`. `unbound` supports
repository-free discovery; `bound` requires an exact repository reference and branch. A
repository binding does not turn the product into a repository, workflow target, release,
or deployment.

**Used by:**

- `product --contains--> feature` to place capabilities inside the product boundary;
- `application --realizes--> product` to connect software identity to the product it
  realizes;
- Phase 09 services and readiness paths that need an exact product reference;
- product-scoped planning and downstream traceability inputs.

**Not:** a `feature`, application, release, deployment, or implicit repository identity.

Source: [`sdlc-record-product.definition.json`](./schemas/definitions/records/sdlc-record-product.definition.json).

### `feature`

**Status:** `phase-1-enabled`.

**Meaning:** a product capability or product slice. `feature` remains a distinct existing
record family and is not reclassified as a product.

**Used by:**

- `product --contains--> feature` for product capability membership;
- `feature --contains--> requirement` for capability obligations;
- existing planning, decomposition, and traceability flows that operate on capability
  identity;
- exact feature references where a consumer explicitly expects a feature.

**Not:** the product boundary. A feature reference must not be supplied to an API or
service that requires `logicalType: "product"`.

The legacy optional `payload.productBoundary` field is retained only so historical
feature records remain readable. It is deprecated and non-authoritative; new aggregate
feature creation rejects it and requires an exact `product` reference instead. B0025
changes the product boundary; it does not rewrite feature history.

Source: [`sdlc-record-feature.definition.json`](./schemas/definitions/records/sdlc-record-feature.definition.json).

### `requirement`

**Status:** `phase-1-enabled`.

**Meaning:** a product or feature obligation. Requirements may express behavior,
constraints, quality, interface, security, compliance, or other durable obligations.

**Used by:**

- `feature --contains--> requirement`;
- existing `decomposes`, `implements`, `validates`, `references`, and evidence-oriented
  relationships;
- downstream planning, design, testing, and traceability contracts.

Requirements remain obligations rather than applications, interfaces, event contracts, or
evidence of implementation. A requirement can be connected to an implementation or test,
but that edge does not itself prove execution or acceptance.

Acceptance criteria and invariants remain nested under their owning requirement. Their
exact traceability identity is the owning requirement version plus the stable nested ID;
the current vocabulary does not create first-class criterion or invariant records.

Source: [`sdlc-record-requirement.definition.json`](./schemas/definitions/records/sdlc-record-requirement.definition.json).

### Aggregate membership and planning review scope

Aggregate feature creation uses `feature --contains--> requirement` for membership. The
`decomposes` predicate remains available for explicit obligation decomposition and is not
an alternate membership edge emitted by feature creation. A feature aggregate requires an
exact `product` reference and never treats a feature-level `productBoundary` as product
identity.

`reviewOf` is an immutable observation edge. Planning reviews may target `product`,
`feature`, `requirement`, `design-spec`, `planned-commit`, `test-case`, and `work-item`,
in addition to existing code-oriented targets (`code-artifact`, `change-request`, and
`code-snapshot`). Review observations do not approve, finalize, execute, or provide
evidence for their targets; finalization remains a separate authority-controlled action.

### `application`

**Status:** `phase-1-enabled`.

**Meaning:** independently identifiable software that realizes one or more products.
Application identity is independent of release, deployment, environment, and repository
binding.

**Required payload:**

- `kind`: `monolith`, `service`, `worker`, `platform`, or `other`;
- `status`: `planned`, `active`, `deprecated`, or `retired`;
- `topology`: `monolith`, `distributed-member`, or `standalone`;
- `owner`: accountable actor.

`repositoryRefs` are optional repository context and do not define application identity.
Deployment environment fields are intentionally rejected from the closed application
payload.

**Used by:**

- `application --realizes--> product`;
- `application --contains--> component`;
- `application --owns--> bounded-context`;
- `application --dependsOn--> application`;
- `application --exposes--> application-interface`.

An application may realize multiple products, and a product may be realized by multiple
applications. Cardinality is many-to-many for `realizes`.

Source: [`sdlc-record-application.definition.json`](./schemas/definitions/records/sdlc-record-application.definition.json).

### `component`

**Status:** `phase-1-enabled`.

**Meaning:** an application-internal part such as a module, service, package, library,
API, worker, or other cohesive implementation unit.

**Required payload:**

- `kind`: `library`, `service`, `module`, `package`, `api`, `worker`, or `other`;
- `identifier`: stable component identity within its owning application context;
- `status`: `planned`, `active`, `deprecated`, or `retired`.

Optional `version` is a component domain/release label, not a deployment identity.
Optional `owner` provides actor accountability; application membership remains a
relationship.

**Used by:**

- `application --contains--> component` for structural membership;
- `component --dependsOn--> component` or an external dependency;
- existing `consumes`, `implements`, `releaseContains`, and evidence relationships where
  their endpoint policy permits a component. The current `implements` target allowlist is
  `requirement` or `decision`, not `application-interface`.

**Not:** an application, release, deployment, or physical store.

Source: [`sdlc-record-component.definition.json`](./schemas/definitions/records/sdlc-record-component.definition.json).

### `bounded-context`

**Status:** `phase-1-enabled`.

**Meaning:** explicit domain boundary with stable identity, purpose, lifecycle, and
accountable owner. It gives a domain language and ownership boundary; it is not merely an
application label.

**Required payload:**

- `identifier`;
- `status`: `planned`, `active`, `deprecated`, or `retired`;
- `purpose`;
- `owner`.

Application membership and interface/data membership are relationships rather than open
payload fields.

**Used by:**

- `application --owns--> bounded-context` for application ownership;
- `bounded-context --contains--> application-interface` for interfaces in the domain
  boundary;
- `bounded-context --owns--> data-domain` for data ownership;
- optional structural traversal between the application and its domain-facing contracts.

One application can own multiple bounded contexts. A context can contain multiple
interfaces and own multiple data domains.

Source: [`sdlc-record-bounded-context.definition.json`](./schemas/definitions/records/sdlc-record-bounded-context.definition.json).

### `application-interface`

**Status:** `phase-1-enabled`.

**Meaning:** callable, query, command, file, stream, event, or other integration boundary
exposed by an application or bounded context. It describes the contract boundary, not a
deployed endpoint or credential.

**Required payload:**

- `identifier`;
- `kind`: `api`, `command`, `query`, `event`, `file`, `stream`, or `other`;
- `direction`: `inbound`, `outbound`, or `bidirectional`;
- `protocol` or exchange family;
- `status`: `planned`, `active`, `deprecated`, or `retired`;
- `owner`.

Optional `compatibility` declares `none`, backward, forward, bidirectional, or explicitly
versioned compatibility posture.

**Used by:**

- `application --exposes--> application-interface`;
- `bounded-context --contains--> application-interface`;
- `application-interface --publishes--> event-contract`;
- `application-interface --subscribesTo--> event-contract`.

The interface record does not contain credentials, deployment endpoint locations, broker
delivery facts, or runtime access authorization. Interface implementation is not inferred
from `contains` or `exposes`; a component-to-interface implementation predicate would need
an explicit future endpoint-policy amendment.

Source: [`sdlc-record-application-interface.definition.json`](./schemas/definitions/records/sdlc-record-application-interface.definition.json).

### `event-contract`

**Status:** `phase-1-enabled`.

**Meaning:** immutable/versioned schema and compatibility contract for an event or message.
It is a contract node, not an observed execution event or broker-delivery record.

**Required payload:**

- `identifier`: stable contract-family identity;
- `version`: semantic `major.minor.patch` version;
- `status`: `draft`, `active`, `deprecated`, or `retired`;
- `messageKind`: `event`, `notification`, `command`, `fact`, or `other`;
- `schemaFormat`: `json-schema`, `avro`, `protobuf`, `openapi`, or `other`;
- non-empty `schema` descriptor;
- `compatibility`: `none`, backward-compatible, forward-compatible,
  bidirectionally-compatible, or breaking;
- `owner`.

Optional `contentDigest` supports exact schema provenance and successor comparison.

**Used by:**

- `application-interface --publishes--> event-contract`;
- `application-interface --subscribesTo--> event-contract`;
- contract/version navigation and compatibility review.

The graph says that an interface publishes or subscribes to a contract. It does not say
that a broker delivered a message, that a consumer processed it, or that a compatibility
check passed at runtime.

Source: [`sdlc-record-event-contract.definition.json`](./schemas/definitions/records/sdlc-record-event-contract.definition.json).

### `data-domain`

**Status:** `phase-1-enabled`.

**Meaning:** governed business/data ownership domain. It defines meaning, classification,
lifecycle, and accountability independently of physical persistence.

**Required payload:**

- `identifier`;
- `kind`: `business`, `operational`, `analytical`, `reference`, `shared`, or `other`;
- `status`: `planned`, `active`, `deprecated`, or `retired`;
- `purpose`;
- `owner`.

Optional `classification` is `public`, `internal`, `confidential`, `restricted`, or
`unknown`.

**Used by:**

- `bounded-context --owns--> data-domain`;
- `data-store --persists--> data-domain`;
- data ownership, classification, and persistence traversal.

The data domain owns the business meaning and policy boundary. It does not identify a
database, bucket, stream, deployment environment, credentials, or connection.

Source: [`sdlc-record-data-domain.definition.json`](./schemas/definitions/records/sdlc-record-data-domain.definition.json).

### `data-store`

**Status:** `phase-1-enabled`.

**Meaning:** physical or logical persistence resource that may persist one or more data
domains.

**Required payload:**

- `identifier`;
- `kind`: `relational`, `document`, `key-value`, `graph`, `object`, `search`, `stream`,
  `file`, or `other`;
- `technology`;
- `status`: `planned`, `active`, `deprecated`, or `retired`;
- `owner`.

Credentials and connection secrets are excluded. Deployment placement is separate.

**Used by:**

- `data-store --persists--> data-domain`;
- persistence-resource navigation and storage ownership review.

`persists` does not grant data access, establish an authorization rule, or prove that the
store currently contains data.

Source: [`sdlc-record-data-store.definition.json`](./schemas/definitions/records/sdlc-record-data-store.definition.json).

### `release`

**Status:** `future-reserved`.

**Meaning:** versioned delivery artifact or release event. It packages exact implementation
inputs but is not application identity.

**Used by:**

- the reserved `releaseContains` asserted-manifest policy, when that future-reserved
  relationship is enabled; its intended endpoints are exact `component`, `build`,
  `code-snapshot`, or `external-dependency` versions;
- existing requirement/evidence and delivery traversal where allowed.

Release membership must not be replaced by `application --realizes--> product`.
The current `release` record and `releaseContains` relationship artifacts remain
future-reserved, so this section documents the boundary and intended usage rather than
claiming current delivery-runtime support.

Source: [`sdlc-record-release.definition.json`](./schemas/definitions/records/sdlc-record-release.definition.json).

### `deployment`

**Status:** `future-reserved`.

**Meaning:** environment-specific placement or execution observation. It describes where or
under what environment a delivery artifact was observed, not what the application is.

**Used by:**

- the reserved `deployedAs` asserted evidentiary edge, whose intended source is a code
  snapshot, workspace snapshot, build, or release and whose target is a deployment.

`deployment` is not an application topology value, application owner, product reference,
component identity, or data-store identity.

The current deployment record and `deployedAs` relationship artifacts remain
future-reserved in the module catalog; the boundary is documented so application identity
is not widened to absorb deployment fields.

Source: [`sdlc-record-deployment.definition.json`](./schemas/definitions/records/sdlc-record-deployment.definition.json).

### `build`

**Status:** `future-reserved`.

**Meaning:** a planned or observed build activity/result boundary. The payload requires a
`status` of `queued`, `running`, `succeeded`, `failed`, or `cancelled`, plus an `interval`
describing the build time span; optional `buildSystem` identifies the producing build
system. A build is not a source snapshot, release, deployment, or application.

**Intended graph usage:** the reserved `builtAs` relation is intended to connect a
`code-artifact`, `code-snapshot`, or `workspace-snapshot` to a build, and
`releaseContains` is intended to include exact builds in a release. Those relationships and
the build record are currently reserved and do not provide build execution support.

Source: [`sdlc-record-build.definition.json`](./schemas/definitions/records/sdlc-record-build.definition.json).

### `change-request`

**Status:** `phase-1-enabled`.

**Meaning:** a reported bug, feature request, improvement, risk, incident, or other change
driver. Required `kind` values are `bug`, `feature`, `improvement`, `risk`, `incident`, and
`other`; required `status` values are `open`, `triaged`, `accepted`, `rejected`,
`implemented`, and `closed`. Optional `severity`, `reporter`, and external references
provide prioritization and provenance.

**Used by:**

- `change-request --addresses--> requirement` or `feature`;
- `change-request --clarifiesBy<-- clarification-request` through the inverse of
  `clarifies`;
- `change-request --references-->` related repositories, artifacts, tests, or external
  references;
- planning and issue-resolution flows.

A change request reports a requested change; it is not itself a requirement, implementation,
review, or evidence of completion.

Source: [`sdlc-record-change-request.definition.json`](./schemas/definitions/records/sdlc-record-change-request.definition.json).

### `clarification-request`

**Status:** `phase-2-enabled`.

**Meaning:** a versioned bundle of stable questions raised for human or designated-authority
answering. Required fields are `status`, `requestedBy`, `intendedAnswerer`, `questions`,
`assumptions`, and `createdAt`; status is `open`, `partially-answered`, `answered`, or
`cancelled`.

Each question has a stable `questionId`, wording, rationale, required/optional state,
answer format, affected references, and blocked gates. Answers, when present, retain their
answering actor and time. Updating or answering creates a successor record version rather
than overwriting prior question/answer history.

**Used by:**

- `clarification-request --clarifies--> requirement`, `decision`, `work-item`,
  `change-request`, or `feature`;
- `clarification-request --resolvedBy--> decision`, `requirement`, or
  `external-reference`;
- workflow gate checks that inspect explicitly named blocked gates.

An answer is an attributed human/user statement, not automatically a decision, approval,
requirement, readiness result, or evidence. Open questions block only their declared gates.

Source: [`sdlc-record-clarification-request.definition.json`](./schemas/definitions/records/sdlc-record-clarification-request.definition.json).

### `code-artifact`

**Status:** `phase-1-enabled`.

**Meaning:** a repository-bound addressable implementation artifact. `kind` is one of
`file`, `symbol`, `module`, `service`, `api`, `generated-artifact`, `configuration`, or
`other`; `repository` is an exact repository reference; `locator` identifies the file,
symbol, path, or other stable location.

**Used by:**

- `code-artifact --implements--> requirement` or `decision`;
- `code-artifact --committedIn--> git-commit-projection`;
- `code-artifact --constrains-->` or `--references-->` allowed planning/source records;
- existing release/build/evidence vocabulary where endpoint policy permits it.

A locator is not a Git snapshot, commit, execution result, deployment, or proof that the
artifact currently exists. Snapshot and commit records provide immutable source scope.

Source: [`sdlc-record-code-artifact.definition.json`](./schemas/definitions/records/sdlc-record-code-artifact.definition.json).

### `code-snapshot`

**Status:** `phase-2-enabled`.

**Meaning:** an immutable capture of one repository's code and selected material inputs.
Required fields are `formatVersion`, `capturedAt`, exact `repository`, `canonicalDigest`,
`completeness`, and `components`; `dirtyState` distinguishes `clean` from `dirty`, and
`completeness` distinguishes `complete`, `partial`, and `unavailable` captures.

**Used by:**

- `code-snapshot --derivedFrom--> git-commit-projection` when an exact commit projection is
  available;
- `code-snapshot --builtAs--> build` through the future-reserved relation;
- `code-snapshot --deployedAs--> deployment` through the future-reserved evidentiary
  relation;
- `review`, execution, and evidence records that require an exact source scope.

A clean committed snapshot may bind to an exact commit projection. A dirty snapshot does not
acquire base-commit identity or proof scope merely because a repository has a current branch.

Source: [`sdlc-record-code-snapshot.definition.json`](./schemas/definitions/records/sdlc-record-code-snapshot.definition.json).

### `criterion-allocator`

**Status:** `phase-2-enabled`.

**Meaning:** durable product-scoped acceptance-criterion allocation state. It records the
allocator `kind`, exact `productScope`, `nextNumber`, `allocationPolicyVersion`,
`maxRetries`, and `allocations`.

The allocator provides monotonic, non-reused criterion identity under a declared policy.
It is not a requirement, acceptance decision, coverage result, or general-purpose sequence
generator. Criterion allocation is product-scoped and must preserve exact successor
provenance when requirement versions change.

Source: [`sdlc-record-criterion-allocator.definition.json`](./schemas/definitions/records/sdlc-record-criterion-allocator.definition.json).

### `criterion-correspondence`

**Status:** `phase-2-enabled`.

**Meaning:** an exact-version correspondence decision for criterion successors. Required
fields capture the correspondence `kind`, policy, rule, `disposition` (`retain` or
`replace`), previous and successor criterion references, authority, traceability, and
provenance.

It explains how a criterion survives or changes when an upstream requirement succeeds to a
new version. It is not itself requirement approval, test coverage, satisfaction evidence,
or a replacement criterion record.

Source: [`sdlc-record-criterion-correspondence.definition.json`](./schemas/definitions/records/sdlc-record-criterion-correspondence.definition.json).

### `decision`

**Status:** `phase-1-enabled`.

**Meaning:** an attributed product, architecture, process, security, technology, or other
decision. `status` is `proposed`, `accepted`, `rejected`, `superseded`, or `deprecated`;
optional `alternatives`, `consequences`, and `owner` retain the decision rationale and
accountability.

**Used by:**

- requirements and change requests through `constrains`, `clarifies`, `references`, and
  `supersedes` where endpoint policy permits;
- implementation artifacts/work items through `implements`;
- reviews, evidence, and execution results through `supports`, `contradicts`, or
  `justifiedBy` where the corresponding policy is available;
- architecture and Phase 09 design proposal workflows.

An accepted decision is not automatically a requirement, approval of code, execution
result, or evidence. Human authority and exact provenance remain separate concerns.

Source: [`sdlc-record-decision.definition.json`](./schemas/definitions/records/sdlc-record-decision.definition.json).

### `design-brief`

**Status:** `phase-6-enabled`.

**Meaning:** exact commit-scoped design exploration for one planned commit. Required fields
bind the brief to an exact `plannedCommit`, `repository`, and `baseSnapshot`, and provide
non-empty `findings` and `validationPlan`; `readiness` is optional.

The brief records relevant code, design choices, risks, and selected validation artifacts.
It is narrower than a product/system `design-spec` and requires repository and planned-commit
scope. It is not a code change, readiness approval, execution package, or execution proof.

Source: [`sdlc-record-design-brief.definition.json`](./schemas/definitions/records/sdlc-record-design-brief.definition.json).

### `design-spec`

**Status:** `phase-9-enabled`.

**Meaning:** a closed, proposal-only pre-commit product/system design representation. It
requires an exact product reference, bounded `designScope`, lifecycle, governing policy,
producer, finalization authority, source references, input digest, assumptions, exclusions,
unresolved issue references, and explicit `sectionApplicability`.

Optional sections cover concerns, actors, external systems, flows, components, data
entities, views, interfaces, state machines, quality scenarios, obligations, failures,
observability, traceability, system boundary, system-context proposal, and design-obligation
proposal.

`design-spec` is independent of a planned commit and repository. It does not exercise the
named finalization authority, approve itself, create evidence, dispatch work, or replace
the existing commit-scoped `design-brief`.

Source: [`sdlc-record-design-spec.definition.json`](./schemas/definitions/records/sdlc-record-design-spec.definition.json).

### `evidence`

**Status:** `phase-2-enabled`.

**Meaning:** an observed attestation, log, report, measurement, finding, or other evidence
envelope. Required fields are `kind`, `observedAt`, `source`, `issuer`, `mediaType`,
`artifact`, and `verification`; optional `scope` bounds what the evidence can support.

Verification states and evidence scope are explicit. An evidence record retains what was
observed and by whom; it does not become authoritative merely because it is persisted.

**Used by:**

- `evidence --supports--> requirement` or `decision`;
- `evidence --contradicts--> requirement` or `decision`;
- future-reserved `satisfies`, `causes`, and other asserted evidence relations;
- execution, review, traceability, and audit consumers.

Evidence must retain exact source/snapshot scope and authority. A model assertion or
structurally valid proposal is not evidence without an observed evidence path.

Source: [`sdlc-record-evidence.definition.json`](./schemas/definitions/records/sdlc-record-evidence.definition.json).

### `execution-package`

**Status:** `phase-6-enabled`.

**Meaning:** finalized planning-time execution input package. It binds an exact planned
commit, design brief, policy, input digest, instructions, validation checkpoints, stop
contract, and inference provenance.

It is the bounded handoff package consumed by an external runner or generic Workflow path.
It is not an execution attempt, lease, run result, evidence record, or permission to bypass
the runner's authority boundary.

Source: [`sdlc-record-execution-package.definition.json`](./schemas/definitions/records/sdlc-record-execution-package.definition.json).

### `execution-policy-profile`

**Status:** `phase-6-enabled`.

**Meaning:** versioned policy input for deterministic readiness and execution constraints.
It requires a policy ID, selection rule, minimum confidence, budgets, approval mode,
required artifacts, evaluator, and eligibility contract. `approvalMode` is either
`auto-eligible` or `human-approval-required`.

Evaluations cite the exact policy version. A role, profile ID, or confidence score does not
grant authority by itself; named actor authority and required durable observations remain
separate.

Source: [`sdlc-record-execution-policy-profile.definition.json`](./schemas/definitions/records/sdlc-record-execution-policy-profile.definition.json).

### `execution-result`

**Status:** `phase-2-enabled`.

**Meaning:** normalized outcome produced by an execution run. Required fields are `outcome`,
`observedAt`, `summary`, `coverage`, and `artifact`; outcome values are `passed`, `failed`,
`cancelled`, `inconclusive`, and `unsupported`, while coverage is `complete`, `partial`,
or `unknown`.

**Used by:**

- `execution-run --produces--> execution-result` through the asserted relation;
- `execution-result --supports--> requirement` or `decision` where the evidence policy
  permits;
- `execution-result --contradicts--> requirement` or `decision` where explicitly observed.

An execution result is not automatically requirement satisfaction, acceptance, review
approval, or a deployment success.

Source: [`sdlc-record-execution-result.definition.json`](./schemas/definitions/records/sdlc-record-execution-result.definition.json).

### `execution-run`

**Status:** `phase-2-enabled`.

**Meaning:** one caller-observed invocation of a test, build, lint, review, migration,
analysis, or other tool. Required fields are `kind`, `sourceAuthority`, `idempotencyKey`,
`invokedAt`, `runner`, `command`, and `completeness`; optional tool and artifact fields
describe the observed invocation.

The source authority plus idempotency key identify a canonical run input. A mismatched retry
is a conflict; a new invocation is another immutable observation. An execution run is not an
LLM session, durable agent state, Workflow lease, or proof of success.

Source: [`sdlc-record-execution-run.definition.json`](./schemas/definitions/records/sdlc-record-execution-run.definition.json).

### `external-dependency`

**Status:** `future-reserved`.

**Meaning:** an external package, service, or dependency identified by `ecosystem` and
`packageName`, with optional version constraint and source URL.

**Intended graph usage:** the reserved `consumes`, `dependsOn`, `compatibleWith`,
`releaseContains`, and `builtAs` policies may connect dependencies to components,
repositories, builds, or releases. The record and these policies are not currently selected
for runtime support.

Source: [`sdlc-record-external-dependency.definition.json`](./schemas/definitions/records/sdlc-record-external-dependency.definition.json).

### `external-reference`

**Status:** `phase-1-enabled`.

**Meaning:** an external-system identity stored as an exact reference object, such as a
ticket, pull request, CI run, issue, or authoritative external record. The required
`reference` uses an external system and external ID, with optional canonical URL and object
kind; `observedAt` records observation time when present.

**Used by:** `references`, `tracks`, `resolvedBy`, and other endpoint policies where an
external identity is needed. It is a reference/provenance node, not an imported external
record or proof that the external system accepted a change.

Source: [`sdlc-record-external-reference.definition.json`](./schemas/definitions/records/sdlc-record-external-reference.definition.json).

### `git-commit-projection`

**Status:** `phase-2-enabled`.

**Meaning:** immutable projection of an exact Git commit/tree and its parent/signature
state. Required fields include repository, object format (`sha1` or `sha256`), commit OID,
tree OID, parents, author, committer, committed time, and signature.

**Used by:**

- `code-snapshot --derivedFrom--> git-commit-projection`;
- `code-artifact` or `work-item --committedIn--> git-commit-projection`;
- future-reserved `ref-observation --branchedFrom--> git-commit-projection`.

A commit projection is not a mutable branch/tag pointer. Ref movement is represented by a
separate `ref-observation` and cannot replace an exact commit anchor.

Source: [`sdlc-record-git-commit-projection.definition.json`](./schemas/definitions/records/sdlc-record-git-commit-projection.definition.json).

### `interaction-profile`

**Status:** `phase-2-enabled`.

**Meaning:** presentation-only interaction preferences for one exact product/feature
context. It requires `kind`, exact `product`, `preferences`, `authority`, `sourceRefs`, and
`lifecycle`.

The profile controls interaction preferences and does not create readiness dependencies,
execution authority, an agent profile, or a product identity. It is distinct from P8
execution-agent profiles and from the product boundary itself.

Source: [`sdlc-record-interaction-profile.definition.json`](./schemas/definitions/records/sdlc-record-interaction-profile.definition.json).

### `planned-commit`

**Status:** `phase-6-enabled`.

**Meaning:** immutable planning boundary for one intended atomic implementation change,
review unit, and rollback boundary. Required inputs include parent work item, acceptance
criteria, planned tests, change boundary, predecessors, rollback boundary, exact repository,
branch, base snapshot, execution policy/package, readiness inputs, completion policy, and
update policy.

Lifecycle is `draft`, `planned`, `implemented`, `validated`, or `superseded`. Readiness is
not lifecycle status: readiness is an exact evaluator observation that may report
`auto-dispatch`, human-question, approval, more-design, stale, unverifiable, or blocked.

**Used by:** Phase 6 Workflow target/readiness providers and exact payload references from
the parent work item, requirements, tests, predecessor plans, repository, base snapshot,
policy, and execution package. The installed relationship endpoint policies do not make
`planned-commit` a target of `decomposes` or `constrains`; its planning links are explicit
fields in the closed record contract. It is not a commit projection, execution run, or
automatic dispatch command.

Source: [`sdlc-record-planned-commit.definition.json`](./schemas/definitions/records/sdlc-record-planned-commit.definition.json).

### `planning-issue`

**Status:** `phase-2-enabled`.

**Meaning:** one governed assumption, ambiguity, or contradiction associated with an exact
product or feature. Required fields include kind, state, materiality, statement, product,
owner, source refs, affected refs, and affected gates. `state` is `active`,
`review-required`, `expired`, `resolved`, `rejected`, or `superseded`; materiality is
`non-blocking` or `blocking`.

`assumption`, `ambiguity`, `contradiction`, `review`, and `provenance` carry the specialized
details. Blocking is explicit and gate-scoped; it is never inferred globally. No-risk-found
does not imply low risk.

Source: [`sdlc-record-planning-issue.definition.json`](./schemas/definitions/records/sdlc-record-planning-issue.definition.json).

### `ref-observation`

**Status:** `phase-2-enabled`.

**Meaning:** immutable observation that a mutable repository reference pointed to an OID at
a time. Required fields identify the repository, ref kind (`branch`, `tag`, `remote`,
`pull-request`, or `other`), ref name, target OID, observed time, source actor, movement,
and completeness.

Movement is `initial`, `advanced`, `rewound`, `unchanged`, or `unknown`; completeness is
`complete`, `partial`, or `unavailable`.

**Used by:** source-control observation and the future-reserved `branchedFrom` relation.
It is append-only observation history, not an immutable commit identity or snapshot scope.

Source: [`sdlc-record-ref-observation.definition.json`](./schemas/definitions/records/sdlc-record-ref-observation.definition.json).

### `repository`

**Status:** `phase-1-enabled`.

**Meaning:** canonical source repository identity. Required `canonicalUrl` and `objectFormat`
(`sha1`, `sha256`, or `other`) identify the repository and object-ID algorithm; optional
aliases, default branch, provider, and extensions provide context.

**Used by:** exact source scope for `code-artifact`, `code-snapshot`, `git-commit-projection`,
`ref-observation`, application repository context, and repository containment/dependency
relations.

A repository is not an application, branch, commit, deployment, or product boundary. Alias
reconciliation is separately represented by the reserved `repository-alias` vocabulary.

Source: [`sdlc-record-repository.definition.json`](./schemas/definitions/records/sdlc-record-repository.definition.json).

### `repository-alias`

**Status:** `future-reserved`.

**Meaning:** a candidate repository identity requiring explicit reconciliation. Required
`canonicalCandidate` references the candidate canonical repository/component/dependency and
`reconciliationStatus` is `unreviewed`, `confirmed-duplicate`, or `confirmed-distinct`;
optional alias URL and provider retain observed identity details.

An alias is never automatically merged, rewritten, or treated as the canonical repository.
The record and its audit/merge behavior remain reserved.

Source: [`sdlc-record-repository-alias.definition.json`](./schemas/definitions/records/sdlc-record-repository-alias.definition.json).

### `review`

**Status:** `phase-2-enabled`.

**Meaning:** an immutable review round over an exact scope/snapshot. Required fields are
`round`, `reviewer`, `reviewedAt`, `disposition`, and `completeness`; disposition is
`approved`, `changes-requested`, `commented`, or `inconclusive`, and completeness is
`complete`, `partial`, or `unavailable`.

Optional external identity, reviewed snapshot, and findings retain the review boundary.
Findings have stable identities and their later resolution does not mutate the prior review.

**Used by:** `review --reviewOf--> code-artifact`, `change-request`, or `code-snapshot`;
`review --validates--> requirement` or `decision`; `review --supports-->` or
`--contradicts-->` requirements and decisions where policy permits.

Review approval applies only to the reviewed scope and snapshot. It is not global approval,
execution evidence, deployment success, or permission to bypass a required human authority.

Source: [`sdlc-record-review.definition.json`](./schemas/definitions/records/sdlc-record-review.definition.json).

### `test-case`

**Status:** `phase-1-enabled`.

**Meaning:** a planned test procedure with required `kind`, `status`, and non-empty `steps`.
Kinds include unit, integration, system, acceptance, regression, performance, security,
manual, and other; automation is `manual`, `automated`, or `hybrid`.

Optional target scope, external references, and readiness describe intended execution
context. `test-case --validates--> requirement` or `decision` declares planned validation;
it does not prove that the test ran or passed.

Source: [`sdlc-record-test-case.definition.json`](./schemas/definitions/records/sdlc-record-test-case.definition.json).

### `traceability-map`

**Status:** `phase-7-enabled`.

**Meaning:** an immutable exact mapping tuple from a requirement-owned criterion or invariant
(`subject`) to an exact planned test and stable nested step (`test`) and a planned-commit
validation checkpoint (`checkpoint`). Optional `observed` retains an observed chain without
inferring applicability, sufficiency, or acceptance.

It is exact traceability materialization, not a coverage evaluator, test result, approval, or
acceptance authority. Current versions and stable nested IDs are required when successors
change.

Source: [`sdlc-record-traceability-map.definition.json`](./schemas/definitions/records/sdlc-record-traceability-map.definition.json).

### `work-item`

**Status:** `phase-1-enabled`.

**Meaning:** a scoped task, investigation, plan, milestone, or todo. Required `kind` and
`status` use `task`, `investigation`, `plan`, `milestone`, `todo` and `draft`, `open`,
`in-progress`, `blocked`, `completed`, or `cancelled`; optional priority, assignee,
estimate, and external references refine the work.

Parentage is not a payload field. Recursive work hierarchy uses `decomposes`; planned
implementation boundaries use `planned-commit`. A work item is not an execution run,
commit, review, or evidence result.

Source: [`sdlc-record-work-item.definition.json`](./schemas/definitions/records/sdlc-record-work-item.definition.json).

### `workspace-snapshot`

**Status:** `future-reserved`.

**Meaning:** an immutable multi-repository workspace capture with `capturedAt` and a
non-empty `repositories` collection. It is broader than a single-repository `code-snapshot`
and is intended to preserve a coordinated workspace cut.

The record and related build/deployment policies remain reserved. It does not provide
current workspace capture, deployment, or build support.

Source: [`sdlc-record-workspace-snapshot.definition.json`](./schemas/definitions/records/sdlc-record-workspace-snapshot.definition.json).

## Relationship vocabulary

Relationship notation in this document is `source --predicate--> target`. The table is the
complete 44-predicate SDLC relationship inventory. `direct` means the relationship is a
direct logical edge; `asserted` means the edge is an attributed assertion/evidence claim;
`materialized` means a derived graph edge. `many->many` and `many->one` are the policy
cardinalities. `acyclic: yes` is an explicit cycle prohibition, not a general graph-tree
claim.

| Predicate | Status | Inverse | Source endpoint types | Target endpoint types | Category | Family | Storage | Cardinality | Acyclic | Cross-namespace | Carry | Definition |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `addresses` | phase-1-enabled | `addressedBy` | change-request, work-item | requirement, feature | logical | traceability | direct | many->many | no | inherit | revalidate | [artifact](./schemas/definitions/relationships/sdlc-relationship-addresses.definition.json) |
| `branchedFrom` | future-reserved | `sourceForBranch` | ref-observation | git-commit-projection, ref-observation | evidentiary | source-control | asserted | many->many | no | inherit | never | [artifact](./schemas/definitions/relationships/sdlc-relationship-branched-from.definition.json) |
| `builtAs` | future-reserved | `buildOf` | code-snapshot, workspace-snapshot, code-artifact | build | logical | release | asserted | many->many | no | allow | never | [artifact](./schemas/definitions/relationships/sdlc-relationship-built-as.definition.json) |
| `causes` | future-reserved | `causedBy` | evidence, decision, execution-result | change-request, requirement, decision, execution-result | evidentiary | justification | asserted | many->many | no | inherit | never | [artifact](./schemas/definitions/relationships/sdlc-relationship-causes.definition.json) |
| `claimsToFulfill` | future-reserved | `claimedFulfilledBy` | work-item, code-artifact | requirement | logical | implementation | direct | many->many | no | inherit | revalidate | [artifact](./schemas/definitions/relationships/sdlc-relationship-claims-to-fulfill.definition.json) |
| `clarifies` | phase-2-enabled | `clarifiedBy` | clarification-request | requirement, decision, work-item, change-request, feature | logical | clarification | direct | many->many | no | inherit | revalidate | [artifact](./schemas/definitions/relationships/sdlc-relationship-clarifies.definition.json) |
| `committedIn` | phase-2-enabled | `containsChangeFor` | code-artifact, work-item | git-commit-projection | evidentiary | source-control | asserted | many->many | no | inherit | never | [artifact](./schemas/definitions/relationships/sdlc-relationship-committed-in.definition.json) |
| `compatibleWith` | future-reserved | `compatibleWith` | release, component, external-dependency | release, component, external-dependency | logical | dependency | direct | many->many | no | allow | revalidate | [artifact](./schemas/definitions/relationships/sdlc-relationship-compatible-with.definition.json) |
| `constrains` | phase-1-enabled | `constrainedBy` | requirement, decision | requirement, component, code-artifact, decision, repository, feature, change-request, work-item, test-case, external-reference, external-dependency, build, code-snapshot, deployment, evidence, execution-result, execution-run, git-commit-projection, ref-observation, release, review, workspace-snapshot, design-spec | logical | constraint | direct | many->many | no | inherit | revalidate | [artifact](./schemas/definitions/relationships/sdlc-relationship-constrains.definition.json) |
| `consumes` | future-reserved | `consumedBy` | component, repository | external-dependency, component | logical | dependency | direct | many->many | no | allow | revalidate | [artifact](./schemas/definitions/relationships/sdlc-relationship-consumes.definition.json) |
| `contains` | phase-1-enabled | `containedBy` | repository, feature, namespace, product, application, bounded-context | repository, feature, requirement, decision, change-request, work-item, code-artifact, test-case, external-reference, component, planning-issue, design-spec, bounded-context, application-interface | logical | structural | direct | many->many | no | inherit | untilInvalidated | [artifact](./schemas/definitions/relationships/sdlc-relationship-contains.definition.json) |
| `contradicts` | phase-2-enabled | `contradictedBy` | evidence, execution-result, review | requirement, decision | evidentiary | evidence | asserted | many->many | no | inherit | never | [artifact](./schemas/definitions/relationships/sdlc-relationship-contradicts.definition.json) |
| `contributesTo` | future-reserved | `influencedBy` | evidence, decision, work-item | requirement, decision, work-item | evidentiary | justification | asserted | many->many | no | inherit | never | [artifact](./schemas/definitions/relationships/sdlc-relationship-contributes-to.definition.json) |
| `decomposes` | phase-1-enabled | `componentOf` | feature, requirement, work-item | requirement, work-item | logical | structural | direct | many->many | yes | inherit | untilInvalidated | [artifact](./schemas/definitions/relationships/sdlc-relationship-decomposes.definition.json) |
| `dependsOn` | phase-1-enabled | `dependedOnBy` | component, code-artifact, repository, application | component, external-dependency, repository, application | logical | dependency | direct | many->many | no | inherit | revalidate | [artifact](./schemas/definitions/relationships/sdlc-relationship-depends-on.definition.json) |
| `deployedAs` | future-reserved | `deploys` | code-snapshot, workspace-snapshot, build, release | deployment | evidentiary | release | asserted | many->many | no | inherit | never | [artifact](./schemas/definitions/relationships/sdlc-relationship-deployed-as.definition.json) |
| `derivedFrom` | phase-2-enabled | `sourceOf` | code-artifact, code-snapshot, git-commit-projection, evidence, design-brief | code-artifact, git-commit-projection, evidence, design-spec | evidentiary | derivation | asserted | many->many | no | inherit | never | [artifact](./schemas/definitions/relationships/sdlc-relationship-derived-from.definition.json) |
| `evidencedBy` | phase-2-enabled | `evidenceFor` | relationship-assertion, requirement, decision | evidence, execution-result, review | evidentiary | evidence | asserted | many->many | no | inherit | never | [artifact](./schemas/definitions/relationships/sdlc-relationship-evidenced-by.definition.json) |
| `executedAgainst` | phase-2-enabled | `usedByExecution` | execution-run | code-snapshot, workspace-snapshot | evidentiary | execution | asserted | many->many | no | inherit | never | [artifact](./schemas/definitions/relationships/sdlc-relationship-executed-against.definition.json) |
| `executes` | phase-2-enabled | `executedBy` | execution-run | test-case | evidentiary | execution | asserted | many->many | no | inherit | never | [artifact](./schemas/definitions/relationships/sdlc-relationship-executes.definition.json) |
| `exposes` | phase-1-enabled | `exposedBy` | application | application-interface | logical | interface | direct | many->many | no | inherit | revalidate | [artifact](./schemas/definitions/relationships/sdlc-relationship-exposes.definition.json) |
| `implements` | phase-1-enabled | `implementedBy` | code-artifact, component, work-item | requirement, decision | logical | implementation | direct | many->many | no | inherit | revalidate | [artifact](./schemas/definitions/relationships/sdlc-relationship-implements.definition.json) |
| `invalidatedBy` | phase-2-enabled | `invalidates` | relationship-assertion, decision, requirement | evidence, execution-run, review | evidentiary | invalidation | asserted | many->many | no | inherit | never | [artifact](./schemas/definitions/relationships/sdlc-relationship-invalidated-by.definition.json) |
| `justifiedBy` | phase-2-enabled | `justifies` | decision, requirement | evidence, requirement, decision | evidentiary | justification | asserted | many->many | no | inherit | never | [artifact](./schemas/definitions/relationships/sdlc-relationship-justified-by.definition.json) |
| `mergedInto` | future-reserved | `receivedMergeFrom` | ref-observation | ref-observation, git-commit-projection | evidentiary | source-control | asserted | many->many | no | inherit | never | [artifact](./schemas/definitions/relationships/sdlc-relationship-merged-into.definition.json) |
| `modifies` | phase-2-enabled | `modifiedBy` | work-item, git-commit-projection, execution-run | code-artifact | logical | implementation | direct | many->many | no | inherit | revalidate | [artifact](./schemas/definitions/relationships/sdlc-relationship-modifies.definition.json) |
| `owns` | phase-1-enabled | `ownedBy` | application, bounded-context | bounded-context, data-domain | logical | ownership | direct | many->one | no | inherit | revalidate | [artifact](./schemas/definitions/relationships/sdlc-relationship-owns.definition.json) |
| `persists` | phase-1-enabled | `persistedIn` | data-store | data-domain | logical | persistence | direct | many->many | no | inherit | revalidate | [artifact](./schemas/definitions/relationships/sdlc-relationship-persists.definition.json) |
| `produces` | phase-2-enabled | `producedBy` | execution-run, work-item, build | code-artifact, execution-result, evidence, build | logical | implementation | asserted | many->many | no | inherit | never | [artifact](./schemas/definitions/relationships/sdlc-relationship-produces.definition.json) |
| `providedBy` | future-reserved | `provides` | component, external-dependency | repository, repository-alias | logical | dependency | direct | many->many | no | allow | revalidate | [artifact](./schemas/definitions/relationships/sdlc-relationship-provided-by.definition.json) |
| `publishes` | phase-1-enabled | `publishedBy` | application-interface | event-contract | logical | contract | direct | many->many | no | inherit | revalidate | [artifact](./schemas/definitions/relationships/sdlc-relationship-publishes.definition.json) |
| `realizes` | phase-1-enabled | `realizedBy` | application | product | logical | realization | direct | many->many | no | inherit | untilInvalidated | [artifact](./schemas/definitions/relationships/sdlc-relationship-realizes.definition.json) |
| `references` | phase-1-enabled | `referencedBy` | repository, feature, requirement, decision, change-request, work-item, code-artifact, test-case, external-reference | repository, feature, requirement, decision, change-request, work-item, code-artifact, test-case, external-reference | logical | association | direct | many->many | no | inherit | untilInvalidated | [artifact](./schemas/definitions/relationships/sdlc-relationship-references.definition.json) |
| `releaseContains` | future-reserved | `containedInRelease` | release | component, build, code-snapshot, external-dependency | logical | release | asserted | many->many | no | allow | never | [artifact](./schemas/definitions/relationships/sdlc-relationship-release-contains.definition.json) |
| `requires` | phase-1-enabled | `requiredBy` | requirement, work-item, component | requirement, component, external-dependency | logical | dependency | direct | many->many | no | inherit | revalidate | [artifact](./schemas/definitions/relationships/sdlc-relationship-requires.definition.json) |
| `resolvedBy` | phase-2-enabled | `resolves` | clarification-request | decision, requirement, external-reference | logical | clarification | direct | many->many | no | inherit | revalidate | [artifact](./schemas/definitions/relationships/sdlc-relationship-resolved-by.definition.json) |
| `reviewOf` | phase-2-enabled | `reviewedBy` | review | code-artifact, change-request, code-snapshot | evidentiary | review | asserted | many->many | no | inherit | never | [artifact](./schemas/definitions/relationships/sdlc-relationship-review-of.definition.json) |
| `satisfies` | future-reserved | `satisfiedBy` | component, release, evidence | requirement | evidentiary | evidence | asserted | many->many | no | inherit | never | [artifact](./schemas/definitions/relationships/sdlc-relationship-satisfies.definition.json) |
| `similarTo` | future-reserved | `similarTo` | repository, feature, requirement, decision, change-request, work-item, code-artifact, test-case | repository, feature, requirement, decision, change-request, work-item, code-artifact, test-case | logical | similarity | materialized | many->many | no | inherit | recompute | [artifact](./schemas/definitions/relationships/sdlc-relationship-similar-to.definition.json) |
| `subscribesTo` | phase-1-enabled | `subscribedBy` | application-interface | event-contract | logical | contract | direct | many->many | no | inherit | revalidate | [artifact](./schemas/definitions/relationships/sdlc-relationship-subscribes-to.definition.json) |
| `supersedes` | phase-2-enabled | `supersededBy` | requirement, decision, relationship-assertion | requirement, decision, relationship-assertion | evidentiary | supersession | asserted | many->many | yes | inherit | never | [artifact](./schemas/definitions/relationships/sdlc-relationship-supersedes.definition.json) |
| `supports` | phase-2-enabled | `supportedBy` | evidence, execution-result, review | requirement, decision | evidentiary | evidence | asserted | many->many | no | inherit | never | [artifact](./schemas/definitions/relationships/sdlc-relationship-supports.definition.json) |
| `tracks` | future-reserved | `trackedBy` | work-item, change-request | external-reference | logical | traceability | direct | many->many | no | inherit | untilInvalidated | [artifact](./schemas/definitions/relationships/sdlc-relationship-tracks.definition.json) |
| `validates` | phase-1-enabled | `validatedBy` | test-case, review | requirement, decision | logical | validation | direct | many->many | no | inherit | revalidate | [artifact](./schemas/definitions/relationships/sdlc-relationship-validates.definition.json) |

### Relationship usage rules

- `contains` is structural membership and navigation. It is not ownership; use `owns` for
  the application/context and context/data-domain one-owner boundaries.
- `realizes` connects application identity to product identity. It is not release,
  deployment, or implementation evidence.
- `implements`, `requires`, and `dependsOn` are logical implementation/dependency edges;
  they do not prove execution, authorization, or satisfaction.
- `evidencedBy`, `supports`, `contradicts`, `reviewOf`, `executedAgainst`, `executes`, and
  `produces` are asserted/evidentiary paths. They require exact observed scope and do not
  turn a plan or proposal into evidence.
- `publishes` and `subscribesTo` describe interface/contract intent. They do not prove broker
  delivery, ordering, retries, processing, or compatibility at runtime.
- `derivedFrom`, `committedIn`, `branchedFrom`, and `mergedInto` describe source provenance;
  mutable refs never replace exact commit/snapshot identity.
- `supersedes` is acyclic and asserted; it does not rewrite the superseded record.
- `similarTo` is materialized and recomputable; it is not authoritative identity or
  equivalence.
- Future-reserved predicates are documented vocabulary only and must not be presented as
  enabled runtime behavior.

`revisionOf` remains protected core-system immutable record-version lineage. It is not an
SDLC-authored relationship and must not be confused with `realizes`, `supersedes`, or
`decomposes`.

## Object graph patterns

### Monolith

A monolith is modeled as one application with internal components and, optionally, several
bounded contexts:

```text
product: meal-planner
└── realizedBy
    application: meal-planner-monolith
    ├── contains -> component: ordering-module
    ├── contains -> component: billing-module
    ├── contains -> bounded-context: ordering
    ├── owns -> bounded-context: ordering
    │              ├── contains -> application-interface: orders.create
    │              └── owns -> data-domain: orders
    ├── contains -> bounded-context: billing
    ├── owns -> bounded-context: billing
    │              └── owns -> data-domain: invoices
    └── exposes -> application-interface: public-api

data-store: monolith-primary-db
└── persists -> data-domain: orders
```

The components and contexts are internal structure. They do not become separate
applications merely because they have distinct identifiers or interfaces. A release may
later contain exact component versions, and a deployment may observe the release, but those
delivery edges remain separate.

### Distributed system

A distributed product has multiple independently identifiable applications:

```text
product: commerce-platform
├── realizedBy -> application: order-service
│                  ├── contains -> component: order-api
│                  ├── exposes -> application-interface: orders.events
│                  │                              └── publishes -> event-contract: orders.created@1.0.0
│                  └── owns -> bounded-context: ordering
│                                             └── owns -> data-domain: orders
├── realizedBy -> application: billing-service
│                  ├── dependsOn -> application: order-service
│                  ├── exposes -> application-interface: billing.events
│                  │                              └── subscribesTo -> event-contract: orders.created@1.0.0
│                  └── owns -> bounded-context: billing
│                                             └── owns -> data-domain: invoices
└── realizedBy -> application: catalog-service

data-store: orders-db
└── persists -> data-domain: orders
```

The `dependsOn` edge records an application dependency. The interface and event-contract
edges record the contract path used to describe communication. Neither edge proves network
connectivity, broker delivery, consumer processing, authorization, or deployment topology.

### Product capability and obligation path

Product intent remains connected to implementation without collapsing the node types:

```text
product
└── contains -> feature
                 └── contains -> requirement
                                  ├── implementedBy <- component/work-item/code-artifact
                                  └── validatedBy  <- test-case
```

The exact available endpoint policy for `implements`, `validates`, and evidentiary
relationships remains authoritative. A structural or implementation edge is not itself
execution evidence. In particular, the installed `implements` artifact does not authorize
`component -> application-interface` edges.

### Product discovery path

Product discovery preserves intent, obligations, decisions, questions, and explicit issues
as different record types:

```text
change-request --addresses--> feature
change-request --addresses--> requirement
product --contains--> feature
feature --contains--> requirement
requirement --constrains--> decision
clarification-request --clarifies--> requirement/decision/work-item
clarification-request --resolvedBy--> decision/requirement/external-reference
planning-issue.payload -> exact product/source/affected/gate references
```

`planning-issue` source/affected/product links are exact payload references rather than a
relationship edge; they are not a replacement for the general-purpose association
predicate. A clarification answer remains
an attributed input until a separate decision, requirement, or other durable record is
created or linked.

### Source and snapshot lineage path

Source control separates canonical repositories, mutable ref observations, immutable commit
projections, and captured snapshots:

```text
repository --contains--> code-artifact
ref-observation --branchedFrom--> git-commit-projection   [future-reserved]
code-snapshot --derivedFrom--> git-commit-projection
code-artifact --committedIn--> git-commit-projection
code-artifact/work-item --references--> external-reference
```

The `branchedFrom` edge is reserved, while `derivedFrom` and `committedIn` are Phase 2
asserted provenance policies. A branch or tag name never substitutes for the exact commit
projection or snapshot reference.

### Planning, execution, review, and evidence path

Planning and execution use exact payload references and asserted observations rather than
collapsing a plan into a run or result:

```text
work-item --decomposes--> work-item
planned-commit.payload -> exact work-item/requirement/test/repository/snapshot/policy refs
design-brief.payload -> exact planned-commit/repository/base-snapshot refs
execution-package.payload -> exact planned-commit/design-brief/policy refs
execution-run --executes--> test-case
execution-run --executedAgainst--> code-snapshot
execution-run --produces--> execution-result
execution-run --produces--> evidence
review --reviewOf--> code-artifact/change-request/code-snapshot
evidence --supports--> requirement/decision
```

The planned-commit, design-brief, and execution-package arrows are exact fields in closed
record payloads, not asserted relationship predicates in the current catalog. Execution,
review, and evidence edges remain observations/assertions with explicit scope; none grants
automatic acceptance or dispatch authority.

### Traceability path

Phase 7 materializes exact current-version mappings without creating a second evaluator:

```text
requirement.payload.acceptanceCriteria
  └── traceability-map.payload.subject
      ├── traceability-map.payload.test -> test-case + stable step
      └── traceability-map.payload.checkpoint -> planned-commit checkpoint
```

The optional observed chain is retained as provenance only. A traceability map is not a
passing test, coverage decision, requirement acceptance, or execution result.

### Delivery and placement path

Delivery is deliberately adjacent to, not inside, application identity:

```text
application --realizes--> product
component --releaseContains<-- release
release --deployedAs--> deployment
```

The direction of `releaseContains` is `release -> component`; the diagram's reverse-style
reading means “component is included in a release.” `deployedAs` is an asserted evidentiary
edge from a release/build/snapshot to a deployment. No release or deployment field belongs
inside the application identity payload.

## Cross-namespace and temporal usage

Each relationship definition declares its cross-namespace posture. B0025 edges use
`crossNamespace: "inherit"`: the effective namespace decision is inherited from the
resolved relationship policy rather than assumed from the predicate name. The domain
contract evaluator rejects an inherited cross-namespace edge when the effective policy is
deny and accepts it when the effective policy is allow.

Carry policy describes what must happen when exact endpoint versions or source facts change:

- `untilInvalidated`: retain the relationship until an explicit invalidation condition;
- `revalidate`: re-check the relationship against changed endpoint/policy inputs;
- `never`: do not carry an asserted delivery/evidence edge forward automatically.

The vocabulary does not define a module-private temporal store. Generic core record and
relationship services own immutable versioning, assertion identity, lifecycle transitions,
and projections. The module contributes declarative definitions, endpoint policies,
validators, fixtures, and tests.

## How to use the graph safely

When creating or consuming a graph:

1. Resolve every endpoint as an exact immutable qualified reference.
2. Confirm the resolved endpoint `logicalType` against the relationship allowlist.
3. Use `product` for product-boundary consumers and `feature` only for capability consumers.
4. Use `application` for independently identifiable software and `component` for its
   internal parts.
5. Use `owns` when the graph needs one-owner semantics; do not infer ownership from
   `contains`.
6. Use `application-interface` for the boundary and `event-contract` for the message
   schema/compatibility contract; do not encode broker delivery in either record.
7. Use `data-domain` for meaning/ownership and `data-store` for physical/logical
   persistence; connect them with `persists`.
8. Keep release and deployment nodes in their delivery/placement subgraph.
9. Treat registered relationship policies as declarative contracts until the corresponding
   runtime installation, transaction, persistence, and CLI evidence is available.
10. Preserve non-mutation on rejected endpoint, type, cardinality, namespace, or exact
    reference validation.

## Explicit non-claims

This vocabulary does **not** by itself provide:

- module-owned PostgreSQL DDL, migrations, tables, indexes, or private persistence;
- runtime enforcement of every registered relationship policy;
- application deployment orchestration or environment inventory;
- network/API authorization or authentication;
- event broker operation, delivery, ordering, retry, or consumer processing;
- data access authorization or proof that a store contains a domain's records;
- release/build execution or deployment success;
- requirement acceptance, test execution, coverage, or evidence authority;
- a compatibility reader that treats historical `feature` records as `product` records;
- implicit application identity derived from a release, deployment, environment, or
  repository.

For current validation boundaries, see the [B0025 closure review](../../.docs/current-task/review.md)
and [C15 validation step](../../.docs/bugfixes/B0025/steps/B0025-15-validation-and-closure.md).