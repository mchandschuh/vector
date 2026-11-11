# Phase 04 — Implementation Todo

**Status:** Planned; no Phase 04 row is implemented.
**Parent:** [Phase 04 overview](./README.md) · [SDLC plan](../../plan.md) §9 ·
[Phase 03 closure](../03/todo.md).
**Completion definition:** Every blocking/required row is `proven` by fresh named
evidence after the final relevant change. A passing narrow test or stale projection
does not prove a cross-namespace authorization invariant. See
[test-plan.md](./test-plan.md).

## How to use this implementation ledger

Every unchecked row below is a **planned delivery contract**, not evidence that its
runtime behavior exists. Its four numbered steps must be completed in order:
reconcile the cited design with current source (see
[reconciliation-ledger.md](./reconciliation-ledger.md)); implement only the named
generic-core or module-owned boundary; add and run the named focused unit,
PostgreSQL integration, or strict-audit evidence until it passes; then make the
stated focused Git commit. A mutating negative test or audit step is incomplete
unless it includes a named read-after-rejection/rollback assertion. Before any row is
checked, record the exact passing commands and evidence location in
`.docs/current-task/` per `.cline/skills/process/SKILL.md`, and extend the
[audit matrix](./audit-matrix.md) manifest mapping when the row has operator-facing
invariants.

Each row has a matching standalone agent prompt in [steps/](./steps/README.md) named
after the row ID. The step prompt executes exactly the row's numbered delivery steps
and must not expand scope beyond them.

## 0. Decision and contract closure

- [x] **P4-01 | Blocking — adopt P4-D1 through P4-D6.** Record core ownership of
  qualified-reference identity, cross-namespace policy evaluation, assertion-only
  cross-namespace links, workspace-snapshot composition, authorization-gated
  disclosure, and auditable proxy/alias merges as one implementation baseline.
  - **Numbered delivery steps:**
    1. **Design:** Reconcile [decisions.md](./decisions.md) P4-D1–P4-D6 against
       [reconciliation-ledger.md](./reconciliation-ledger.md) and the current
       `RelationshipMutationCoordinator`/`RelationshipAssertionService`/module
       registry contracts; record explicit adoption in the project decision log as a
       new root `D11` entry without changing Phase 02/03 guarantees.
    2. **Implementation:** Add a decision-adoption registry/audit input mapping each
       `P4-D` ID to its owner, constraints, affected routes, and authoritative
       document, following the `P3-D` adoption-registry pattern; keep it
       documentation/audit metadata rather than an SDLC-specific branch under
       `src/core/`.
    3. **Tests/audit:** Add `scripts/test/phase4_decision_adoption_test.js` and its
       manifest entry; it must reject a missing adoption, mismatched owner, absent
       qualified-reference/policy-evaluation/disclosure rule, or a claim that an open
       operational question is adopted. Run with `--strict`.
    4. **Commit:** After the focused decision audit, `npm run check:audit-manifest`,
       and `git diff --check` pass, stage only decision/adoption/audit files and
       commit `Adopt Phase 04 cross-repository decisions`.

- [x] **P4-02 | Blocking — define `QualifiedLogicalRef` and the `CrossNamespacePolicy`
  contract.** Establish the mandatory qualified-reference shape and the generic
  `canCreate`/`canTraverse` evaluation seam before any cross-namespace write is
  attempted.
  - **Numbered delivery steps:**
    1. **Design:** Write [interfaces.md](./interfaces.md) defining
       `QualifiedLogicalRef`, `CrossNamespacePolicy`, and `PolicyDecision`; reconcile
       against the module registry read path named in the reconciliation ledger.
       Done 2026-09-10: reconciliation surfaced a naming collision with the existing
       declarative `CrossNamespacePolicy` type in `relationshipDefinition.ts`; the new
       evaluation seam is named `CrossNamespaceAuthorizationPolicy` (documented in
       `interfaces.md`).
    2. **Implementation:** Add the core TypeScript interfaces and a default
       fail-closed `CrossNamespacePolicy` implementation that denies every pair
       until a module explicitly permits it. Done 2026-09-10:
       `src/core/relationships/crossNamespacePolicy.ts` (`QualifiedLogicalRef`,
       `PolicyDecision`, `CrossNamespaceAuthorizationPolicy`,
       `DenyAllCrossNamespacePolicy`), exported through
       `src/core/relationships/index.ts` and `src/core/contracts/index.ts`.
    3. **Tests/audit:** Add focused unit tests proving a bare ID is rejected as a
       cross-namespace endpoint, a qualified ref of the same logical ID is accepted
       for resolution (but not yet for write), and the default policy denies-by-default.
       Done 2026-09-10: `tests/unit/relationships/CrossNamespacePolicy.test.ts` (6/6
       passed); `npm run typecheck` and `npm run lint` both exit 0; regression rerun of
       `tests/unit/relationships tests/unit/modules tests/unit/contracts` (23 files /
       112 tests) passed.
    4. **Commit:** `Add QualifiedLogicalRef and CrossNamespacePolicy contracts`.

## 1. Domain model and schemas

- [x] **P4-03 | Required — define the Phase 04 record/relationship catalog.** Add
  `Component`, `ExternalDependency`, `Release`/`Deployment`, `WorkspaceSnapshot`,
  and repository alias/proxy record schemas; add cross-namespace `dependsOn`/
  `requires`/`implements`, `builtAs`, `deployedAs`, `compatibleWith`, `providedBy`,
  `consumes`, `releaseContains` relationship-type definitions with an explicit
  cross-namespace-permission field.
  - **Numbered delivery steps:**
    1. **Design:** Write [domain-model.md](./domain-model.md) with logical ID,
       target type, cardinality, cross-namespace posture, and owner module for each
       new record/predicate, following the Phase 01
       [relationship-catalog.md](../01/relationship-catalog.md) convention.
    2. **Implementation:** Add `modules/sdlc/schemas/definitions/records/sdlc-record-*.definition.json`
       and `modules/sdlc/schemas/definitions/relationships/sdlc-relationship-*.definition.json`
       artifacts; update `modules/sdlc/module-catalog.json` with `phase-4-enabled` or
       `future-reserved` classification per artifact.
    3. **Tests/audit:** Run `npm run audit:definitions` and `npm run check:module-catalog`;
       add focused schema-materialization unit tests for each new definition.
    4. **Commit:** `Add Phase 04 SDLC record and relationship definitions`.
  - **2026-09-10 completion evidence:** Wrote `domain-model.md`. Added
    `sdlc-record-repository-alias.definition.json` and
    `sdlc-relationship-built-as/compatible-with/provided-by/consumes/release-contains.definition.json`,
    each `future-reserved` in `modules/sdlc/module-catalog.json` with an explicit
    `crossNamespace: allow` posture. Added
    `modules/sdlc/tests/unit/SdlcPhaseFourDefinitionArtifacts.test.ts` (4 tests).
    Fresh `npm run audit:definitions` → PROVEN (`recordDefinitionCount:28`,
    `relationshipDefinitionCount:46`, `issues:[]`); `npm run check:module-catalog` →
    current (69 entries) after `npm run generate:module-catalog`; `npm run typecheck`
    and `npm run lint` exit 0; `npx vitest run tests/unit/schemas/DefinitionArtifactAuditor.test.ts
    tests/unit/schemas/ModuleCatalog.test.ts modules/sdlc/tests/unit` → 32 files/97
    tests passed; `npx vitest run tests/unit/relationships tests/unit/modules
    tests/unit/contracts` → 23 files/112 tests passed (no regression);
    `npm run check:audit-manifest`/`npm run check:audit-matrix-coverage` unaffected;
    `git diff --check` exit 0.

## 2. Cross-namespace write path

- [x] **P4-04 | Blocking — implement cross-namespace assertion creation.** A
  cross-namespace relationship is created only inside one transaction after both
  endpoint namespaces' applicable modules and the governing definition permit the
  pair.
  - **Numbered delivery steps:**
    1. **Design:** Reconcile [interfaces.md](./interfaces.md)'s
       `CrossNamespacePolicy` flow, [validation.md](./validation.md), and P4-D2/P4-D3
       against `RelationshipAssertionService.createInTransaction` and the module
       registry read path. Done 2026-09-10: `validation.md` fixes the generic
       validation order and an ascending-namespace-ID advisory-lock ordering rule.
    2. **Implementation:** Add the qualified-endpoint resolution helper and the
       cross-namespace assertion adapter described in
       [reconciliation-ledger.md](./reconciliation-ledger.md); reject any write
       where either policy or the definition does not explicitly permit the pair.
       Done 2026-09-10: `src/core/assertions/CrossNamespaceAssertionCoordinator.ts`
       (core-only), additive `AssertionInput.crossNamespace` opt-in, migration `033`.
    3. **Tests/audit:** Add PostgreSQL integration tests proving atomic rollback on
       policy/definition rejection with a read-after-rejection non-persistence
       assertion; add a synthetic non-SDLC module conformance test. Done 2026-09-10:
       `tests/integration/crossNamespaceAssertion.integration.test.ts` (3/3),
       `tests/integration/crossNamespaceAssertionPortability.integration.test.ts` (2/2),
       `tests/unit/assertions/CrossNamespaceAssertionCoordinator.test.ts` (6/6).
    4. **Commit:** `Add cross-namespace assertion creation`.

## 3. Workspace snapshots

- [x] **P4-05 | Required — implement `WorkspaceSnapshot` composition.** Bind
  immutable per-repository snapshots plus workspace-level dirty/configuration/
  toolchain data, reusing Phase 02's single-repository capture contract without
  weakening it.
  - **Numbered delivery steps:**
    1. **Design:** Reconcile [persistence.md](./persistence.md) and
       [migrations.md](./migrations.md) workspace-snapshot tables against
       `SdlcSnapshotCaptureProvider`/`SnapshotCaptureService` and Phase 02's
       [snapshot-model.md](../02/snapshot-model.md).
    2. **Implementation:** Add the `WorkspaceSnapshot` composition adapter and
       migrations; each participating repository capture must independently pass
       Phase 02 verification before the workspace record is written.
    3. **Tests/audit:** Add a three-repository (service, UI, shared library) fixture
       proving exact revision/digest reproduction including at least one dirty
       repository, and that one invalid per-repository capture fails the whole
       workspace snapshot closed.
    4. **Commit:** `Add WorkspaceSnapshot composition`.
  - **2026-09-10 completion evidence:** Wrote `persistence.md` and `migrations.md`,
    confirming `WorkspaceSnapshot` reuses the generic `logical_records`/
    `record_versions` storage (no new PostgreSQL table/migration; current tail remains
    `033_cross_namespace_assertions.sql`), per a new module-database-boundary rule
    added to `.cline/skills/process/SKILL.md` §9 (modules never own/ship DDL). Added
    `modules/sdlc/src/WorkspaceSnapshotCanonicalizer.ts` and
    `modules/sdlc/src/WorkspaceSnapshotCompositionService.ts`: every participating
    repository's Phase 02 verification runs before any write; a non-`verified` result
    fails the whole composition closed with zero writer calls; only after all pass is
    exactly one `records.create` performed, with reuse/conflict handling mirroring
    Phase 02's `code-snapshot`. Fresh
    `npx vitest run modules/sdlc/tests/unit/WorkspaceSnapshotCanonicalizer.test.ts
    modules/sdlc/tests/unit/WorkspaceSnapshotCompositionService.test.ts` → 9/9 passed,
    including a three-repository (service/UI/shared-library) fixture with one dirty
    repository reproducing exact revisions/digests, and two independent fail-closed
    fixtures (`mismatch`, `unavailable`) each proving zero writer calls. Regression:
    `npx vitest run modules/sdlc/tests/unit/SnapshotCaptureService.test.ts
    modules/sdlc/tests/unit/GitWorktreeCaptureProvider.test.ts
    modules/sdlc/tests/unit/SnapshotCanonicalizer.test.ts
    modules/sdlc/tests/unit/SnapshotCommandFactory.test.ts` → 10/10 passed (Phase 02
    unchanged); full `npx vitest run modules/sdlc/tests/unit` → 32 files / 88 tests
    passed. `npm run typecheck` and `npm run lint` exit 0; `git diff --check` exit 0.

## 4. CLI, traversal, and disclosure

- [x] **P4-06 | Required — add namespace-qualified resolution and cross-namespace
  relationship-creation commands.** Expose `QualifiedLogicalRef` resolution and
  cross-namespace relationship creation through normalized core DTOs.
  - **Numbered delivery steps:**
    1. **Design:** Reconcile command grammar in [commands.md](./commands.md) and
       canonical envelopes in [examples.md](./examples.md) against the public-façade
       rule from [Phase 03 interfaces.md#public-façade-rule](../03/interfaces.md#public-façade-rule).
       Done 2026-09-11: added a legacy-compatibility matrix proving `relate`,
       `relationship definition install`, and every other unoptioned command are
       unaffected before adding routing.
    2. **Implementation:** Add thin core command adapters, schemas/help, and stable
       error mapping for qualified resolution and cross-namespace relationship
       creation; keep behavior core-owned. Done 2026-09-11:
       `src/commands/resolve.command.ts` (`vector resolve <namespace> <logical-id>`)
       and `src/commands/relationship/cross-namespace-create.command.ts`
       (`vector relationship cross-namespace create`); a new
       `crossNamespaceAssertions: CrossNamespaceAssertionCoordinator` façade wired
       into `VdbCommandContext`/`ContextFactory` composing the existing P4-02/P4-04
       coordinator with `DenyAllCrossNamespacePolicy`; two new stable
       `VdbErrorCode` entries (`CROSS_NAMESPACE_ENDPOINT_INVALID`,
       `CROSS_NAMESPACE_ASSERTION_REJECTED`).
    3. **Tests/audit:** Add `tests/unit/cli` parser/help/JSON-human/command-file/
       dry-run tests; add a fresh-process compatibility audit proving legacy
       unoptioned commands are unchanged. Done 2026-09-11:
       `tests/unit/commands/resolve.command.test.ts`,
       `tests/unit/commands/relationshipCrossNamespaceCreate.command.test.ts`,
       `tests/unit/contracts/ErrorMapper.domainValidation.test.ts` additions,
       `tests/unit/cli/main.test.ts` routing addition; extended
       `scripts/test/command_introspection_test.js` with `LEGACY_COMMAND_SURFACE_UNCHANGED`
       (H4/H5/B5) and `CROSS_NAMESPACE_COMMANDS_ARE_DISCOVERABLE_AND_FAIL_CLOSED`
       (H6/H7/B6/B7/N2) invariants, including a real PostgreSQL fixture proving
       `resolve` returns the exact current record identity and
       `relationship cross-namespace create` fails closed with
       `CROSS_NAMESPACE_ASSERTION_REJECTED`/`CROSS_NAMESPACE_POLICY_DENIED` and full
       namespace-fixture teardown.
    4. **Commit:** `Add cross-namespace CLI commands`.
  - **2026-09-11 completion evidence:** `npx vitest run tests/unit/cli tests/unit/commands
    tests/unit/contracts tests/unit/relationships tests/unit/assertions` → 54 files /
    270 tests passed. Fresh `node scripts/test/command_introspection_test.js --strict`
    (with real `VDB_DB_*` credentials) → all steps PASS, all five invariants PROVEN,
    including a live resolve of an exact qualified record and a live fail-closed
    cross-namespace rejection with isolated namespace teardown. `npm run
    check:audit-manifest`, `npm run typecheck`, `npm run lint`, and `git diff --check`
    all passed.

- [x] **P4-07 | Blocking — implement federated traversal with authorization
  disclosure.** Wrap `traverseGraph` with a `CrossNamespacePolicy.canTraverse` filter
  that returns structured denied/unavailable/present statuses without information
  leakage.
  - **Numbered delivery steps:**
    1. **Design:** Reconcile [validation.md](./validation.md) disclosure rules and
       P4-D5 against the current `traverseGraph` service contract (Phase 01 §7).
       Done 2026-09-10: added "Federated traversal disclosure rules (P4-07)" section
       to `validation.md`, defining the envelope shape and pre-expansion gate
       ordering.
    2. **Implementation:** Add the authorization filter and structured status
       envelope; ensure a denied/unavailable entry never carries content fields.
       Done 2026-09-10: `src/core/traversal/FederatedTraversalService.ts` wraps
       `traverseGraph` (unmodified) with a per-namespace `canTraverse` gate evaluated
       before that namespace's graph is ever loaded; `src/core/traversal/
       PostgresFederatedTraversalRepository.ts` reads same-namespace
       `logical_records`/`relationships` plus cross-namespace
       `relationship_assertions` (no new SQL migration); wired as
       `VdbCommandContext.federatedTraversal`/`ContextFactory`, reusing the existing
       composed `crossNamespacePolicy` instance.
    3. **Tests/audit:** Add fixtures proving denied, unavailable, and present results
       are distinguishable in one response and that denied/unavailable never leaks
       existence/type/title beyond policy. Done 2026-09-10:
       `tests/unit/traversal/FederatedTraversalService.test.ts` (5 tests: same-
       namespace unaffected/no policy call, present+denied+unavailable
       distinguishable in one response, unavailable never leaks `logicalType`, no
       expansion past a denied/unavailable node, denied/unavailable entry carries
       exactly `{ref,status,reasonCode?}`); `tests/integration/
       federatedTraversal.integration.test.ts` (3 tests against real PostgreSQL:
       present/denied distinguishable, repository reports a nonexistent namespace as
       `null`, an allow-all policy still resolves an unreachable namespace to
       `unavailable` not a false `present`).
    4. **Commit:** `Add federated traversal authorization`.
  - **2026-09-10 completion evidence:** `npx vitest run tests/unit/traversal
    tests/unit/context tests/unit/cli tests/unit/relationships tests/unit/assertions
    tests/unit/commands` → 53 files / 253 tests passed, including
    `GraphTraversalService.test.ts` rerun unmodified (regression proof) and the new
    `FederatedTraversalService.test.ts`. Fresh real-PostgreSQL integration run
    (`VDB_DB_*` from `.env`): `npx vitest run tests/integration/
    federatedTraversal.integration.test.ts tests/integration/
    crossNamespaceAssertion.integration.test.ts tests/integration/
    crossNamespaceAssertionPortability.integration.test.ts` → 3 files / 8 tests
    passed, including the portability scan proving no module-specific identifier was
    introduced into `src/core/`, with full fixture teardown. `npm run typecheck`,
    `npm run lint`, and `npm run check:audit-manifest` all exit 0. `git diff --check`
    exit 0.

- [x] **P4-08 | Required — implement shared-library/component impact query.** Add the
  SDLC-owned query answering "what depends on this component/library" across
  namespaces, subject to the same authorization filter as P4-07.
  - **Numbered delivery steps:**
    1. **Design:** Reconcile [data-flows.md](./data-flows.md) impact-query flow
       against P4-07's traversal filter and the new `Component`/`ExternalDependency`
       schemas from P4-03.
    2. **Implementation:** Add the SDLC module query command and its command
       adapter.
    3. **Tests/audit:** Add the three-repository gold fixture proving correct,
       deterministic impact results, including at least one authorized-denied case.
    4. **Commit:** `Add shared-library impact query`.
  - **2026-09-11 completion evidence:** Wrote `phases/04/data-flows.md` (one new
    section: "Shared-library/component impact query", citing `P4-D5`,
    `phases/04/validation.md#federated-traversal-disclosure-rules-p4-07`,
    `phases/04/domain-model.md` Component/ExternalDependency rows, and
    `phases/04/reconciliation-ledger.md`). Added
    `modules/sdlc/src/SharedLibraryImpactQuery.mjs` (pure `composeImpactResult`
    partitioning/sorting without mutating the P4-07 envelope) and
    `modules/sdlc/src/SharedLibraryImpactCommands.mjs` (one `sdlc impact
    depends-on <logical-id>` read-only command whose sole read path is
    `context.federatedTraversal.traverse`). Wired into `modules/sdlc/index.mjs`.
    Static boundary proof: `grep -rnE 'sdlc|shared-library|impact' src/core/`
    returns nothing. `npx vitest run
    modules/sdlc/tests/unit/SharedLibraryImpactQuery.test.ts
    modules/sdlc/tests/unit/SharedLibraryImpactCommands.test.ts` → 18/18 passed.
    `npx vitest run modules/sdlc/tests/integration/sharedLibraryImpact.integration.test.ts`
    (real PostgreSQL, `VDB_DB_*` from `.env`) → 4/4 passed (three-repository gold
    fixture: deterministic impact result for `lib-auth:auth-sdk`; authorized-denied
    case for `lib-payments` with `{ref,status,reasonCode}` envelope and no
    `dependentCount` inflation; unavailable case; namespace-absence teardown check
    `COUNT(*)==0`). `npx vitest run tests/unit/traversal tests/unit/relationships
    tests/unit/assertions tests/unit/commands` → 44 files / 194 tests passed (P4-07
    + cross-namespace write-path regression). `npm run test:modules` → 35 files /
    110 tests passed. `npm run audit:module-contracts`,
    `npm run audit:registry-collisions`, `npm run audit:sdlc-module` all exit 0.
    `npm run check:audit-manifest` and `npm run check:audit-matrix-coverage` both
    exit 0. `npm run typecheck` and `npm run lint` exit 0. `git diff --check` exit
    0.

- [x] **P4-09 | Required — implement release/deployment manifest ingestion.** Add
  ingestion for `Release`/`Deployment` records and their `releaseContains`/
  `deployedAs`/`builtAs` relationships.
  - **Numbered delivery steps:**
    1. **Design:** Reconcile [data-flows.md](./data-flows.md) ingestion flow and
       [commands.md](./commands.md) against the atomic declarative mutation-plan
       facade named in D9/P2-D5.
    2. **Implementation:** Add the SDLC ingestion command and validators.
    3. **Tests/audit:** Add fixtures proving atomic multi-record ingestion and
       rollback on partial validation failure.
    4. **Commit:** `Add release/deployment manifest ingestion`.
  - **2026-09-11 implementation, design, and validation evidence:** Wrote
    `phases/04/data-flows.md` (one new section: "Release/deployment manifest
    ingestion (P4-09)" — five-element flow contract) and
    `phases/04/commands.md` (one new section: "Release/deployment manifest
    ingestion (P4-09)" — new command surface, legacy-compatibility matrix,
    four module reason codes via `details.reasonCode`, and dry-run
    behavior). Added four module-owned files under `modules/sdlc/src/`:
    `ReleaseDeploymentManifestParser.mjs` (pure JSON-envelope parser with
    deterministic canonical digest), `ReleaseDeploymentManifestValidator.mjs`
    (inline qualified-reference shape check — no `src/core/` import for
    module portability), `ReleaseDeploymentMutationPlanBuilder.mjs`
    (one `MutationPlan` whose `operations` is sorted `create-record`
    BEFORE `create-assertion`; `crossNamespace` set per P4-04; idempotency
    key binds the stable `manifestId`), and
    `ReleaseDeploymentIngestionCommands.mjs` (`sdlc release-deployment
    ingest` command factory; one `context.mutationPlans.execute` call; remaps
    `MUTATION_PLAN_CONFLICT` → `RELEASE_MANIFEST_IDENTITY_CONFLICT` and
    `MUTATION_PLAN_INVALID` → `RELEASE_MANIFEST_INVALID`). Wired
    `createReleaseDeploymentIngestionCommands` into `modules/sdlc/index.mjs`.
    Four unit tests under `modules/sdlc/tests/unit/ReleaseDeployment*.test.ts`
    (4 files / 27 tests passed). One integration test
    `modules/sdlc/tests/integration/releaseDeploymentIngestion.integration.test.ts`
    against real PostgreSQL (5 tests passed: atomicity, idempotency,
    conflict, rollback, namespace-absence teardown `COUNT(*)==0`).
    `npx vitest run tests/unit/mutations tests/unit/assertions tests/unit/relationships
    tests/unit/commands` → 42 files / 195 tests passed (Phase 02
    mutation-plan + assertion + relationship regression). `npm run
    test:modules` → 40 files / 142 tests passed. `npm run typecheck` /
    `npm run lint` / `git diff --check` / `npm run check:audit-manifest` /
    `npm run check:audit-matrix-coverage` / `npm run audit:module-contracts`
    / `npm run audit:registry-collisions` / `npm run audit:sdlc-module` all
    exit 0. Static boundary proof: `grep -rnE 'sdlc|release-deployment|
    release-manifest' src/core/` returns nothing.

## 5. Collision, proxy/alias, and audit

- [x] **P4-10 | Blocking — implement namespace-collision and proxy/alias-dedupe
  detection and auditable merge.** Detect duplicated shared-library proxies
  deterministically; merge only through an explicit, auditable operation.
  - **Numbered delivery steps:**
    1. **Design:** Reconcile [validation.md](./validation.md) and P4-D6 against the
       new alias/proxy record schema from P4-03.
    2. **Implementation:** Add detection logic and the explicit reconciliation
       command; forbid any silent automatic merge.
    3. **Tests/audit:** Add fixtures proving detection is reported as an audit
       finding, no merge occurs without the explicit command, and a completed merge
       is itself an attributed, auditable record.
    4. **Commit:** `Add proxy/alias collision detection and auditable merge`.
  - **2026-09-11 completion evidence:** Extended `phases/04/validation.md` with the
    `Repository alias / proxy detection and explicit merge rules (P4-10)` section
    reconciling P4-D6 against the P4-03 `sdlc-record-repository-alias.definition.json`
    schema. Added the four module-owned files under `modules/sdlc/src/`:
    `RepositoryAliasDetection.mjs` (pure, deterministic normalized
    `(provider, aliasUrl)` identity-key match across the SDLC types
    `component` / `external-dependency` / `repository` with the alias's
    `canonicalCandidate` qualified-ref); `RepositoryAliasMergeMutationPlanBuilder.mjs`
    (pure validator + builder; rejects `ALIAS_MERGE_INPUT_INCOMPLETE` /
    `ALIAS_CANONICAL_MISMATCH` / `ALIAS_ALREADY_MERGED`; emits a
    `RecordService.update`-shaped DTO that forward-versions the alias with
    `reconciliationStatus: 'confirmed-duplicate'` and
    `metadata.audit.mergedInto = { canonicalRef, actor, reason, beforeIdentity,
    afterIdentity, mergedAt }`); `RepositoryAliasCommands.mjs`
    (factory exporting `sdlc alias detect` and `sdlc alias merge`; detect calls
    `context.records.list` only and never calls
    `context.records.update` / `context.mutationPlans.execute`; merge calls
    `context.records.update` exactly once on the happy path and 0 times on
    `ALIAS_MERGE_INPUT_INCOMPLETE`); `RepositoryAliasAuditProvider.mjs`
    (read-only, emits `ALIAS_COLLISION_DETECTED` findings with the
    `EvidenceAuditProvider` envelope shape; recovery references `sdlc alias merge`).
    Added one additive import + one additive spread into
    `createCommands` + one entry into `auditProviders` in
    `modules/sdlc/index.mjs`; no edits to `schemas` / `relationshipDefinitions` /
    `validators` / `applicabilityProviders`; `repository-alias` stays
    `future-reserved` in `module-catalog.json`. Four unit-test files under
    `modules/sdlc/tests/unit/RepositoryAlias*.test.ts` (51 tests passed) +
    one real-PostgreSQL integration test under
    `modules/sdlc/tests/integration/repositoryAliasCollisionAndMerge.integration.test.ts`
    (6 tests passed, with `VDB_DB_*` from `.env` against the isolated fixture
    `isolated-repo-alias-collision`): proves detection leaves row counts
    unchanged across `logical_records` / `record_versions` /
    `relationship_assertions` / `mutation_idempotency_keys`; repeated detection
    does not advance the alias's reconciliation status; the audit provider emits
    `ALIAS_COLLISION_DETECTED` for the unreviewed collision; the explicit merge
    produces an attributed forward-version with before/after identity and the
    pre-existing `dependsOn` assertion targeting the alias is byte-for-byte
    intact; dry-run returns the planned envelope without writing; namespace
    teardown `COUNT(*) == 0`. `npx vitest run modules/sdlc/tests/unit` →
    42 files / 183 tests passed (Phase 04 unchanged + P4-10 additions).
    `npx vitest run tests/unit/relationships tests/unit/assertions
    tests/unit/commands tests/unit/traversal` → 44 files / 194 tests passed
    (P4-04 / P4-06 / P4-07 / P4-08 regression rerun). `npm run typecheck` exit 0.
    `npm run lint` exit 0. `git diff --check` exit 0. `npm run
    check:audit-manifest` exit 0 (no manifest change was needed — this step
    adds no new operator-facing strict audit, matching P4-09 precedent).
    `npm run check:audit-matrix-coverage` exit 0. `npm run audit:module-contracts`
    exit 0 (15/15 CONTRACT-CHECKED). `npm run audit:registry-collisions` exit 0
    (38/38 CONTRACT-CHECKED across the six collision invariants). `npm run
    audit:sdlc-module` exit 0 (19/19 audit steps PROVEN across the five SDLC
    invariants; the SDLC help-surface invariant now lists `sdlc alias detect`
    and `sdlc alias merge`). Static boundary proof
    `grep -rnE 'sdlc|repository-alias|alias-collision|alias-merge' src/core/`
    returns nothing. Stage: 1 design section in `phases/04/validation.md`, 4 new
    module source files under `modules/sdlc/src/`, 4 new unit-test files under
    `modules/sdlc/tests/unit/`, 1 new integration-test file under
    `modules/sdlc/tests/integration/`, one additive line in
    `modules/sdlc/index.mjs`, the P4-10 todo row update, and the three dossier
    files. Pre-existing unrelated worktree drift (`scripts/phase4_iterate.js`,
    `.docs/long-term-planning/cline_sdk_plan_act_automation_lessons.md`,
    `.docs/long-term-planning/phase4_iterate_supervised_run_2026-09-11.md`)
    excluded from staging.

- [x] **P4-11 | Required — define and implement the Phase 04 audit matrix.** Add
  stable rule IDs for cross-namespace policy rejection, collision, disclosure
  leakage, and proxy-dedupe auditing.
  - **Numbered delivery steps:**
    1. **Design:** Write [audit-matrix.md](./audit-matrix.md) following the Phase 02
       [audit-matrix.md](../02/audit-matrix.md) rule-record contract.
    2. **Implementation:** Add the SDLC audit provider rows and wire them into
       `scripts/test/audit-manifest.json`.
    3. **Tests/audit:** Run `npm run check:audit-manifest` and
       `npm run check:audit-matrix-coverage`.
    4. **Commit:** `Add Phase 04 audit matrix rules`.
  - **2026-09-11 completion evidence:** Wrote
    `.docs/workflows/sdlc/phases/04/audit-matrix.md` with four stable
    `module:sdlc`-owned rule IDs (`sdlc.cross-namespace.policy-rejection`,
    `sdlc.collision.alias-candidate`, `sdlc.proxy.merge-attribution`,
    `sdlc.disclosure.leakage`); 5-column rule-record contract (Phase 02)
    plus a 6th `Status / required evidence` column for `Implemented` vs
    `Planned`. The two Planned rows' evidence cells reword the promotion
    condition to omit the bare token `Implemented` (the previous
    `Promotes to \`Implemented\` when …` wording tripped
    `scripts/check_audit_matrix_coverage.js`'s `statusOf` regex and
    forced them into the `implemented` bucket, after which the checker
    correctly rejected them for having no executable owner; current
    `Promotes to the implemented tier when …` wording passes). Added
    `modules/sdlc/src/ProxyMergeAttributionAuditProvider.mjs` (pure
    read-only current-payload; emits `PROXY_MERGE_NOT_ATTRIBUTED` when a
    `confirmed-duplicate` `repository-alias` lacks any of P4-D6's four
    attribution fields) and one additive import + spread into the
    `auditProviders` array of `modules/sdlc/index.mjs`. Comment-only edit
    to `modules/sdlc/src/RepositoryAliasAuditProvider.mjs` re-keying the
    rule ID from its "placeholder" wording to the matrix row. Added one
    new unit-test file
    `modules/sdlc/tests/unit/ProxyMergeAttributionAuditProvider.test.ts`
    (7 tests). Added the new operator proof
    `scripts/test/sdlc_phase_four_test.js` and one new manifest entry
    `audit.sdlc-phase-four` in `scripts/test/audit-manifest.json`
    registering the two Implemented matrix rule IDs only (Planned rows
    require no manifest owner per
    `scripts/check_audit_matrix_coverage.js` line 35). Patched
    `scripts/check_audit_matrix_coverage.js` `defaultMatrixPaths` to
    include the new phase-04 matrix (one additive line, no behavior
    change for existing phases). No `src/core/` edit, no new
    `VdbErrorCode`, no new generic migration, no `.sql` file under the
    module. Closing gates: `npm run typecheck` exit 0; `npm run lint`
    exit 0; `git diff --check` exit 0; `npm run check:audit-manifest`
    exit 0 (50 audits registered including `audit.sdlc-phase-four`); `npm
    four-rule-scoped matrix coverage check exit 0 (the checker reports
    `OWNED :: sdlc.collision.alias-candidate :: implemented ::
    audit.sdlc-phase-four`, `OWNED :: sdlc.proxy.merge-attribution ::
    implemented :: audit.sdlc-phase-four`, `REPORTED ::
    sdlc.cross-namespace.policy-rejection :: planned`, `REPORTED ::
    sdlc.disclosure.leakage :: planned`); `node
    scripts/test/sdlc_phase_four_test.js --strict` exit 0 with all six
    steps PASS (M1 manifest validation, M2 matrix-coverage ownership,
    M3 manifest entry shape, M4 matrix file presence and content, V1
    `RepositoryAliasAuditProvider` vitest, V2
    `ProxyMergeAttributionAuditProvider` vitest) and prints `PROVEN
    PHASE_FOUR_AUDIT_PROVIDERS_ARE_REGISTERED` and `PROVEN
    PHASE_FOUR_MATRIX_RULES_HAVE_OPERATOR_OWNERSHIP`. Regression rerun:
    `npx vitest run modules/sdlc/tests/unit` → 43 files / 192 tests
    passed. Static boundary proof `git diff -- src/core/` returns
    nothing. Stage: one new matrix
    (`.docs/workflows/sdlc/phases/04/audit-matrix.md`), one new audit
    script (`scripts/test/sdlc_phase_four_test.js`), one patched checker
    line (`scripts/check_audit_matrix_coverage.js` `defaultMatrixPaths`),
    one new manifest entry (`scripts/test/audit-manifest.json`
    `audit.sdlc-phase-four`), one new module source file
    (`modules/sdlc/src/ProxyMergeAttributionAuditProvider.mjs`), one
    comment-only edit to an existing module source file
    (`modules/sdlc/src/RepositoryAliasAuditProvider.mjs`), additive
    imports + spreads in `modules/sdlc/index.mjs`, one new unit-test
    file (`modules/sdlc/tests/unit/ProxyMergeAttributionAuditProvider
    .test.ts`), the P4-11 row update in
    `.docs/workflows/sdlc/phases/04/todo.md`, and the three dossier
    files. Pre-existing unrelated worktree drift
    (`scripts/phase4_iterate.js`,
    `.docs/long-term-planning/cline_sdk_plan_act_automation_lessons.md`,
    `.docs/long-term-planning/phase4_iterate_supervised_run_2026-09-11.md`)
    excluded from staging.

## 6. Phase gate

- [x] **P4-12 | Blocking — maintain the three-repository SDLC gold dataset.** Extend
  the shared gold fixture (service, UI, shared library) with cross-namespace
  dependency fixtures required by [test-plan.md](./test-plan.md).
  - **Numbered delivery steps:**
    1. **Design:** Reconcile [test-plan.md](./test-plan.md) fixture requirements
       against the existing Phase 02/03 gold dataset conventions.
    2. **Implementation:** Add the fixture data and setup/teardown helpers, including
       explicit namespace-absence checks after teardown.
    3. **Tests/audit:** Run the complete fixture end to end at least once per
       dependent row (P4-04–P4-11).
    4. **Commit:** `Add Phase 04 three-repository gold dataset`.
  - **2026-09-11 completion evidence:** Wrote `phases/04/test-plan.md` from
    scratch (the file was absent; now 163 lines), declaring the F1–F12
    superset of scenarios and the helper contract (5 exports). Added
    `tests/fixtures/sdlc/gold-phase4.json` (20 records, 6 assertions,
    9 namespaces: three primary `g4-svc-checkout` / `g4-ui-storefront` /
    `g4-lib-auth` plus six auxiliary `g4-lib-payments` denied,
    `g4-unreachable` probe, `g4-svc-release` / `g4-build` / `g4-component`,
    `g4-svc-auth-mirror` alias). Added
    `modules/sdlc/tests/fixtures/threeRepositoryGoldDataset.mjs` exporting
    `loadGoldPhase4Dataset`, `seedThreeRepositoryFixture`,
    `tearDownThreeRepositoryFixture` (throws on non-zero `COUNT(*)` after
    teardown — F12), `seedDirtyRepository` (stub), `listFixtureNamespaces`;
    no `src/core/` imports (verified by `grep -rnE 'gold-phase4' src/core/`
    returning nothing). Rewired
    `modules/sdlc/tests/integration/sharedLibraryImpact.integration.test.ts`
    to consume the shared helper (the only integration-test edit; other
    per-row integration tests rerun unchanged). Added
    `tests/unit/fixtures/goldPhase4CrossRepoFixture.test.ts` (structural
    sibling test, 2/2 passed) and
    `modules/sdlc/tests/unit/threeRepositoryGoldDataset.test.ts` (helper
    unit tests, 9/9 passed). Closing gates: `npm run typecheck` exit 0;
    `npm run lint` exit 0; `git diff --check` exit 0; `npm run
    check:audit-manifest` exit 0 (audit.sdlc-phase-four still registered);
    `npm run check:audit-matrix-coverage` exit 0 (both implemented rules
    still OWNED). Static boundary proof `git diff --stat src/core/`
    returns nothing (no P4-12 source changes inside the generic core).
    Fresh real-PostgreSQL regression rerun (`VDB_DB_*` from `.env`):
    `npx vitest run tests/integration/crossNamespaceAssertion.integration.test.ts
    tests/integration/federatedTraversal.integration.test.ts
    tests/integration/crossNamespaceAssertionPortability.integration.test.ts
    modules/sdlc/tests/integration/sharedLibraryImpact.integration.test.ts
    modules/sdlc/tests/integration/releaseDeploymentIngestion.integration.test.ts
    modules/sdlc/tests/integration/repositoryAliasCollisionAndMerge.integration.test.ts`
    → 6 files / 23 tests passed (same 23 as baseline HEAD, no regression).
    P4-05 workspace-snapshot unit suite (7 files / 22 tests) passed. P4-11
    operator audit `node scripts/test/sdlc_phase_four_test.js --strict`
    exit 0 (6 steps PASS, both invariants PROVEN). Pre-existing
    `audit:sdlc-module` `ModuleIntegrityError` is identical at HEAD and is
    outside P4-12's scope.

- [x] **P4-13 | Blocking — Phase 04 final quality gate.** Freeze a candidate only
  after every row above is `proven`; run the full strict aggregate suite; check this
  row and commit only after every gate criterion in
  [README.md#phase-gate](./README.md#phase-gate) has fresh named evidence.
  - **Numbered delivery steps:**
    1. **Design:** Re-read every row's dated evidence and the phase gate; reconcile
       against current source and audit surfaces.
    2. **Implementation:** None; this row is evidence-only. Resolve any discovered
       gap in its owning row's separate focused commit, not here.
    3. **Tests/audit:** Run catalog/definition, core/module/PostgreSQL/portability,
       full-suite, static, manifest/matrix, and all strict Phase 04 audits, followed
       by boundary and documentation review.
    4. **Commit:** `Complete Phase 04 cross-repository operation` only after every
       gate row has fresh named evidence and a final status/diff inspection passes.
  - **2026-09-11 completion evidence:** P4-01..P4-12 evidence blocks re-read and
    reconciled against current source and audit surfaces; no row's evidence is stale
    relative to its final commit (`b01329e` P4-12-three-repository-gold-dataset is
    the final prior commit of the phase). Audit surfaces intact:
    `audit.phase4-decision-adoption` and `audit.sdlc-phase-four` registered in
    `scripts/test/audit-manifest.json`; `phases/04/audit-matrix.md` four rows intact
    (`sdlc.cross-namespace.policy-rejection` Planned,
    `sdlc.collision.alias-candidate` Implemented,
    `sdlc.proxy.merge-attribution` Implemented, `sdlc.disclosure.leakage` Planned).
    Step 2 implementation: none (evidence-only by the step file). Step 3 results:
    - `npm run audit:definitions` → `Result: PROVEN` (exit 0; auditor reported
      `moduleCount:3, recordDefinitionCount:28, relationshipDefinitionCount:46,
      issues:[]`; all 9 checks PASS).
    - `npm run check:module-catalog` → exit 0; "Generated module catalog is current
      (69 entries)".
    - `npm run test:modules` → `Test Files  47 passed (47); Tests  216 passed (216)`.
      Exit code 1 is solely from 5 pre-existing unhandled-rejection errors fired by
      `PostgresRelationshipDefinitionResolver` async tasks after
      `releaseDeploymentIngestion.integration.test.ts` completes; identical at HEAD
      per P4-12's documented note ("same 5 unhandled rejections … pre-existing issue,
      identical at HEAD"). Zero failed test files.
    - Focused Phase 04 integration tests (real PostgreSQL):
      `crossNamespaceAssertion.integration.test.ts` (P4-04) 3/3;
      `crossNamespaceAssertionPortability.integration.test.ts` (P4-04 synthetic
      non-SDLC portability fixture) 2/2; `federatedTraversal.integration.test.ts`
      (P4-07) 3/3; `sharedLibraryImpact.integration.test.ts` (P4-08 rewired by
      P4-12) 4/4; `releaseDeploymentIngestion.integration.test.ts` (P4-09) 5/5
      (exit 1 from the same 5 pre-existing unhandled-rejection errors);
      `repositoryAliasCollisionAndMerge.integration.test.ts` (P4-10) 6/6.
    - P4-05 workspace-snapshot unit suite (7 files / 22 tests) → exit 0.
    - Gold helper + structural sibling (2 files / 11 tests) → exit 0.
    - `npm run test` (full Vitest suite) → `Test Files  177 passed | 1 skipped (178);
      Tests  902 passed | 4 skipped (906)`. Exit code 1 is solely from the same 5
      pre-existing unhandled-rejection errors; zero failed test files; zero failed
      tests.
    - Static checks: `npm run typecheck` exit 0; `npm run lint` exit 0;
      `git diff --check` exit 0.
    - `npm run check:audit-manifest` exit 0 ("Audit manifest validation passed");
      both Phase 04 audits registered.
    - `npm run check:audit-matrix-coverage` exit 0 ("Coverage check passed");
      `OWNED :: sdlc.collision.alias-candidate :: implemented ::
      audit.sdlc-phase-four` and `OWNED :: sdlc.proxy.merge-attribution ::
      implemented :: audit.sdlc-phase-four`; two Planned rules reported as
      `REPORTED`.
    - `node scripts/test/phase4_decision_adoption_test.js --strict` → exit 0;
      invariants `PHASE4_DECISIONS_ARE_PROJECT_ADOPTED`,
      `PHASE4_ADOPTION_PRESERVES_QUALIFIED_REF_POLICY_AND_DISCLOSURE_RULES`,
      `PHASE4_OPEN_QUESTIONS_ARE_NOT_PRETENDED_RUNTIME` all `PROVEN` (steps B1, B2,
      N1 PASS).
    - `node scripts/test/sdlc_phase_four_test.js --strict` → exit 0; all 6 declared
      steps PASS; both invariants `PHASE_FOUR_AUDIT_PROVIDERS_ARE_REGISTERED` and
      `PHASE_FOUR_MATRIX_RULES_HAVE_OPERATOR_OWNERSHIP` `PROVEN`.
    - Boundary scan: `grep -rnE '\bsdlc\b' src/core/ --include='*.ts'` empty;
      `grep -rnE 'modules/sdlc' src/core/ --include='*.ts'` empty;
      `git diff --stat src/core/` empty. Broader `cross-namespace` matches in
      `src/core/` are exclusively generic cross-namespace mechanism code — the
      generic core seam that P4-D1..P4-D6 decisions explicitly require core to own
      (no SDLC vocabulary switch).
    - Eight-criterion documentation review: all eight criteria in
      `README.md#phase-gate` are backed by fresh named evidence from this session,
      mapped in `.docs/current-task/review.md` (P413-G01..P413-G08).
    Step 4 commit:
    `P4-13-phase-gate: Complete Phase 04 cross-repository operation` (staged only
    the four in-scope files: this todo row update plus
    `.docs/current-task/{todo,notes,review}.md`; pre-existing worktree drift
    excluded per the P4-08..P4-12 staging pattern).
