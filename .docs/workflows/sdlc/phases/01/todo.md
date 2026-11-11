# Phase 1 — Implementation Todo

**Status:** All Phase 01 implementation, audit, and phase-gate rows are complete.
**Parent:** [Phase 1 overview](./README.md) · [SDLC plan](../../plan.md) · [research roadmap](../../sdlc_deep_research.md#181-phase-1-minimal-useful-topology)
**Decisions:** [D4–D8](../../../../decisions.md)

This checklist converts the Phase 1 design documents into concrete Node.js/
TypeScript, PostgreSQL, CLI, schema, and audit deliverables. It preserves the
research report's Phase 1 objective: useful **current-state** navigation with stable
logical/version identity and a clean path to exact history—without prematurely
implementing Phase 2 evidence, Phase 3 bitemporality, or Phase 4 federation.

## Completion definition

Phase 1 is complete only after all **blocking** and **required** items below are
done, the strict feature audit passes, and existing quality gates remain green.

- **Blocking** — required before any governed module data can be persisted.
- **Required** — required for the Phase 1 public/operational contract.
- **Deferred** — intentionally specified but not implemented in Phase 1.

## 0. Decision closure and artifact completion

- [x] **Blocking — define a canonical relationship catalog** in
  `relationship-catalog.md` before implementing validators or SDLC policy fixtures.
  For each core and SDLC predicate, record: logical ID, canonical direction, inverse
  label, category, allowed source/target logical types (or unrestricted), cardinality,
  acyclic behavior, Phase 1 storage mode, cross-namespace posture, lint behavior,
  Phase 3 carry policy, and owner module. Include unrestricted core `related` and/or
  `relatedTo` as the explicit fallback example.
- [x] **Blocking — define an audit matrix** in [audit-matrix.md](./audit-matrix.md). Every rule has a stable ID, owner, inputs/query basis, severity, blocking-vs-audit timing, result shape, and evidence/status; it covers module availability/integrity, definition resolution/provenance, legacy uncertainty, endpoint/category/cardinality/cycle/duplicate checks, unregistered and generic relations, and required-link warnings.
- [x] **Required — resolve Phase 1 default-policy ownership.** The core fallback is
  a protected, versioned `relationship-type-definition` record in `default`, seeded
  and projected only by verified core bootstrap (not an unversioned code fallback).
  [Relationship catalog ownership](./relationship-catalog.md#core-default-policy-ownership)
  defines controlled core upgrades, namespace-default boundaries, immutability, and
  operator-visible source/origin fields.
- [x] **Required — resolve module-version conflict policy.**
  [Runtime identity policy](./interfaces.md#module-runtime-identity-and-conflict-policy)
  permits only one complete active executable identity per module ID across all
  namespaces. Identity differences fail closed as `MODULE_CONFLICT`, with stable
  diagnostics and no load-order selection. Identical installations dedupe; upgrades
  and rollbacks are explicit, compatibility-checked, all-namespace atomic operations.
- [x] **Required — define dry-run semantics once.**
  [Dry-run protocol](./commands.md#dry-run-protocol) adopts deterministic **pure
  planning**, not rollback transactions: validated mutation/install plans contain no
  durable write, ID reservation, clock value, or external effect. Generic commands
  and module facades share the planner; execution revalidates transactionally.
- [x] **Required — reconcile the relationship category model.**
  [Two-axis classification](./relationship-catalog.md#relationship-category-and-semantic-family-decision)
  preserves core `logical | evidentiary | lineage` as lifecycle/authority category;
  opaque module-owned `semanticFamily` in `relationship-type-definition` represents
  structural/dependency/constraint/validation/implementation meaning. Legacy families
  are never inferred, and semantic family cannot weaken protected system lineage.
- [x] **Required — close system-managed lineage semantics.**
  [`revisionOf` canonical lineage mapping](./relationship-catalog.md#revisionof-is-the-canonical-lineage-mapping)
  makes it the protected core-system immediate version-ancestry predicate (newer
  version → predecessor); `hasRevision` is inverse read-only. Proven system legacy
  `previous-version` rows map as read-compatible aliases without raw rewrite; all
  public/module/import lineage mutation paths remain prohibited.

## 1. Core TypeScript contracts and error surface

- [x] **Blocking — add `src/core/modules/` contracts:** `VdbDomainModule`,
  `ModuleSchemaDefinition`, `LoadedModule`, `LoadedModuleSource`, `InstalledModule`,
  source kind/status enums, module source verifier, registry, loader, and
  installation-service interfaces now live in `src/core/modules/` and are re-exported
  through `src/core/contracts/index.ts`. The contract-only in-memory registry rejects
  conflicts without replacing state; focused public-barrel tests cover identity,
  source/status, generic module contributions, and interface composition. Trusted
  loading and persistence remain explicitly tracked below.
- [x] **Blocking — complete `src/core/relationships/` contracts.** Domain-neutral,
  public-barrel contracts now include qualified logical/version refs; structured policy
  resolution traces; pure relationship-definition validation; endpoint, cardinality,
  required-link, storage, namespace, carry, and protected-lineage policy; explicit
  query scope and logical/version endpoint matching; typed assertion-read placeholders;
  discriminated record/relationship mutation candidates; transaction read-view factory;
  stable violations; canonical generic validator input; and deterministic module
  validator selection/result contracts. Module contributions now use the same typed
  `RelationshipTypeDefinition` and `DomainValidator` contracts. Focused relationship
  and module contract tests cover the boundary. Concrete resolver, validator,
  repository, migration, and command integration remain separately tracked.
- [x] **Blocking — define stable DTOs and ID rules.** `src/core/contracts/stableIds.ts`
  defines stable logical IDs for
  core schemas, installed-module records, definition records, module IDs, predicate
  keys, projection rows, and audit rule IDs. `interfaces.md#stable-dto-and-id-rules`
  records durable tuple identity and forbids deriving it from a filesystem path or
  mutable module display name.
- [x] **Required — add typed domain/module errors** (`ModuleUnavailableError`,
  `ModuleSourceRejectedError`, `ModuleIntegrityError`, `ModuleConflictError`,
  `RelationshipContractError`, `DomainValidationError`) with structured `details`.
  Public DTOs/classes now live in the core contracts barrel; registry/install and
  relationship-contract paths produce structured failures. Public envelope error-code
  mapping remains the explicitly separate next task.
- [x] **Required — extend `VdbErrorCode` and `DefaultErrorMapper`.** Added explicit
  module/definition/contract error codes (including `MODULE_UNAVAILABLE` proposed in
  `commands.md`), human messages, and error-mapping unit tests; typed policy failures
  map by class/details rather than string matching. `npm run audit:module-runtime`
  provides named strict CLI evidence for `MODULE_UNAVAILABLE`. The separately tracked
  persisted-runtime conflict proof immediately after two-stage startup owns
  `MODULE_CONFLICT`; contract-only registry tests do not claim that envelope proof.
- [x] **Required — extend `VdbCommandContext` and `ContextFactory`.** The context
  exposes module registry/installation, definition resolution, contract validation,
  domain validation, and governed mutation services. `ContextFactoryOptions` injects
  each seam (and an optional mutation facade) while defaults compose consistently from
  an injected registry; focused factory tests prove supplied instances remain intact
  without changing existing partial command-test contexts.
- [x] **Required — document public-vs-internal APIs.** `interfaces.md` now defines
  the normative command/module, façade, coordinator, validator, and storage boundary:
  public lifecycle methods may open one unit of work; `@internal`
  transaction-aware methods/repositories are for core compound writes only; validators
  are read-only; commands/modules cannot use SQL or PostgreSQL repositories. The
  later transaction-aware unit-of-work task owns the remaining lifecycle refactor.

## 2. Two-stage bootstrap and trusted module loading

- [x] **Blocking — extend resolved configuration** (`configTypes.ts`, resolver,
  config docs/tests) with trusted local module roots, allowed package resolution, and
  integrity policy. Secure defaults authorize no roots/packages and require integrity;
  roots normalize/dedupe relative to `cwd`, strict environment booleans cannot silently
  loosen policy, and database source values remain non-authorizing provenance. Resolver
  unit tests and named `audit:module-runtime` policy evidence prove the configuration
  contract only; source resolution/import remains separately tracked below.
- [x] **Blocking — implement trusted source resolution.** `NodeModuleSourceVerifier`
  canonicalizes real paths and trusted-root containment, rejects traversal/symlink
  escapes, validates bare package specifiers, resolves required relative entrypoints,
  and calculates/checks deterministic tree `sha256` integrity before import.
  `NodeModuleLoader` imports only verified ESM sources and validates the exported
  manifest identity/ownership. Named strict module-runtime evidence S1–S6 proves root,
  escape, package-policy, integrity, ESM-import, and invalid-manifest controls.
- [x] **Blocking — redesign CLI startup into bootstrap and full registry stages.**
  `src/cli/main.ts` must: resolve config; create minimal storage; migrate; read active
  installations across namespaces; load/verify their modules; merge bootstrap and
  installed module commands; then build yargs and dispatch. `startCliRuntime` now owns
  the shared context, migration, active-row lookup, verification/import, registry
  composition, and exactly-once closure; adapters reuse the assembled context. Focused
  tests prove ordering, inactive-row exclusion, and failure closure. Strict CLI audit
  evidence shows a persisted active installation reloads before governed routing.
  `startCliRuntime` now owns the shared context,
  ordered migration/all-namespace active lookup, typed identity dedupe/conflict gate,
  verification/import, collision-rejecting composition, and idempotent closure;
  adapters borrow its context. Focused startup/loader tests cover ordering, inactive
  exclusion, identity mismatch/non-import, conflict-before-load, collision rejection,
  and failure closure. `npm run audit:module-runtime` B3/B4/N3/T1 proves a fresh CLI
  process routes a persisted trusted module and rejects a bad digest before import.
- [x] **Required — prove the persisted-runtime `MODULE_CONFLICT` envelope.** After
  the preceding two-stage startup implementation reads and verifies active
  installations, create incompatible active identities for one module ID in separate
  namespaces and invoke a fresh CLI process. The strict module-runtime audit must
  prove deterministic `MODULE_CONFLICT` JSON details (module ID, namespace-sorted
  identities, conflicting fields, repair hint), no load-order winner, rejected
  governed routing, teardown, and final fixture absence. This task owns the deferred
  conflict evidence; contract-only registry tests are insufficient. `npm run
  audit:module-runtime` C1/N4/T2 now creates reverse-inserted incompatible active
  rows in two generated namespaces, invokes a fresh CLI process, proves the exact
  `MODULE_CONFLICT` JSON module ID, namespace-sorted identity set, stable field diff,
  repair guidance, no import/routed winner, and final fixture absence. Focused unit
  tests additionally prove the DTO is identical when the input row order is reversed.
- [x] **Required — maintain emergency commands when modules cannot load.** After a
  failed full runtime activation, only exact built-in `init`, `doctor`, `module list`,
  and `module diagnose` invocations use a core-only fallback registry; it imports no
  persisted module or custom command. `doctor` reports `checks.moduleRuntime`, list and
  diagnose return sorted persisted/runtime diagnostics, and every other invocation
  (including governed commands, `module install`, and command files) preserves the
  original actionable `MODULE_*` error. `npm run audit:module-runtime` E1–E4/N5/T2
  proves fresh-process recovery, no import, fail-closed routing, and teardown. Command
  file recovery remains explicitly deferred to the next item.
- [x] **Required — integrate the command-file runner with the same bootstrap
  registry.** `main.ts` now passes the assembled process runtime context and registry
  to `runCommandFiles`; the runner overlays only per-entry namespace/dry-run/JSON mode
  and never creates/closes a replacement context. It retains normalized input schema
  validation, uses the identical loaded command/module/definition services as interactive
  dispatch, and accepts every registered command because command-file support is
  universal. Focused unit tests prove identity/no replacement context and universal
  capability. Strict
  `audit:module-runtime` B5/N3A/N4A proves a persisted module command succeeds from a
  command file and that integrity/conflict failures preserve the same envelopes before
  import or routing. Degraded-startup command-file recovery and batch atomicity remain
  deferred.
- [x] **Required — define registry collision behavior.** Persisted identical runtime
  identities still dedupe before import, but a second loaded module registration is a
  typed `REGISTRY_COLLISION` rather than an idempotent winner. Startup preflights
  stable-sorted module contributions before either registry changes, rejecting duplicate
  module command names and any module command matching a core command or core first-token
  family. `RelationshipDefinitionService` transaction-locks each `(namespace,predicate)`
  or namespace-default selector, permits only same-logical-ID/same-owner revisions, and
  preserves the incumbent projection on a new owner/logical-ID takeover. The injectable
  `DefinitionOwnershipPolicy` default rejects all transfers; no CLI bypass exists.
  Focused unit/Postgres tests prove structured deterministic details and no partial
  registry/projection state; `npm run audit:registry-collisions` provides named strict
  operator evidence. Arbitrary ownership transfer remains deferred.
- [x] **Required — extend command introspection.** `command module list` retains its
  command capability/source rows and uses only the verified process `ModuleRegistry`
  to add `domainModule { moduleId, moduleVersion, loadState: loaded }` for a loaded
  domain module's contributed command. Its top-level runtime summary reports active or
  startup-failed state and all loaded domain modules (including a policy-only module
  with no commands); it never queries or labels persisted installations. `module list`
  remains the namespace/persistence-facing view. Focused tests cover loaded/core/
  degraded/policy-only state; `npm run test:command-introspection` B3/B4 proves the
  normal CLI contract, a controlled loaded manifest, and omission of paths/display
  identity from the ownership DTO.
- [x] **Required — define a fresh-database bootstrap path.** `init` is core-only and
  initializes migrations, core schemas, and the protected default policy with zero
  `installed_modules` rows. [Bootstrap candidates](./interfaces.md#fresh-database-bootstrap-candidates)
  are explicit, normalized operator configuration descriptors, not a database/directory
  scan or active runtime source. `module candidate list` enumerates sorted declared
  IDs without source probing/importing or exposing paths; explicit `module install <id>`
  selects, verifies/imports, and atomically persists one candidate, returning
  `activation: next-startup`. Normal startup still loads only persisted active rows;
  failed candidate verification/install leaves no row or command registration.

## 3. Persistence, migration, and health checks

- [x] **Blocking — write a physical data-definition appendix.**
  [migrations.md](./migrations.md) is the normative final-shape PostgreSQL contract
  for `installed_modules`, `active_relationship_definitions`, and `relationships`
  provenance: exact types/defaults/nullability, named checks/FKs/indexes/uniqueness,
  selective-FK rationale for polymorphic endpoints, conservative legacy backfill,
  ordered hardening migration rules, and catalog-level structural/behavioral evidence.
  It distinguishes the current additive 010–013 baseline from follow-on constraints
  that must be introduced in a new replay-safe migration rather than rewriting an
  already-applied file.
- [x] **Blocking — add numbered SQL migrations.** `010`–`013` establish the Slice A
  projections/backfill and `014_phase_1_projection_hardening.sql` completes their
  replay-safe final-shape checks/FKs without modifying already-replayed migrations;
  all are explicitly ordered by `PostgresStorageProvider.migrate()`. `014` preserves
  unprovable historical immutable-record references with `NOT VALID` provenance FKs,
  enforces new/updated rows, retains `unresolved-legacy` uncertainty, and fails rather
  than fabricating invalid legacy facts. Focused runner unit coverage, PostgreSQL
  projection/definition integration suites, and strict `audit:module-runtime` B3A
  catalog evidence passed on 2026-07-31.
- [x] **Blocking — implement the legacy relationship backfill.**
  `015_legacy_relationship_backfill.sql` preserves authored stable IDs and references,
  resolves version endpoints only from same-namespace immutable `record_versions`,
  resolves record endpoints only to same-namespace logical IDs, and never consults a
  mutable current version. It retains every migrated row as `unresolved-legacy` and
  persists deterministic `legacy_resolution_evidence` reason/classification data
  without inferring definition policy or semantic family. PostgreSQL integration
  coverage proves matched version, logical-only, foreign/missing, replay, and
  preservation behavior.
- [x] **Required — implement synchronous active-definition projection updates.**
  `RelationshipDefinitionService` now shares one transaction-scoped projection writer
  for registration/update and explicit immutable-record restore. Restore selects an
  exact historical record ID, switches current state and projection atomically, retains
  monotonic `latest_version`, and preserves selector ownership/protected-core checks.
  PostgreSQL integration proves transaction-visible projection reads, committed resolver
  visibility, rollback preservation, and a post-restore update becoming the next version.
- [x] **Required — add read/write repositories or mapper functions** for installed
  modules and definition projections. `PostgresModuleInstallationRepository` owns
  installed-module list/find/upsert SQL and `InstalledModule` mapping;
  `PostgresActiveRelationshipDefinitionRepository` owns active-definition reads,
  selector locking, replacement writes, and policy/source mapping. Services retain
  transactions and domain decisions; CLI commands remain SQL/mapper-free. Focused
  repository tests and PostgreSQL definition lifecycle integration coverage pass.
- [x] **Required — extend storage health reporting** to check new tables/index
  prerequisites and make `doctor` report missing/invalid module infrastructure
  distinctly from general database failure. `HealthReport.moduleInfrastructure` now
  reports both Phase 1 projection tables and all six named lookup/uniqueness indexes;
  PostgreSQL health queries `information_schema`/`pg_indexes`, and doctor exposes a
  distinct actionable `checks.moduleInfrastructure` failure while preserving a healthy
  database check. Unit and PostgreSQL integration coverage pass.
- [x] **Required — define deletion/disable semantics.** `active`, `disabled`, and
  `unavailable` are durable inspectable states; transition retains stable installation
  identity and all source/schema/definition/relationship provenance. No public module
  hard-delete command exists in Phase 1; the internal guarded-purge seam fails closed
  with stable dependency counts while active definition projections, governed resolved/
  historical relationships, or current module-owned schemas remain. Protected core is
  never transitioned/purged. Definition replacement and exact-record restore retain
  immutable history and atomically publish the matching projection; existing direct
  edges retain their captured definition revision. Focused unit and PostgreSQL
  integration coverage pass.
- [x] **Required — add database concurrency protection.** The
  `(namespace,module_id)` `installed_modules` primary key is the final durable guard;
  `PostgresModuleInstallationService` now acquires a transaction advisory lock on the
  same stable tuple before its whole schema/definition/installation lifecycle.
  Active definitions retain their logical-ID primary key plus partial unique exact and
  default selector indexes; selector-scoped advisory locks serialize lifecycle writers.
  PostgreSQL race coverage proves concurrent same-module install yields one row and
  installed/unchanged outcomes, while competing exact selector owners leave exactly
  one active row and one rejected writer.
- [x] **Required — define namespace and schema resolution precedence.** Resolver
  precedence is requested namespace current schema → unowned/core `default` fallback →
  none. A module-owned default schema never leaks to another namespace; local
  module-owned schemas require an active same-namespace installation with matching
  module version. Installation may revise only its own same-logical-ID/same-target
  schema and rejects user/module target or logical-ID takeover. Focused unit and
  PostgreSQL integration coverage pass; the unique current target index remains final
  database protection.

## 4. Core schemas, SDLC schemas, and policy fixtures

- [x] **Blocking — turn every core prose draft into complete JSON Schema 2020-12.**
  Create canonical schema definitions for `module-installation`,
  `relationship-type-definition`, and `relationship-assertion` with title/content,
  `$schema`, required fields, enums, nested object definitions, array item shapes,
  `additionalProperties` policy, and positive/negative examples.
- [x] **Blocking — validate static definition artifacts before loading.** The
  authoritative discovery root is `modules/<moduleId>/schemas/definitions/`. Upgrade
  `SchemaValidator` to Draft 2020-12, use the production validator in the reusable
  pre-load artifact auditor, and require `npm run audit:definitions` to parse every
  definition, verify root/module ownership and unique IDs, materialize its
  system-managed timestamp in memory, validate its core definition record, and compile
  each embedded record schema before installation opens a database transaction.
- [x] **Blocking — define reusable core common types.** The trusted, versioned
  `modules/core/schemas/common-types/core-common-types.schema.json` resource provides
  namespace-qualified logical/version references, external-system references,
  content digests, actors/issuers, time instants/intervals, repository revisions,
  artifact locators, and controlled extensions. Module definitions use absolute `$ref`
  values resolved only from this resource by the pre-load auditor; JSON Schema shape
  validation remains separate from graph existence/acyclicity validation.
- [x] **Required — document every schema field.** Core schema, common-type, and
  embedded module-schema properties have detailed semantic descriptions. The pre-load
  definition audit rejects an undocumented/too-short field description with
  `MISSING_FIELD_DESCRIPTION` before any definition can be loaded.
- [x] **Required — classify installation eligibility outside persisted payloads.**
  Trusted module-owned `module-catalog.json` files classify every definition as
  enabled, future-reserved, core-bootstrap, or core-system. Catalog-derived selection
  replaces hard-coded vocabulary allow-lists; the generated combined catalog is kept
  current by the strict definition audit.
- [x] **Blocking — add bootstrap-owned core schemas to `defaultSchemas.ts` and
  installer tests.** The fixed trusted `modules/core/module-catalog.json` now selects
  `schema`, `module-installation`, `relationship-type-definition`, and
  `relationship-assertion` record schemas plus the protected core default policy.
  `core-system` `revisionOf` remains excluded from ordinary init; domain records install
  only through generic module manifests/catalogs. Catalog-backed installer/init tests
  reject SDLC and legacy domain vocabulary in the core bootstrap selection.
- [x] **Blocking — publish one installable record-schema definition artifact per
  Phase 1 type** under `modules/sdlc/schemas/definitions/records/`. The nine
  `phase-1-enabled` record artifacts (`repository`, `feature`, `requirement`,
  `decision`, `change-request`, `work-item`, `code-artifact`, `test-case`, and
  `external-reference`) embed their complete payload schemas in versioned `schema`
  definition records. The artifacts are the only editable source; no standalone SDLC
  extract exists, and any future extract is generated/non-authoritative. Colocated
  artifact-contract tests compile the embedded schemas and prove the exact catalog set.
- [x] **Required — publish installable SDLC relationship-definition records** under
  `modules/sdlc/schemas/definitions/relationships/`. The nine catalog-selected direct
  policies are complete named module installation inputs and the SDLC pre-runtime
  evaluator reads their artifact payloads as validator test data rather than JSON
  Schema examples. The selector-less protected generic fallback remains exclusively
  core-owned at `modules/core/schemas/definitions/relationships/`; SDLC has no
  core-owned or default policy. Colocated artifact-contract tests prove the exact
  enabled set, policy shape, catalog identity, and core/SDLC ownership boundary.
- [x] **Required — decide the Phase 1 vocabulary boundary.**
  [The normative status matrix](./relationship-catalog.md#phase-1-vocabulary-boundary)
  reconciles the report minimum and broader 18-predicate proposal. `revisionOf` is the
  only implemented protected core predicate; nine catalog-selected direct SDLC policies
  are registered-but-not-enforced pending runtime proof; and the remaining historic
  predicates are deferred/future-reserved. Static artifacts and pre-runtime scenarios
  must not be presented as semantically complete.
- [x] **Required — reserve Phase 2 type names without premature contracts.**
  `execution-run`, `review`, and `code-snapshot` are schema-reserved SDLC names with
  `future-reserved` artifacts, blocked from module installation/SDLC creation until a
  compatible Phase 2 promotion. The
  [compatibility rule](./relationship-catalog.md#phase-2-reserved-logical-type-compatibility)
  preserves current generic records without falsely reclassifying them as SDLC facts.
- [x] **Required — validate schema-definition lifecycle behavior.** Generic registration,
  restore, and module installation compile candidate JSON Schema before activation;
  local/default resolution remains provenance-aware and module fallback fails closed.
  Candidate changes revalidate current records with matching schema provenance and
  persist compatible or incompatible reports plus `quarantined` findings. An
  incompatible candidate retains the prior schema as current; force activation and
  payload-changing remediation remain explicitly deferred.
- [x] **Blocking — review audit scripts and ensure completeness.** The checked-in
  manifest covers every `scripts/test/*.js` audit exactly once, validates executable
  modes/invariant IDs/non-goals, emits stable machine-readable aggregate results, and
  links every implemented audit-matrix rule to an executable owner. 2026-08-01 review
  passed `npm run check:audit-manifest`, `npm run check:audit-matrix-coverage`, and
  `node scripts/test_all.js --strict --summary-json` (17/17 audits passed).

## 5. Transaction-aware mutation and validation pipeline

- [x] **Blocking — implement a transaction-aware unit of work.**
  `StorageUnitOfWork` exposes only the exact callback-scoped `StorageProviderTx` as
  an internal core composition capability; it opens exactly one root transaction and
  propagates failures for rollback. Existing transaction-aware repositories/facades
  use `StorageProviderTx`, while `RelationshipMutationCoordinator` now consumes the
  shared runner for its governed candidate/validation mutation. Commands/modules
  cannot receive either type. Focused unit and PostgreSQL coordinator integration
  tests passed on 2026-08-01; RecordService lifecycle composition is the next item.
- [x] **Blocking — refactor RecordService transaction boundaries.** Create/update/
  delete/restore now expose core-only `*InTransaction` seams that consume the
  caller's exact transaction, while public facades preserve standalone preflight and
  optimistic retry behavior. Unit tests prove no nested transaction for each seam;
  PostgreSQL integration proves a caller-owned create rolls back atomically.
- [x] **Blocking — refactor RelationshipService.** The governed pipeline resolves
  endpoint logical/current version IDs transactionally, and the generic
  `RelationshipService.createDirectInTransaction` persists the resulting direct edge
  with policy/module provenance and returns its fully typed DTO through the same caller
  transaction. Unit and PostgreSQL coordinator integration coverage pass.
- [x] **Blocking — implement `RelationshipDefinitionResolver`.** Exact namespace
  predicate → namespace default → core default precedence and active projection
  provenance are resolved deterministically. The resolver caches namespace/predicate/
  category selectors, committed definition lifecycle writers invalidate affected
  namespaces, and corrupt matching projections fail closed rather than falling back.
  Focused resolver/repository units and PostgreSQL lifecycle integration passed on
  2026-08-01.
- [x] **Blocking — implement core contract validation.** `DefaultRelationshipContractValidator`
  validates declared endpoint types, category, cardinality, direct storage mode,
  cross-namespace posture, duplicate identity, protected lineage, required-link
  severity, and persisted unavailable/version-mismatched module owners against the
  caller transaction view. Acyclic checks use bounded PostgreSQL reads plus iterative
  traversal and fail closed with a clear budget-exhaustion violation. Focused unit and
  PostgreSQL coordinator integration coverage passed on 2026-08-01.
- [x] **Required — implement `DomainValidationRunner`.** Loaded validators may
  declare optional generic logical-type, predicate, endpoint-namespace, and operation
  selectors; unscoped validators remain compatible/global. The runner selects only
  relevant validators (and the resolved definition owner for governed relationships),
  preserves deterministic module/validator ordering, aggregates warnings/errors, and
  receives only the read-only validation transaction facade. Focused runner/contracts
  units and PostgreSQL coordinator integration passed on 2026-08-02.
- [x] **Required — decide delete/restore policy validation.** Record delete and
  restore run selected module/domain validators inside their locked caller
  transaction, with a distinct `record-restore` operation. Error violations block and
  roll back before lifecycle state writes (including protected/orphan-required-edge
  policy); warnings are advisory. Phase 1 retains direct relationship rows and their
  captured provenance without implicit cascade/rewrite. Focused lifecycle and
  relationship-contract units passed on 2026-08-02.
- [x] **Required — define embedding side-effect behavior.** Record transaction writes
  always persist `pending` without contacting an embedding provider. Public
  create/update finalizes only after a successful root commit, conditionally against
  the exact version; provider failure marks that committed version failed. Caller-owned
  transaction seams remain pending for a later post-commit worker/owner, so no rolled-
  back record is ever claimed embedded. Focused lifecycle units passed on 2026-08-02.
- [x] **Required — add mutation receipts.** Successful governed relationship writes
  return a typed receipt containing a generated `mut_` correlation ID, durable
  relationship ID, definition/module provenance, exact source/target logical and
  resolved version IDs, and warnings. The correlation ID is also visible to domain
  validators; failed candidates roll back and produce no receipt. Focused PostgreSQL
  coordinator integration and relationship contract/runner units passed on 2026-08-02.
- [x] **Required — define current-version endpoint semantics precisely.** A Phase 1
  direct edge retains its source/target versions resolved at write time and continues
  current-state navigation by logical IDs. Relationship reads expose each endpoint’s
  captured/current record IDs with `current`, `version-stale`, or `unresolved-legacy`
  status; stale edges are never silently carried or rewritten. Automatic carry-forward
  remains Phase 3 scope. Focused storage/view units passed on 2026-08-02.
- [x] **Blocking — review audit scripts and ensure completeness.** The relationship
  governance operator audit now covers the §5 externally observable mutation receipt
  and endpoint-version contract: it proves correlation/policy/exact endpoint provenance,
  updates a source record, and verifies logical navigation with explicit `version-stale`
  output and no edge rewrite. Manifest invariants and audit-matrix ownership were
  synchronized; manifest/matrix checks and the 15-step strict audit passed on 2026-08-02.

## 6. Module installation and upgrade behavior

- [x] **Blocking — implement `ModuleInstallationService.install`.** A verified loaded
  module is preflighted before one advisory-serialized root transaction, which performs
  schema compatibility reporting/registration, versioned policy registration and active
  projection updates, then active installation-row persistence. Compatibility reports
  and findings now use the caller transaction rather than a nested root transaction, so
  a rejected policy leaves no schema, policy, installation, or report artifact. Focused
  lifecycle/revalidation units and PostgreSQL integration prove initial install,
  reinstall/reactivation, concurrency serialization, and failed-install rollback on
  2026-08-02. Candidate-backed strict CLI install/reinstall now proves initial active
  persistence, idempotent unchanged reinstallation, and exactly one durable active row
  with the verified digest; strict module-runtime audit passed on 2026-08-02.
- [x] **Required — implement idempotent comparison.** Reuse stable JSON comparison
  patterns from `DefaultSchemaInstaller`, but include module source, version,
  integrity, schemas, definitions, and installation configuration in change detection.
  Add strict audit evidence for idempotent reinstall and explicit changed-source
  handling. The active installation projection now stores deterministic desired-state
  fingerprint/configuration fields. A matching active fingerprint is a no-write
  `unchanged` result; any changed source, contribution, or configuration replays the
  serialized activation path and returns `upgraded`. An explicit install candidate
  deliberately bypasses only that module's stale persisted runtime during startup.
  Unit/integration coverage, typecheck, lint, matrix coverage, diff check, and strict
  module-runtime I1/I2/I3/I4 evidence passed on 2026-08-02.
- [x] **Required — implement `list`, `show`, `validate`, and `diagnose`.** `list` and
  `show` now expose persisted source/configuration/integrity alongside runtime loaded,
  verified, identity-match, and generic schema/definition/relationship registration
  counts. `validate` returns explicit installation, active, runtime, verification, and
  identity checks; `diagnose` reports inactive, unavailable, and identity-mismatch
  states with repair actions, alongside recovery startup conflicts. Strict
  module-runtime E3 proves operator-visible `MODULE_CONFLICT` plus two persisted
  `MODULE_UNAVAILABLE` diagnostics with repair hints; `MODULE_OPERATOR_DIAGNOSIS` is
  declared in the manifest. Focused command/service/routing/schema units (38),
  typecheck, lint, audit-matrix coverage, diff check, and strict module-runtime audit
  passed on 2026-08-02.
- [x] **Required — define upgrade compatibility checks.** A changed module schema
  records compatible/incompatible current-data evidence before activation; incompatible
  findings remain quarantined and fail activation unless the caller supplies a complete
  explicit `ModuleUpgradeCompatibilityPlan` (`id`, approver, description). A changed
  relationship definition with existing captured governed edges fails closed with
  `MODULE_UPGRADE_COMPATIBILITY_REQUIRED` unless the same plan is supplied. The typed
  plan is an auditable authorization seam, not a payload migration executor; Phase 1
  preserves immutable prior data and its report/findings.
- [x] **Required — audit module source changes.** `019_module_source_revisions.sql`
  retains immutable, ordered verified source identities keyed by namespace/module while
  `installed_modules` remains the one-row active executable projection. The repository
  writes both in one transaction; identical fingerprints add no revision. Strict
  `audit:module-runtime` I4 changes a real trusted candidate source and proves the
  current projection selects its new digest while source revisions retain both old and
  new verified digests.
- [x] **Blocking — review audit scripts and ensure completeness.** Reconciled the
  strict module-runtime audit’s manifest scope with the source-revision implementation:
  I4 now explicitly proves `MODULE_SOURCE_REVISIONS_ARE_DURABLE`, and stale durable
  source-history non-goal text was removed. The manifest and matrix checks pass; the
  full strict aggregate audit passed all 17 scripts after fixing standalone schema
  incompatibility report retention exposed by the review.

## 7. SDLC module, relationship catalog, lint, and audit matrix

- [x] **Blocking — implement a domain-neutral module manifest contract and the SDLC
  reference module.** `modules/sdlc/index.mjs` is a trusted ESM `vdbDomainModule`
  manifest that derives all nine enabled schemas and nine enabled relationship policies
  from its own catalog/artifacts. It supplies the generic contribution slots without an
  SDLC-specific core import or dispatch branch; façades, validators, and audit providers
  remain explicitly owned by later rows. Colocated manifest tests and direct generic
  loader evidence prove the contract shape and `9/9` contribution load.
- [x] **Required — add pre-runtime SDLC domain contract scenarios.** The `sdlc_*` scenario evaluator derives behavior only from catalog-enabled definition artifacts and proves representative valid/invalid topology, endpoint, document, acyclicity, namespace-option, generic-fallback, and future-reserved cases without claiming database-loader coverage.
- [x] **Blocking — implement direct relationship validation rules.** At minimum,
  enforce the reviewed `work-item --decomposes--> work-item` recursive/acyclic rule,
  `code-artifact --implements--> requirement`, and
  `test-case --validates--> requirement`; validate the remaining catalog strictly
  according to the approved fixture definitions. Runtime enforcement is generic:
  catalog-derived SDLC definitions now drive the core-neutral relationship contract
  validator, with colocated runtime-policy tests covering every enabled policy,
  required directions, cycle rejection, and rejection state preservation; validation
  evidence passed on 2026-08-02: focused runtime-policy suite (3), colocated module
  suite (18), typecheck, and lint. The distinct CLI/operator audit remains §9 scope.
- [x] **Required — implement inverse-label read behavior.** Store only canonical
  authored direction. Relationship listing/traversal must expose the configured
  inverse label on reverse reads without creating a second independently authored
  relationship. `RelationshipService` reads the matching active definition's generic
  `inversePredicate` only for presentation; outgoing reads preserve the canonical
  predicate and incoming reads expose the inverse under the same relationship ID.
  Focused storage/view unit suites (6), typecheck, and lint passed on 2026-08-02.
- [x] **Required — implement relationship lint.** `RelationshipLintService` reports
  unregistered predicates, unresolved legacy provenance, generic `related`/`relatedTo`
  endpoint-compatible active-policy alternatives, invalid/inactive policy provenance,
  and pending warning-required relations without writing/inventing semantic links.
  Focused unit suite (3), typecheck, and lint passed on 2026-08-02.
- [x] **Required — implement generic audit orchestration and the module-provided SDLC
  audit facade against `audit-matrix.md`.** `AuditService` selects loaded module
  providers deterministically through typed read-only input, filters stable rule IDs,
  sorts machine-readable findings, and returns severity counts. SDLC contributes
  `sdlc audit`, mapping relationship-lint output to matrix IDs; `--strict` exits
  non-zero only when audit errors exist. Focused core/module/manifest tests, typecheck,
  and lint passed on 2026-08-02.
- [x] **Required — include record-type ownership in audit selection.** Audit derives
  ownership from loaded module schema contributions, emits `UNKNOWN_RECORD_TYPE_OWNER`
  or `AMBIGUOUS_RECORD_TYPE_OWNER`, and invokes a module provider only for a uniquely
  owned current record type. Focused audit unit coverage, typecheck, and lint passed on
  2026-08-02.
- [x] **Required — define bounded graph traversal policy.** `traverseGraph` adds a core traversal
  service/query contract with typed predicate allow-lists, inverse labels, default
  depth/node/path caps, logical-ID deduplication, cycle protection, and explicit
  truncation metadata. It is deterministic current-state traversal, not Phase 5
  semantic retrieval. Focused traversal tests, typecheck, and lint passed on 2026-08-02.
- [x] **Required — add minimal current context output.** The generic read-only
  `CurrentContextService` loads current record identities and resolved canonical edges,
  then delegates bounded allow-listed expansion to `traverseGraph`. The SDLC module
  contributes `sdlc context`, which returns its anchor, direct requirements/decisions/
  artifacts/tests, supported paths, warnings, returned bounds/truncation, and an
  `includedBecause` reason per record. It performs no embedding ranking, inferred link,
  or derived-summary write. Focused core and colocated module tests, typecheck, and lint
  passed on 2026-08-02; generic multiword CLI routing remains the later §8 row.
- [x] **Blocking — review audit scripts and ensure completeness.** Reviewed the
  matrix and strict audit manifest after B23–B26. No matrix rule was promoted beyond
  its existing evidence: the context façade is focused-unit proven, while generic
  multiword routing and the dedicated SDLC CLI/operator audit remain explicitly owned
  by later §8/§9 rows. `check:audit-manifest`, `check:audit-matrix-coverage`, and the
  full strict aggregate suite passed all 17 audits on 2026-08-02.

## 8. CLI commands, routing, command files, and import/export

- [x] **Blocking — add a `module` command family** with distinct command modules for
  `list`, `show`, `install`, `validate`, and `diagnose`; update `main.ts` family
  routing to support this family without breaking current nested families. The strict
  module-runtime audit must exercise each nested help surface and distinct dispatch.
- [x] **Blocking — add generic module command-family contribution routing.** Define
  how any trusted module contributes multiword commands (the SDLC reference module
  contributes `sdlc add`, `sdlc relate`, `sdlc audit`, and current-context commands)
  without core hard-coding a module ID or command-family list. Add strict audit
  evidence for a trusted non-SDLC fixture module's routed command and collision/error
  behavior.
- [x] **Required — implement core command normalized schemas.** Update
  `builtinCommandSchemas.ts`, module command `inputSchema`s, and CLI parsing aliases;
  reserve option names that do not collide with global flags.
- [x] **Required — integrate generic commands.** `add`, `update`, `delete`, `restore`,
  `relate`, `relationships`, `explain`, `get`, and `list` must correctly surface
  module schema/definition provenance or fail closed where governed data requires an
  unavailable module.
- [x] **Required — implement SDLC facades as adapters only.** `sdlc add` calls
  `RecordService`; `sdlc relate` calls governed relationship services; `sdlc audit`
  calls audit services. No facade may write SQL or bypass generic validation.
- [x] **Required — define/import export JSONL baseline.** Add deterministic,
  version-aware JSONL export/import for Phase 1 records, installed-module metadata,
  definition records, and direct relationships. Imports validate source/module
  availability, schemas, definitions, and endpoint provenance before commit; use a
  documented atomicity/partial-file policy.
- [x] **Required — define read API compatibility.** Preserve existing `get`, `list`,
  `relationships`, `explain`, and `lineage` response fields while adding optional
  module/schema/definition/endpoint-version provenance. Version selectors must remain
  able to retrieve the exact version captured by a direct relationship.
- [x] **Required — cover help, JSON, human, command-file, and dry-run surfaces** for
  every new command and all generic commands whose behavior changes.
- [x] **Blocking - review audit scripts and ensure completeness**

## 9. Tests, audit script, and operator proof

- [x] **Blocking — create unit tests before/alongside services** under the matching
  `tests/unit/core` or existing subsystem locations for every new contract/service,
  including error mapping and transaction rollback/state-preservation paths.
- [x] **Blocking — extend Postgres integration coverage.** Slice A proves projection
  uniqueness, conservative provenance backfill, transaction-bound repository visibility,
  and rollback isolation. Remaining work must test migrations/backfill, constraints/index
  races, core default seeding, module reload at startup, active
  definition projection consistency, and transaction-visible validator behavior.
- [x] **Required — add an SDLC gold fixture dataset.** Include request, feature,
  requirement versions, decision, recursively decomposed work, artifact, test case,
  external reference, generic relation, an invalid endpoint case, and a cycle case.
  Use distinct IDs to avoid accidental substring assertions.
- [x] **Required — add traversal/context tests.** Prove canonical/inverse labels,
  predicate filtering, default bounds, truncation metadata, logical dedupe, cycle
  protection, and no unbounded graph expansion.
- [x] **Required — add research-workload acceptance fixtures.** Prove current-state
  answers for: requirements belonging to a feature; tests designed to validate a
  requirement; decisions constraining an artifact; artifacts implementing a
  requirement; recursive work decomposition; and generic unrelated records linked by
  the permissive default. Keep semantic-only candidates and proof/evidence claims out
  of Phase 1 answers.
- [x] **Required — add an audit-matrix coverage test.** Assert every registered core
  and SDLC audit rule has an owner, severity, documented query basis, implementation,
  positive fixture, negative fixture, and user-visible error/audit result shape.
- [x] **Required — establish an alpha performance/bounds baseline.** Measure bounded
  traversal and validation on the gold fixture (depth/node/path limits, cycle query
  behavior, and write count) so later Phase 2–5 work can be compared against the
  artifact-centered property-graph baseline required by the research report.
- [x] **Required — add import/export tests.** Prove round-trip preservation of IDs,
  versions, policies, provenance, and JSONL rejection non-persistence.
- [x] **Required — create `scripts/test/sdlc_module_test.js`.** Follow the strict
  feature-audit standard: print runtime context/invariants, invoke the actual CLI,
  inspect all relevant help, parse `--json`, prove positive and negative controls,
  and read after rejected writes to prove non-persistence.
- [x] **Required — add npm scripts and documentation references.** Add a strict SDLC
  audit script in `package.json`, reference it from `.docs/core/todo.md`, and keep
  Phase 1 documentation/decision status synchronized.
- [x] **Required — run the final quality gate.** `npm run lint`, `npm run typecheck`,
  all unit/integration tests, existing `npm run test:all`, and the Phase 1 strict
  audit must pass. Include startup failure, source trust, migration, concurrent
  install/definition registration, and fault-injected rollback cases. 2026-08-02:
  lint, typecheck, full Vitest suite (86 files / 468 tests), strict aggregate audit
  (19/19), strict SDLC audit (19/19), manifest, and matrix coverage all passed.

## 10. Phase gate checklist

- [x] The strict module-runtime audit proves trusted-source verification/import,
  persisted active-installation startup reload, transactional install/reinstall and
  upgrade/rollback behavior, module CLI/command-file routing and help, and mapped
  conflict/diagnose output. The contract-only audit alone is insufficient. Proven by
  strict aggregate `audit.module-runtime` (18 invariants) on 2026-08-02.
- [x] Persisted installation metadata causes required trusted modules to reload on a
  later Vector invocation.
- [x] Missing, incompatible, conflicting, or integrity-mismatched active modules are
  diagnosed and fail closed for governed operations.
- [x] Core default policy still permits arbitrary generic record-to-record relations.
- [x] Every installed SDLC definition governs only its declared predicate/controls.
- [x] All direct governed edges retain exact logical and version endpoint provenance
  when resolvable; legacy uncertainty remains explicit.
- [x] Acyclic work decomposition and supersession checks reject cycles atomically.
- [x] Current request → requirement → decision → work → artifact → test navigation,
  inverse labels, bounded traversal, lint/audit, and minimal context work without
  semantic inference.
- [x] Module/schema/definition install and all rejected governed mutations leave no
  partial database/projection state.
- [x] JSONL export/import, command-file, `--dry-run`, JSON/human outputs, and every
  new nested command help surface are operator-proven. The final 19/19 strict aggregate
  and 19-step SDLC operator audit passed on 2026-08-02.

## Deferred beyond Phase 1

- Phase 2: execution/run/review/result evidence, immutable code snapshots, Git
  projection, proof applicability, and assertion-backed consequential predicates.
- Phase 3: all carry-forward policies in mutation behavior, assertion lifecycle,
  bitemporal valid/transaction intervals, historical queries, and projection rebuild.
- Phase 4: cross-namespace assertion writes, authorization enforcement, workspace
  snapshots, partial-availability semantics, and shared-library federation.
- Later: semantic search reranking, cached relationship-derived documents, learned
  retrieval policies, full code intelligence, RDF/PROV export, remote/untrusted
  module registries, and automatic causal assertion.
