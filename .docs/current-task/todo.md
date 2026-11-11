# Current Task — B0057-01 ILlmProvider boundary and portable dependency

## B0057-01 contract

- **Owning bugfix:** `/home/michael/src/personal/vector/.docs/bugfixes/B0057/README.md`.
- **Selected step:** `/home/michael/src/personal/vector/.docs/bugfixes/B0057/steps/B0057-01-provider-boundary-and-dependency.md`.
- **Repository:** `/home/michael/src/personal/vector` on branch `master`.
- **Objective:** Add the generic Vector worker adapter over the public `ILlmProvider` contract,
  preserve explicit Cline compatibility, and establish a portable dependency/build boundary.
- **Current disposition:** `implemented-unproven` after correcting the product identity: the intended
  public Git product is `github.com/mchandschuh/llm`; the unrelated npm `llm@1.0.7` is rejected.
- **Scope boundary:** Do not process B0057 sibling steps, B0058, B0059, B0056 follow-up, or
  habits work. Do not modify the iterator prompt or iterator artifacts.

## B0057-01 requirements and evidence ledger

| ID | Priority | Requirement | Status | Location | Evidence / validation | Owner |
| --- | --- | --- | --- | --- | --- | --- |
| B0057_01_R1 | blocking | Vector resolves a portable package artifact exposing the required public `ILlmProvider` API without relying on `/home/michael/src/github/llm/` at runtime. | proven | `package.json`, `package-lock.json`, `docker/vector/Dockerfile` | Exact Git dependency `github.com/mchandschuh/llm#15f0aad...`; disposable npm install with lifecycle scripts and package import passed. | B0057-01 |
| B0057_01_R2 | blocking | A Vector-owned provider adapter binds one bounded completion to an exact attempt identity and forwards the public request contract. | proven | `src/runner/AgentLlmProviderAdapter.ts` | Adapter plus focused runner tests; typecheck/build. | B0057-01 |
| B0057_01_R3 | required | Existing Cline/tool execution remains selectable through an explicit compatibility mode and does not invoke the new provider path. | proven | `src/runner/` | Existing Cline path unchanged; Cline and worker-process regression tests pass. | B0057-01 |
| B0057_01_R4 | required | Injected-provider tests fail closed for provider errors, malformed envelopes, non-success statuses, and credential leakage. | proven | `tests/unit/runner/AgentLlmProviderAdapter.test.ts` | 4 adapter tests pass. | B0057-01 |
| B0057_01_R5 | required | Typecheck, build, lockfile/dependency checks, and applicable worker-image checks pass without a host-mounted LLM checkout. | proven | repository build/package/container boundary | `npm ci`, typecheck, build, Docker image build pass. | B0057-01 |

## B0057-01 blocker receipt

- **Product distinction:** public npm `llm@1.0.7` is unrelated to public GitHub
  `mchandschuh/llm@0.1.0`.
- **Command/output:** disposable npm project installed the exact Git dependency with lifecycle
  scripts enabled; `node --input-type=module -e "import('llm')..."` reported `IMPORT_OK function`.
- **Repository implementation:** Vector now declares the exact Git dependency and the adapter/test
  files; the worker image still uses Vector's `npm ci` and does not mount the external checkout.
- **Owner:** B0057-01 implementation.
- **Next action:** Commit the scoped B0057-01 implementation as `B0057-C02`; later B0057 steps
  remain required for AgentWork request composition and lifecycle integration.

## B0056 dependency authority (preserved)

The prior B0056-01 dossier remains blocked and is not being advanced or reclassified here. Its
last recorded strict aggregate was 178 selected, 166 passed, 10 failed, and 2 blocked. The
residual owners and B0056 sequencing restrictions remain below as historical dependency
evidence.

## Contract

- **Owning bugfix:** `/home/michael/src/personal/vector/.docs/bugfixes/B0056/README.md`.
- **Selected step:** `/home/michael/src/personal/vector/.docs/bugfixes/B0056/steps/B0056-01.md`.
- **Repository:** `/home/michael/src/personal/vector` on branch `master`.
- **Objective:** Establish a truthful green or explicitly blocked baseline before B0056 research changes the repository.
- **Sequencing:** Do not process B0056-02 or later while B0056-01 remains blocked.
- **Unrelated worktree boundary:** Preserve unrelated changes, including `compose.yaml`; do not stage them.

## Previous B0056-01 requirements and evidence ledger

| ID | Priority | Requirement | Status | Location | Evidence / validation | Owner |
| --- | --- | --- | --- | --- | --- | --- |
| B0056_01_R1 | blocking | `npm test -- --reporter=dot` passes against a fresh explicitly prepared PostgreSQL database. | proven | repository unit/integration suite | Fresh `b0056_01_full_c03b` with explicit `VDB_DB_*` values: 378 files passed, 1 skipped; 1,794 tests passed, 4 skipped. | B0056-01 |
| B0056_01_R2 | blocking | `npm run test:all` and applicable strict audit suites pass, or every residual failure/blocker is recorded with owner and next action. | implemented-unproven | aggregate audit manifest and current-task evidence | Fresh strict `b0056_01_aggregate3`: 178 selected; 166 passed, 10 failed, 2 blocked. Exact residual owners are recorded below. | B0056-01 and residual audit owners |
| B0056_01_R3 | required | Existing executable B0053 audits are present in the aggregate manifest and manifest validation passes. | proven | `scripts/test/audit-manifest.json` | `npm run test:all -- --check`; 183 discovered/listed audits; validation passed. | B0056-01 |
| B0056_01_R4 | required | Stale direct CLI audit invocations explicitly select `--local` after B0053 server routing. | proven | `scripts/test/*.js` | Direct-invocation inventory found no remaining unmarked calls; focused stale audits passed. | B0056-01 |
| B0056_01_R5 | required | Deterministic unit/audit expectation drift is repaired without changing B0056 generic contracts. | proven | doctor, verifier, matrix, transfer tests | Focused unit suite: 29/29 passed. | B0056-01 |

## B0056-01 corrective item — module-runtime audit

| ID | Owner | Status | Reproduction | Repair | Validation / limitation |
| --- | --- | --- | --- | --- | --- |
| B0056_01_C03 | `audit.module-runtime` / `scripts/test/module_runtime_test.js` | proven focused repair; aggregate rerun pending | The shared `runStep()` invoked normal CLI subprocesses without `--local`; N1 and subsequent CLI steps returned `VECTOR_SERVER_ENDPOINT_MISSING`. The CLI parser also dropped `--local` when selecting install/recovery commands, and emergency startup dropped the explicit database arguments. | Add the explicit local audit boundary; preserve `--local` in startup-selection parsing; pass explicit database configuration into the emergency runtime. | Fresh `b0056_01_module_runtime_c03c`: `npm run audit:module-runtime -- ...` exit `0`; all 18 invariants proven. Affected CLI/runtime unit suite: 5 files, 42 tests passed; build and syntax checks passed. The repository-wide aggregate remains unproven until rerun. |

## B0056-01 commit

| Commit | Purpose | Paths | Required validation | Status |
| --- | --- | --- | --- | --- |
| B0056-C02 | Establish a green baseline for all unit and audit test suites; fix failures before research begins. | Baseline audit scripts, manifest, focused tests, doctor behavior, integration child-process boundary, and B0056-01 evidence. | Fresh unit/integration suite; strict aggregate; manifest/matrix checks; `git diff --check`; scoped diff. | committed as `6f14abae` |
| B0056-C03 | Repair the module-runtime audit's stale server-routing boundary and preserve explicit recovery database routing. | `scripts/test/module_runtime_test.js`, `src/cli/main.ts`, CLI routing regression tests, and corrective B0056-01 evidence. | Fresh prepared database; `npm run audit:module-runtime -- ...`; affected unit tests; build; `git diff --check`; scoped diff. | validated; commit pending |

## Completion gate

- [x] Fresh PostgreSQL service and explicit disposable databases were used for final evidence.
- [x] Authoritative full Vitest suite passes.
- [x] Audit manifest validation passes and five omitted executable audits are registered.
- [x] Stale direct-CLI audit invocations explicitly select local execution.
- [ ] Strict aggregate has no failed or blocked audit owners.
- [ ] B0056-02 may start only after the strict aggregate criterion is proven.

## Final B0056-01 receipt

### Proven

- Full Vitest on fresh `b0056_01_full4`: `npm test -- --reporter=dot`; exit `0`; 378 files passed, 1 skipped; 1,794 tests passed, 4 skipped.
- Full Vitest rerun for B0056-C03 on fresh `b0056_01_full_c03b` with explicit `VDB_DB_HOST`, `VDB_DB_PORT`, `VDB_DB_NAME`, `VDB_DB_USER`, `VDB_DB_PASSWORD`, `VDB_DB_SSL=false`, and `OPENROUTER_API_KEY=''`: exit `0`; 378 files passed, 1 skipped; 1,794 tests passed, 4 skipped.
- Focused fresh embedding integration set: 5 files passed, 12 tests passed.
- Post-run focused embedding set for the transient retention failure: 5 files passed, 10 tests passed on `b0056_c03_embedding_focus`.
- Focused B0053 audits: `agentwork-readiness`, `agent-worker-process`, `durable-operations`, `worker-control`, and `b0053-restart-recovery` all returned `Audit result: PASS`.
- `npm run test:all -- --check`: passed; 183 discovered/listed audits.
- `npm run check:audit-matrix-coverage`: passed.

### Implemented but unproven / blocked

The strict aggregate against fresh `b0056_01_aggregate3` exited `1`:

- Total: 178; passed: 166; failed: 10; blocked: 2.
- Failed owners recorded by the last aggregate: `audit.module-runtime`, `audit.relationships-explain`, `audit.sdlc-evidence`, `audit.semantic-search`, `audit.temporal-command-routing`, `audit.phase9.p9-05-product-intake-canonicalization-and-source-idempotency`, `audit.phase9.p9-09-deterministic-intake-boundary-default-postgresql-proof`, `audit.phase9.p9-14-atomic-criterion-allocation-plus-requirement-mutation`, `audit.phase9.p9-77-existing-p7-focused-decomposer-composition`, and `audit.phase9.p9-78-existing-commit-scoped-design-explorer-and-p6-readiness-composition`.
- The focused `audit.module-runtime` repair is recorded above but is not removed from the aggregate failure ledger until a fresh strict aggregate rerun proves it.
- Blocked owners: `audit.phase8-final-gate` requires independent JavaScript/Python live evidence; `audit.phase9.milestone-g-gate` requires current-run Phase 9 promotion evidence.
- These are not silently reclassified as B0056-01 fixes. Their owners must resolve and rerun them before B0056 research begins.

## Dependency receipts

- **B0056-02:** remains blocked because B0056-01 was previously blocked; no research claim is made. Its documented preparation hash `b4513320...` is stale/replaced; the current reachable C03 evidence commit is `1be1dd48...`.
- **B0056-03:** remains blocked on B0056-02; no readiness research claim is made.
- **B0056-04:** remains blocked on B0056-03 and unresolved authoritative B0053/B0054/B0055 record locations; no observation research claim is made.