# Phase 04 Test Plan and Exit Evidence

## Decision-adoption evidence

Before any Phase 04 runtime item is implemented, run
`npm run audit:phase4-decisions`. The static audit has invariant IDs
`PHASE4_DECISIONS_ARE_PROJECT_ADOPTED`,
`PHASE4_ADOPTION_DOES_NOT_PRETEND_RUNTIME_EXISTS`, and
`PHASE4_DETAILED_REGISTER_AND_TODO_LINK_TO_ADOPTION`; its stable steps
H1–Hn, B1, B2, B3, and N1 prove project-log adoption (`D11` in
`.docs/decisions.md`), detailed-register/todo traceability, and the
negative no-automatic-proof boundary. It does **not** prove runtime
behavior; each runtime item (P4-04–P4-12) must add its own unit,
integration, and operator evidence.

## Ownership and test placement

Core cross-namespace / federated-traversal / mutation-plan / assertion
tests live under `tests/`. SDLC schemas, commands, validators, fixtures,
and integration tests live under `modules/sdlc/tests/`. Root
`scripts/test/` contains only checked-in operator audits.

A module test imports its own files and public core contracts/services.
Module fixtures (setup/teardown helpers, dataset JSON the module
consumes) live in `modules/sdlc/tests/fixtures/` per
`.cline/skills/domain-module-development/SKILL.md`. The shared
three-repository **dataset** JSON itself sits at
`tests/fixtures/sdlc/gold-phase4.json` because it is a generic
phase-gate artifact (matching the `gold-phase1/2/3.json` Phase 02/03
convention); only the **helper** that loads + seeds + tears it down is
module-owned at
`modules/sdlc/tests/fixtures/threeRepositoryGoldDataset.mjs`.

No module test moves into core merely because it uses a cross-namespace
seam. The core suite proves seam mechanics; the module suite proves
domain-specific constraint composition.

## Core unit coverage

| Area | Required tests |
| --- | --- |
| `QualifiedLogicalRef` shape | Bare ID rejected as cross-namespace endpoint; same-namespace shorthand accepted; qualified ref accepted cross-namespace (P4-D1). |
| `CrossNamespacePolicy` seam | `canCreate`/`canTraverse` invoked once per call with both endpoints' `QualifiedLogicalRef`; pure modules must not branch on SDLC vocabulary (P4-D2). |
| Cross-namespace assertion coordinator | Lock ordering (ascending namespace ID); both gates (policy + definition) checked; rollback on rejection; metadata populated (P4-D3). |
| Workspace snapshot composition | Reuses Phase 02 `SdlcSnapshotCaptureProvider` per-repo; full composition fails closed if any per-repo verification is non-`verified`; no second, weaker capture path. |
| Federated traversal authorization | `present` / `denied` / `unavailable` distinguishable in one response; denied/unavailable envelope is exactly `{ref, status, reasonCode?}`; no content fields (P4-D5). |
| Repository alias collision + merge | Detection deterministic, never auto-merge; merge is an explicit attributed forward-version with before/after identity (P4-D6). |

## Module and portability tests

1. SDLC schema promotions (`Component`, `ExternalDependency`,
   `Release`, `Deployment`, `Build`, `RepositoryAlias`) remain
   `future-reserved` until a Phase 04 promotion step; integration
   tests seed via direct SQL on the generic `logical_records`/
   `record_versions`/`relationship_assertions` tables.
2. SDLC catalog/definition tests declare every selected Phase 04
   predicate as data and prove the cross-namespace `allow`/`deny` flag
   per predicate.
3. SDLC validator tests prove they may block a cross-namespace write due
   to actor/policy/definition but cannot alter the generic decision or
   persist a cross-namespace row.
4. SDLC audit-provider tests prove each Phase 04 matrix rule emits its
   positive finding (or `NotImplemented` reason) against the four
   current matrix rule IDs: `sdlc.cross-namespace.policy-rejection`,
   `sdlc.collision.alias-candidate`,
   `sdlc.proxy.merge-attribution`,
   `sdlc.disclosure.leakage`.
5. The shared three-repository gold dataset is exercised through
   `threeRepositoryGoldDataset.mjs` (seam mechanics) and the P4-08
   integration test (end-to-end).

## Three-repository gold fixture

The shared fixture at `tests/fixtures/sdlc/gold-phase4.json` is the
canonical phase-gate artifact for Phase 04. It is a **superset** of
every scenario the per-row integration tests have already proven (so this
step is not a duplicate), consolidated under prefix `g4-` (gold-phase4)
to distinguish from the per-row prefixes
(`xns-` / `fedtrav-` / `imp-` / `rdi-` / `racm-`).

### Fixture scope (F1–F12)

| # | Scenario | Driven by | Concrete shape in dataset |
| --- | --- | --- | --- |
| F1 | Three primary repositories (service, UI, shared library) | P4-08 step 3, P4-D4 evidence, plan §10 item 5, README gate 4 | `g4-svc-checkout`, `g4-ui-storefront`, `g4-lib-auth` |
| F2 | Cross-namespace `dependsOn` dependency edges | P4-08 + README gate 4 | svc→lib and ui→lib `dependsOn` assertions |
| F3 | Authorized-denied case (no leakage) | P4-08 step 3, P4-D5 evidence, README gate 5 | `g4-lib-payments` namespace + `payments→lib` `dependsOn` denied by policy |
| F4 | Unavailable namespace case | P4-07 evidence, P4-D5 evidence, README gate 6 | `g4-unreachable` namespace; repository override returns `null` |
| F5 | At least one dirty repository | P4-05 step 3, P4-D4 evidence, README gate 3 | One primary repo flagged `dirty: true` |
| F6 | Workspace-level dirty/configuration/toolchain data | P4-05 step 3, P4-D4 | A `WorkspaceSnapshot` record binding the three per-repo snapshots |
| F7 | Atomic multi-record ingestion (release + contained artifacts) with rollback | P4-09 step 3 | `g4-svc-release`, `g4-build`, `g4-component` + Release/Build/Component records + `builtAs`/`releaseContains`/`deployedAs` |
| F8 | Duplicate proxy (deterministic detection + explicit merge) | P4-10 step 3, P4-D6 evidence, README gate 7 | `g4-svc-auth-mirror` namespace + `auth-sdk-alias` matching `auth-sdk`'s `(provider, aliasUrl)` |
| F9 | Cross-namespace assertion happy + rollback paths | P4-04 evidence, README gate 2 | Definition with `crossNamespace: 'allow'` + `crossNamespace: 'deny'` |
| F10 | Bare local ID rejected as cross-namespace endpoint | P4-D1 required evidence | Negative control: a `consumes` call without `namespace` rejects |
| F11 | Audit provider coverage | P4-11 invariant matrix | All four Phase 04 matrix rule IDs exercisable against fixture state |
| F12 | Explicit namespace-absence teardown for every namespace | step 2 + unit-testing SKILL + README gate 8 | One `T*` step per namespace with `SELECT COUNT(*) == 0` |

### Three-repository fixture helper

`modules/sdlc/tests/fixtures/threeRepositoryGoldDataset.mjs` exports:

- `loadGoldPhase4Dataset()` — parses `tests/fixtures/sdlc/gold-phase4.json` via `new URL('../../../tests/fixtures/sdlc/gold-phase4.json', import.meta.url)` and returns the structured object.
- `seedThreeRepositoryFixture({ storage, dataset, options })` — inserts all namespaces, `logical_records`/`record_versions` rows, and `relationship_assertions` rows (with `cross_namespace=true` where indicated) via direct SQL on the generic tables. Mirrors the existing per-row integration test pattern (Component/ExternalDependency/Release/Deployment/Build/RepositoryAlias remain `future-reserved` per P4-03). Returns the list of created namespaces.
- `tearDownThreeRepositoryFixture({ storage, dataset })` — deletes from `assertion_evidence_refs` → `relationship_assertions` → `record_versions` → `logical_records` → `namespaces` (and the per-row temporal/projection tables as needed). Final step: runs the dataset's `teardown.absenceQuery` and **throws** if `COUNT(*) > 0`. The throw implements the unit-testing SKILL's "teardown failure is audit failure; cleanup must not hide a primary evidence failure" rule mechanically.
- `seedDirtyRepository({ gitRoot, dirty })` — optional helper using `GitWorktreeCaptureProvider` against a temporary Git repo to produce one dirty per-repo snapshot entry for F5/F6; invoked only when `options.produceWorkspaceSnapshot = true`.
- `listFixtureNamespaces()` — returns the exact set the teardown query targets; proves F12's "every namespace" claim is mechanical, not hand-maintained.

The helper is pure of `src/core/` (no production-core imports). The
helper does **not** add any new operator audit, audit-manifest entry,
generic migration, or `.sql` file under the module.

### Per-row regression contract

Each prior Phase 04 integration test reruns unchanged against its own
inlined fixture as a regression proof. P4-08's inlined fixture is the
only one rewired: it now consumes
`seedThreeRepositoryFixture(loadGoldPhase4Dataset().scenarios.sharedLibraryImpact)`. The four P4-08 test cases (deterministic impact result,
authorized-denied case, unavailable case, namespace-absence teardown)
continue to assert the same invariants.

## Strict operator audit

The existing operator audit for Phase 04 is
`scripts/test/sdlc_phase_four_test.js`, owned by P4-11. P4-12 is
fixture-data, not a new operator audit; no new audit-manifest entry is
added. The P4-11 audit's invariant catalog:

- `PHASE_FOUR_AUDIT_PROVIDERS_ARE_REGISTERED` — required steps `M1`, `M2`, `M3`, `M4`.
- `PHASE_FOUR_MATRIX_RULES_HAVE_OPERATOR_OWNERSHIP` — required steps `V1`, `V2`.

## Exit evidence

After the final relevant change, the Phase 04 phase gate
([`README.md#phase-gate`](./README.md#phase-gate)) requires:

1. Targeted core unit suite (`tests/unit/relationships`,
   `tests/unit/traversal`, `tests/unit/contracts`, `tests/unit/commands`)
   passes; the cross-namespace assertion, federated traversal, and
   shared-library impact integration tests pass against a real
   PostgreSQL instance.
2. Module unit suite (`npm run test:modules`) passes, including the new
   `threeRepositoryGoldDataset.test.ts`.
3. The shared three-repository fixture's structural sibling test
   (`tests/unit/fixtures/goldPhase4CrossRepoFixture.test.ts`) passes.
4. Each dependent row's previously-passing integration test reruns
   against its inlined fixture with no regression
   (`tests/integration/crossNamespaceAssertion.integration.test.ts`,
   `tests/integration/federatedTraversal.integration.test.ts`,
   `modules/sdlc/tests/integration/sharedLibraryImpact.integration.test.ts`,
   `modules/sdlc/tests/integration/releaseDeploymentIngestion.integration.test.ts`,
   `modules/sdlc/tests/integration/repositoryAliasCollisionAndMerge.integration.test.ts`).
5. The P4-11 operator audit (`scripts/test/sdlc_phase_four_test.js --strict`) exits 0 with all named invariants `PROVEN`.
6. Closing gates: `npm run typecheck`, `npm run lint`,
   `npm run check:audit-manifest`, `npm run check:audit-matrix-coverage`,
   `git diff --check` all exit 0.
7. The fixture's teardown is proven for **every** namespace the
   fixture creates, mechanically enforced by
   `tearDownThreeRepositoryFixture`'s `SELECT COUNT(*) == 0` and
   throw contract.
8. Static boundary proof `grep -rnE 'sdlc|cross-namespace|gold-phase4' src/core/` returns nothing (no P4-12 source changes inside the generic core).
9. Architecture review: the new files live under `tests/fixtures/sdlc/`
   and `modules/sdlc/tests/fixtures/`; the only `modules/sdlc/tests/`
   modification is the P4-08 rewiring; no production code under
   `src/core/` switches on `sdlc` or the `g4-` fixture namespace ID.