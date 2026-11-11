# SDLC Module Implementation Plan

**Status:** Proposed implementation plan  
**Date:** 2026-07-28  
**Research basis:** [SDLC deep research report](./sdlc_deep_research.md)  
**Decision log:** [`.docs/decisions.md`](../../decisions.md), D4–D8

## 1. Objective

Add a trusted, loadable **domain module** capability to Vector. A domain module
provides record schemas, governed relationship definitions, domain validators, and
commands. The first reference module is `sdlc`; it implements the
artifact-centered property-graph alpha from the research report while preserving a
migration path to temporal assertions and federated graph operation.

The target architecture is a layered, bitemporal, federated state/event graph. The
first four delivery phases intentionally stop before retrieval optimization. The
invariants needed for that future architecture—logical/version identity, explicit
relationship governance, assertion compatibility, snapshot-scoped evidence, and
transactional validation—are established as early as possible.

## 2. Current repository state

### 2.1 Existing extension and command interfaces

`src/core/contracts/VdbCommandModule.ts` supplies the current command extension
contract:

```ts
interface VdbCommandModule<TInput = unknown, TResult = unknown> {
  readonly apiVersion: 1;
  readonly name: string;
  readonly command: string;
  readonly describe: string;
  readonly inputSchema?: Record<string, unknown>;
  readonly moduleSource?: 'builtin' | 'custom';
  readonly modulePath?: string;
  readonly supportsCommandFile: boolean;
  builder(yargs: Argv): Argv;
  parse(argv: unknown, context: VdbCommandContext): TInput | Promise<TInput>;
  run(input: TInput, context: VdbCommandContext): Promise<TResult>;
}
```

- `src/core/cli/customCommandLoader.ts` discovers `.command.*` files from
  `VDB_COMMAND_PATHS`.
- `src/cli/main.ts` discovers built-ins and custom command modules, then places them
  in `InMemoryCommandRegistry`.
- `src/core/cli/ContextFactory.ts` creates core services and injects them into
  `VdbCommandContext`.
- Command-file execution validates each command's normalized input schema before its
  `run()` method executes.

This is command extensibility only. It does not persist module identity, activate
schemas, govern relationships, or load modules required by existing persisted data.

### 2.2 Current record and relationship behavior

`RecordService` stores immutable record versions in `record_versions` behind stable
logical records. JSON Schema validation is resolved through `SchemaResolver` and
performed by `SchemaValidator`/Ajv. The built-in schema catalog is in
`src/core/schemas/defaultSchemas.ts` and is installed by `vector init`.

`RelationshipService` currently persists a direct row with:

```ts
interface RelationshipInput {
  category: 'logical' | 'evidentiary' | 'lineage';
  relationshipType: string;
  fromRefType: 'record' | 'version';
  fromRefId: string;
  toRefType: 'record' | 'version';
  toRefId: string;
  reason?: string;
  metadata?: Record<string, unknown>;
}
```

The `relate` command validates endpoint existence and protects system-managed
lineage, but it accepts free-form relationship types and is same-namespace. The
existing database transaction boundary is `StorageProvider.withTransaction`, whose
transaction handle exposes `query` and `execute`.

## 3. Architectural principles and non-negotiable requirements

1. **Core owns common graph mechanisms.** Relationship definitions, assertions,
   installed-module records, resolution, and generic enforcement live under
   `src/core/`; SDLC supplies only domain content and rules.
2. **Persisted module installations are runtime dependencies.** Startup loads every
   deduplicated active module recorded across namespaces, not merely modules named by
   the requested command.
3. **The core default relationship policy is permissive.** Omitted definition
   controls imply no validation. Generic `related`/`relatedTo` may connect any pair
   of records.
4. **Modules tighten named predicates only.** A missing SDLC definition cannot make
   unrelated records or generic relationships invalid.
5. **Authoritative relationship validation occurs after proposed writes but before
   commit.** Core and module validators inspect transaction-visible state; blocking
   violations roll back all related writes.
6. **Logical and version endpoint identity are both retained.** Every governed
   authored relationship records source/target logical IDs and exact source/target
   record-version IDs when known. Legacy uncertainty is represented, never guessed.
7. **Recursive work decomposition uses one type.**
   `work-item --decomposes--> work-item`; no `ChildWorkItem` type exists.
8. **Namespace scope is not graph isolation.** Cross-namespace relationships are
   explicit governed assertions with qualified endpoints; module installation is
   namespace configuration, not a prohibition on federation.
9. **Git remains authoritative.** Vector stores selected references/projections and
   exact code/workspace snapshots rather than a mutable duplicate Git graph.
10. **Core is domain-neutral.** Core understands only trusted module metadata,
    generic schemas/policy mechanics, command contributions, and validator/audit
    extension points. It must not switch on a module ID or domain type/predicate.
    A conforming module supplies its own vocabulary, schemas, commands, validators,
    and audit contributions; adding it requires no production core-code change.

## 4. Proposed core contracts

### 4.1 Domain modules and module loading

Proposed locations: `src/core/modules/`.

```ts
export interface VdbDomainModule {
  readonly apiVersion: 1;
  readonly id: string;                 // e.g. "sdlc"
  readonly version: string;            // module release version
  readonly describe: string;
  readonly commands: readonly VdbCommandModule[];
  readonly schemas: readonly ModuleSchemaDefinition[];
  readonly relationshipDefinitions: readonly RelationshipTypeDefinition[];
  readonly validators?: readonly DomainValidator[];
}

export interface InstalledModule {
  readonly moduleId: string;
  readonly moduleVersion: string;
  readonly sourceKind: 'local-path' | 'package';
  readonly sourceLocation: string;
  readonly entrypoint: string;
  readonly sourceIntegrity?: string;
  readonly installedInNamespace: string;
  readonly installedAt: string;
  readonly installedBy: string;
  readonly status: 'active' | 'disabled' | 'unavailable';
}
```

Phase 1 supports trusted local paths and package specifiers only. The resolver must
allow source locations only from configured trusted roots or configured package
resolution. Database contents must never cause arbitrary path/URL code execution.

### 4.2 Relationship definition and permissive fallback

Proposed locations: `src/core/relationships/`.

```ts
export interface EndpointTypeRule {
  /** Undefined = any logical record type is valid. */
  readonly allowedLogicalTypes?: readonly string[];
}

export interface RelationshipTypeDefinition {
  readonly logicalId: string;
  readonly predicate?: string;          // omitted only by a default definition
  readonly isDefault?: boolean;
  readonly category?: RelationshipCategory;
  readonly source?: EndpointTypeRule;   // omitted = unrestricted source
  readonly target?: EndpointTypeRule;   // omitted = unrestricted target
  readonly inversePredicate?: string;
  readonly cardinality?: CardinalityRule;
  readonly acyclic?: boolean;
  readonly required?: RequiredRelationshipRule;
  readonly crossNamespace?: 'allow' | 'deny' | 'inherit';
  readonly storageMode?: 'direct' | 'asserted' | 'materialized';
  readonly carryPolicy?: CarryPolicy;
}

export interface RelationshipDefinitionResolver {
  resolve(input: {
    namespace: string;
    predicate: string;
  }): Promise<ResolvedRelationshipDefinition>;
}
```

Resolution order: exact active namespace predicate → namespace default → core
default. Every optional field is independently permissive when absent. Therefore the
core default can represent unrestricted `related`/`relatedTo` behavior while SDLC
definitions govern only their named predicates.

### 4.3 Transaction-aware validation

The present `StorageProviderTx` is sufficient for SQL but services must be able to
use it without opening independent transactions. Add a transaction-aware unit of
work/facade rather than passing raw SQL around application code.

```ts
export interface DomainValidationTransaction {
  readonly tx: StorageProviderTx;
  getRecord(ref: QualifiedRecordRef): Promise<RecordVersion | null>;
  listRelationships(query: RelationshipQuery): Promise<Relationship[]>;
  listAssertions(query: AssertionQuery): Promise<RelationshipAssertion[]>;
}

export interface DomainValidator {
  readonly id: string;
  readonly moduleId: string;
  validateMutation(
    context: DomainValidationTransaction,
    mutation: ProposedMutation,
  ): Promise<DomainViolation[]>;
}
```

`DomainViolation` has severity `error` or `warning`. Errors abort/rollback. Warnings
are returned and exposed by audit commands. Required links block only at explicitly
defined lifecycle gates (`publish`, `complete`, `approve`) rather than during normal
draft creation/update.

### 4.4 Assertion compatibility

`relationship-assertion` is a core record type and schema. It is introduced early
so direct edges can migrate safely, but only consequential predicates use it in
Phase 2.

```ts
export interface RelationshipAssertion {
  readonly assertionId: string;
  readonly predicate: string;
  readonly category: RelationshipCategory;
  readonly source: QualifiedRecordVersionRef;
  readonly target: QualifiedRecordVersionRef;
  readonly definitionLogicalId: string;
  readonly definitionRecordId: string;
  readonly status: 'active' | 'closed' | 'superseded' | 'disputed';
  readonly reason?: string;
  readonly confidence?: number;
  readonly evidenceIds?: readonly string[];
  readonly snapshotId?: string;
}
```

## 5. Commands and request/response shapes

All command output uses the project envelope:

```json
{ "success": true, "action": "<name>", "result": {} }
```

Errors use `{ "success": false, "action": "<name>", "error": { "code", "message", "details?", "hint?" } }`.

### 5.1 Core `module` command family (Phase 1)

| Command | Normalized request | Result requirements |
|---|---|---|
| `vector module list` | `{ namespace?: string, status?: string }` | all persisted installs plus runtime load/availability state |
| `vector module show <module-id>` | `{ moduleId: string, namespace?: string }` | source/version/integrity, schemas, definitions, commands, status |
| `vector module install <module-id>` | `{ moduleId, namespace, source?, version?, entrypoint?, integrity? }` | installed/upgraded/unchanged schemas and definitions; installation ID |
| `vector module validate <module-id>` | `{ moduleId, namespace }` | compatibility, source accessibility, integrity, definition/schema validation |
| `vector module diagnose` | `{ namespace?: string }` | unavailable/duplicate/incompatible module details and repair guidance |

`module install` is explicit and transactional. Startup never installs/upgrades modules
implicitly.

### 5.2 SDLC command family

The first-party SDLC module contributes commands but routes all writes through core
services.

| Command | Initial normalized request | Result requirements |
|---|---|---|
| `vector sdlc add <type> <id>` | `{ logicalType, logicalId, title?, content?, payload?, namespace? }` | normal `RecordService` create result plus module/schema provenance |
| `vector sdlc relate <from> <predicate> <to>` | `{ from, predicate, to, reason?, metadata?, namespace? }` | direct relationship or assertion, endpoint versions, definition provenance, validation warnings |
| `vector sdlc audit` | `{ namespace?, rule?, strict?: boolean }` | structured violations, severity, affected IDs, proof/query details; strict returns failure on errors |
| `vector sdlc snapshot capture` (Phase 2) | `{ repository?, cwd?, includeDirty?: boolean, namespace? }` | immutable snapshot ID, repository revisions/digests, verification state |
| `vector sdlc run ingest` (Phase 2) | `{ snapshotId, testCaseId?, outcome, supports?, contradicts?, namespace? }` | run/result IDs and assertion IDs with applicability state |

Generic `vector add`, `vector update`, and `vector relate` stay valid. When their
types/predicates match active definitions, they receive identical core validation;
there is no unvalidated module-specific write path.

## 6. Phase 1 — Minimal useful topology

### Scope

Create the trusted module infrastructure, persistent installation/runtime loading,
core relationship governance, transactional validation foundation, and SDLC alpha
schemas/direct relationship catalog.

### Interfaces and storage changes

1. Add `VdbDomainModule`, `ModuleRegistry`, `ModuleLoader`,
   `ModuleInstallationService`, and trusted source resolver contracts.
2. Add only bootstrap-owned core schemas—`module-installation`,
   `relationship-type-definition`, and `relationship-assertion`—to
   `defaultSchemas.ts` / default schema installation. Module record schemas install
   exclusively from a loaded module's manifest/catalog.
3. Add migrations for persistent installed modules, active relationship-definition
   projection, relationship endpoint-version/provenance fields, and indexes.
4. Extend context factory/context with module registry, installation service,
   definition resolver, contract validator, and transaction-aware unit of work.
5. Update startup: open storage first, read installed modules across namespaces, load
   all required modules from trusted sources, then build commands/validators solely
   from generic core commands plus loaded module contributions—without an SDLC branch.
6. Update `RelationshipService` and `relate` to resolve definitions and record exact
   logical/version endpoint provenance. Preserve compatibility for generic direct
   relationships through the core fallback.

### SDLC schema and predicate baseline

Initial SDLC record types:

```text
repository, feature, requirement, decision, change-request, work-item,
code-artifact, test-case, execution-run, review, code-snapshot,
external-reference
```

Initial vocabulary:

```text
contains, decomposes, addresses, tracks, requires, dependsOn, constrains,
justifiedBy, implements, modifies, produces, validates, supports,
contradicts, executedAgainst, committedIn, revisionOf, supersedes
```

Important initial definitions:

- `work-item --decomposes--> work-item`: recursive, acyclic, parent to
  constituent; this is work breakdown.
- `contains`: generic container/parent to member; inverse label `containedBy`; not
  the main work-breakdown predicate.
- `supersedes`: replacement to superseded object; asserted later, acyclic.
- `test-case --validates--> requirement` and
  `code-artifact --implements--> requirement`: direct alpha links with exact endpoint
  version metadata.
- `related`/`relatedTo`: no SDLC definition required; accepted via core default.

### Phase 1 transactional data flows

**Module installation**

```text
module install → locate/verify trusted source → begin transaction
  → register/upgrade schemas
  → register/upgrade definitions and active projection
  → persist installation/source/version/integrity
  → run install validators → commit or rollback
```

**Relationship mutation**

```text
resolve logical records/current versions → preflight → begin transaction
  → write candidate edge and endpoint/provenance fields
  → run definition/core/module validators against tx-visible graph
  → commit or rollback
```

### Behavioral requirements and phase gate

- Same installed module version is idempotent; changes require an explicit upgrade.
- Unavailable active modules fail closed for governed reads/writes but are diagnosable.
- Declared endpoint lists, cardinality, and acyclic constraints block invalid writes;
  omitted fields do not constrain generic relationships.
- Legacy endpoint-version uncertainty is explicit, never inferred.
- SDLC audit reports missing required lifecycle relationships as warnings until a
  lifecycle gate is implemented.

**Gate:** a fixture module and the SDLC module load from persisted installation
metadata; schemas and definitions install atomically; request → requirement →
decision → work → artifact → test navigation works; invalid endpoint pairs and
decomposition cycles roll back fully.

## 7. Phase 2 — Traceability and evidence

### Scope

Introduce immutable execution/review/result evidence, clean/dirty code snapshots,
and canonical assertions for high-consequence relationships.

### Interfaces and data flow

Add `RelationshipAssertionService`, `CodeSnapshotService`, and
`EvidenceApplicabilityPolicy`. The following predicates become assertion-backed:

```text
justifiedBy, supports, contradicts, supersedes,
executedAgainst, committedIn
```

```text
snapshot capture → immutable CodeSnapshot (repository OIDs, dirty/config/toolchain digests)
run/review ingestion → immutable activity/result → asserted snapshot binding
  → asserted supports/contradicts links to exact record versions
  → transaction validation → materialized shortcut only if configured
```

### Requirements and gate

- A run/review has exact snapshot scope; branch names are not proof anchors.
- Test design (`validates`) is distinct from observed evidence (`supports` or
  `contradicts`).
- Reruns create new activity/result records; evidence never carries forward.
- Audit identifies unsupported requirements, stale/non-applicable evidence, work
  without identifiable output, and review invalidation after snapshot changes.

**Gate:** a fixture reconstructs a clean and dirty execution snapshot exactly and
cannot present its result as proof for an unrelated code/record version.

## 8. Phase 3 — Temporal correctness

### Scope

Implement assertion lifecycle, all carry-forward policies, bitemporal records and
assertions, historical queries, and rebuildable current projections.

### Interfaces and data flow

```ts
type CarryPolicy =
  | 'always'
  | 'untilInvalidated'
  | 'revalidate'
  | 'recompute'
  | 'never';

interface RelationshipLifecycleService {
  classifyForNewRecordVersion(input: VersionTransitionInput): Promise<RelationshipTransitionPlan>;
  applyTransition(plan: RelationshipTransitionPlan): Promise<RelationshipTransitionResult>;
}
```

```text
record update → build successor version + transition plan → begin transaction
  → write successor version
  → close/retain/create/pending-revalidate/recompute assertions by policy
  → update direct current projections + watermark
  → validate proposed temporal graph → commit or rollback
```

### Requirements and gate

- No relationship is copied simply because a version changed.
- Evidence, execution, review, and snapshot bindings always use `never` carry.
- Add `validFrom`, `validTo`, `txFrom`, and `txTo`; migrations seed transaction time
  from existing creation timestamps and label unknown valid time honestly.
- Add `--valid-at`, `--recorded-at`, relationship diff, assertion close/supersede/
  correct, projection rebuild, and projection verification.
- Historical assertions retain original version endpoints; corrections append rather
  than overwrite prior recorded belief.

**Gate:** bitemporal gold fixtures, concurrent version evolution, projection lag, and
rebuild tests pass; forensic reads can bypass a stale materialized edge.

## 9. Phase 4 — Cross-repository operation

### Scope

Provide explicit cross-namespace assertions, workspace snapshots, shared-library
impact behavior, and authorization-ready traversal without making namespace
installation equal to namespace isolation.

### Interfaces and data flow

```ts
interface QualifiedLogicalRef {
  readonly namespace: string;
  readonly logicalId: string;
  readonly versionId?: string;
}

interface CrossNamespacePolicy {
  canCreate(input: CrossNamespaceRelationshipInput): Promise<PolicyDecision>;
  canTraverse(input: TraversalAuthorizationInput): Promise<PolicyDecision>;
}
```

```text
qualified endpoints → load/resolve both namespace module policies
  → definition permits cross-namespace pair → begin transaction
  → create source/integration-owned canonical assertion with qualified endpoints
  → validate applicable modules → commit
```

### Requirements and gate

- A public cross-namespace reference always includes namespace identity; bare IDs are
  local-only shorthand.
- Cross-namespace links are assertions with explicit authority and provenance, not
  incidental local direct edges.
- Both endpoint namespaces' applicable modules are loaded and validate the proposed
  link. The governing definition declares whether cross-namespace use is allowed.
- `WorkspaceSnapshot` binds immutable revisions/digests for every participating
  repository plus dirty/configuration/toolchain data.
- Authorization later restricts existence/type/title disclosure before any graph or
  semantic expansion. Unavailable namespaces return structured partial/unknown
  status—not false absence.

**Gate:** cross-repository shared-library impact, multi-repository proof
applicability, namespace collision, access-denied, and unavailable-namespace
fixtures behave deterministically without information leakage.

## 10. Testing and documentation requirements

For every phase, follow `.cline/skills/unit-testing/SKILL.md` and existing repository
practice:

1. Unit-test services before command behavior: success, invalid input, error mapping,
   transaction rollback/non-persistence, and state preservation.
2. Unit-test each command-family route and help surface, including `module` and
   `sdlc` nested commands.
3. Add Postgres integration fixtures for migrations, constraints, concurrent writers,
   endpoint version resolution, assertion/projection consistency, and later temporal
   scopes.
4. Create `scripts/test/sdlc_module_test.js`, add an npm script, and run it with
   `--strict`. It must show commands, raw output, structured assertions, positive and
   negative controls, and post-rejection persistence checks.
5. Maintain a three-repository SDLC gold dataset for phased tests: service, UI, and
   shared library, including recursive work, supersession, dirty snapshots, evidence,
   and cross-namespace dependency fixtures.

## 11. Deferred after Phase 4

- relationship-aware derived retrieval documents and their invalidation watermarks;
- semantic seed search + bounded graph expansion + learned/rebenchmarked ranking;
- RDF/PROV export or ontology-first storage;
- remote/untrusted module registries and sandboxing;
- full Git object mirroring, exhaustive symbol/call graph ingestion, and raw log
  ingestion;
- automatic causal assertion without review.

Phase 5 may introduce retrieval optimization only after Phase 1–4 graph semantics,
evidence scope, temporal correctness, and federation behavior are proven.

## SDLC cleanup — bring strict feature audits to the evidence policy

**Status:** Planned cleanup. The audit requirements in
`.cline/skills/unit-testing/SKILL.md` now require a named invariant catalog, stable
evidence step IDs, raw operation evidence, required-evidence-to-invariant mapping,
final `PASS`/`FAIL` step plus `PROVEN`/`NOT PROVEN` invariant summaries, explicit
scope/non-goals, rejected-write state proof, and fixture teardown proof where state is
created. The following repository audits predate some or all of those requirements.

### Acceptance criteria for every updated audit

- Each invariant has a stable ID, concise description, `requiredEvidence` IDs,
  collected/contributing evidence, and computed proof state.
- Every named step prints its purpose, user command and actual invocation (when it
  invokes the CLI), raw stdout/stderr, expected/actual exit, and named checks.
- Strict output ends with a step summary and an evidence-ID-bearing invariant summary;
  a missing/failed required step produces `NOT PROVEN` and non-zero strict exit.
- The audit declares its positive scope and material non-goals. Each non-goal remains
  linked to its owning implementation/audit task rather than disappearing from plans.
- Stateful audits prove a read-after-rejection invariant, explicit teardown, and final
  fixture absence. Best-effort interruption cleanup cannot conceal evidence failure.

### Tier 1 — substantial evidence-model rewrites

- [ ] **`scripts/test/module_contracts_test.js`** — replace the aggregate Vitest
  wrapper as the sole proof with named, independently evidenced contract steps. Map
  fixture provenance, public-barrel portability, identity determinism/completeness,
  idempotence, each conflict control, source-ID mismatch, and composition to stable
  `B*`/`N*` evidence IDs. Retain its contract-only source-loading/persistence/routing
  non-goals and their Phase 1 todo ownership.
- [ ] **`scripts/test/sdlc_domain_contract_test.js`** — expose named domain-scenario
  evidence rather than declaring all listed SDLC invariants proven from a single test
  process exit. Print the static/pre-runtime scope and link all unimplemented runtime
  installation, persistence, routing, and enforcement behavior to its owning phase
  tasks.
- [ ] **`scripts/test/definition_artifacts_test.js`** — turn production auditor and
  generated-catalog-currentness into separate named steps; map report fields/checks to
  every artifact invariant; always print command/stdout/stderr for both; and report
  per-invariant proof instead of one global `PROVEN` result. Declare its pre-load
  static-validation scope and later installer/runtime non-goals.
- [ ] **`scripts/test/advanced_features_test.js`** — add invariant descriptions,
  step titles/purposes, process-invocation output, explicit scope/non-goals, and named
  fixture teardown/absence evidence. Add a follow-up state/control proof after the
  invalid command-file rejection, and distinguish existing `VDB_COMMAND_PATHS`
  custom-command behavior from the planned trusted domain-module runtime.

### Tier 2 — normalize strong stateful audits

- [ ] **`scripts/test/concurrent_writer_test.js`** — replace boolean invariants with
  described required-evidence objects; include actual invocations for normal and
  concurrent operations; give race/state steps explicit proof links; print
  contributing IDs; and state the PostgreSQL-concurrency scope/non-goals.
- [ ] **`scripts/test/default_schemas_test.js`** — convert invariant booleans to
  described evidence requirements, declare scope/non-goals, and add a
  `FIXTURES_ARE_TORN_DOWN` invariant with a final `T*` namespace-absence check (it
  currently deletes the namespace but does not audit its absence).
- [ ] **`scripts/test/namespace_test.js`** — convert to described evidence
  requirements; declare scope/non-goals; and prove teardown/absence of **both**
  generated namespaces explicitly. Current registered cleanup handles both but the
  normal audit teardown only proves the second namespace.
- [ ] **`scripts/test/relationships_explain_test.js`** — add invariant descriptions,
  explicit `requiredEvidence`, contributing IDs in the final summary, and
  scope/non-goals. Route the manually recorded concurrent `B9b` result through the
  shared step/evidence path.
- [ ] **`scripts/test/lineage_test.js`** — add described invariant/evidence objects,
  actual process-invocation output, contributing evidence IDs, and scope/non-goals.
  Preserve the existing strong rejected-lineage-write plus graph-read proof.
- [ ] **`scripts/test/semantic_search_test.js`** — add described invariant/evidence
  objects, scope/non-goals, contributing IDs, and named evidence for embedding-stub
  startup/shutdown and temporary-directory teardown in addition to namespace cleanup.

### Tier 3 — targeted normalization of near-compliant audits

- [ ] **`scripts/test/schema_test.js`** — retain its mature evidence collection, but
  make `requiredEvidence` explicit rather than relying on manual `.proven`
  assignment; show required/contributing IDs in the final summary; state
  scope/non-goals; and represent teardown/absence in the evidence graph.
- [ ] **`scripts/test/doctor_test.js`** — retain its described requirements and add
  collected evidence/contributing IDs to final proof lines plus explicit scope and
  non-goals. No teardown is required because the audit is read-only and already proves
  the synthetic missing namespace remains absent.
- [ ] **`scripts/test/command_introspection_test.js`** — add invariant descriptions,
  step titles/purposes, collected evidence IDs, and scope/non-goals. Add a
  read-after-rejection state check only if registry mutation is a meaningful possible
  failure mode for the command family.

### Aggregate audit runner

- [ ] **`scripts/test_all.js`** — retain it as an orchestration utility rather than a
  global feature-proof producer. After child audits are normalized, label its output
  as aggregate orchestration and report child scripts as run/skipped/failed; do not
  synthesize global invariant `PROVEN` claims.

**Execution order:** complete Tier 1 first (highest risk of overclaim), then Tier 2
(starting with namespace/default-schema teardown gaps), then Tier 3. Consider a shared
audit helper only after one or two Tier 1 conversions validate a clear API; preserve
the readable, feature-specific evidence of asynchronous/concurrent scripts.
