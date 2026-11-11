# Current Task Notes — B0056-01 green unit and audit baseline

## Intake and boundaries

- The selected B0056-01 step was initially blocked by unavailable PostgreSQL, missing aggregate manifest entries, and deterministic baseline failures.
- The worktree was clean at intake on `master`; unrelated `compose.yaml` and iterator artifacts were preserved and not staged.
- No B0056 generic Workflow or AgentWork migration was started. The repair boundary is baseline infrastructure, audit harness compatibility, deterministic expectations, and evidence documentation only.

## Reproduction and repairs

- Initial Vitest reproduction: PostgreSQL integration connection refusals plus doctor, verifier, audit-matrix, and JSONL transfer failures.
- Initial aggregate check: five discovered audits were missing from `scripts/test/audit-manifest.json`.
- B0053 normal CLI routing now requires an explicit server endpoint. Older direct audit subprocesses were still invoking normal CLI mode and failed with `VECTOR_SERVER_ENDPOINT_MISSING`; all discovered audit-owned direct invocations, cleanup paths, and concurrent worker paths were changed to pass `--local`.
- Doctor now reports `embeddingsReady: false` when pending queue state is a hard error.
- The verifier fixture now satisfies the descriptor contract so the intended source-integrity assertion is exercised.
- Matrix and JSONL transfer assertions now match the current Phase 1–9 checker and append-only migration inventory.
- Five existing B0053 executable audits were registered with invariant IDs, node arguments, modes, and explicit non-goals.

## Final evidence

- Fresh final unit suite `b0056_01_full4`: exit `0`; 378 files passed, 1 skipped; 1,794 tests passed, 4 skipped.
- Focused embedding integration rerun: 5 files passed, 12 tests passed. The one transient full-suite retention failure was not reproducible in isolation or with neighboring embedding tests.
- Fresh focused B0053 audits all passed: readiness, worker process, durable operations, worker control, and restart recovery.
- `npm run test:all -- --check` passed; `npm run check:audit-matrix-coverage` passed.
- Fresh strict aggregate `b0056_01_aggregate3`: 166 passed, 10 failed, 2 blocked. The exact residual audit owners are recorded in `todo.md` and B0056-01.

## B0056-C03 module-runtime corrective repair

- Reproduced `audit.module-runtime` against the prepared aggregate database. Its first failing step was `N1`; the audit expected `MODULE_UNAVAILABLE` for an unloaded module but the child CLI returned `VECTOR_SERVER_ENDPOINT_MISSING` because the shared `runStep()` invocation omitted `--local`.
- The repair adds `--local` once at the shared module-runtime audit invocation boundary. The same parser also had to preserve `--local` while recognizing module-install and emergency command positionals; otherwise the candidate upgrade and recovery checks started the wrong runtime path.
- Emergency recovery also had to receive `parseCliDatabaseArgs(args)`. Without that explicit propagation, E1-E4 used the default `vdb_test` configuration instead of the prepared audit database, hiding the persisted conflict from recovery commands.
- Fresh focused rerun `b0056_01_module_runtime_c03c` passed with exit `0`; all 18 module-runtime invariants were proven, including N1, I4, E1-E4, and teardown evidence. The affected CLI/runtime unit suite passed 5 files/42 tests, and the TypeScript build plus audit syntax check passed.
- A valid fresh full Vitest rerun on `b0056_01_full_c03b`, using explicit `VDB_DB_*` connection variables and `OPENROUTER_API_KEY=''`, passed with 378 files passed, 1 skipped; 1,794 tests passed, 4 skipped. A preceding valid full run had one transient embedding-retention failure; the five-file neighboring embedding rerun on `b0056_c03_embedding_focus` passed 10/10 tests.
- An earlier credentialless full-suite attempt is not evidence: it failed 39 PostgreSQL integration files with `SASL: SCRAM-SERVER-FIRST-MESSAGE: client password must be a string`. It was superseded by the explicit-configuration rerun above and did not identify a module-runtime regression.
- The complete strict aggregate has not yet been rerun. Until it is, the prior ten-failure/two-blocker aggregate receipt remains the authoritative repository-wide status and `module-runtime` stays on the historical failure ledger for aggregate confirmation.

## Decisions and blockers

- Do not repair unrelated Phase 9, provider/live-evidence, semantic-search, or other audit owners inside B0056-01. Their failures are preserved as named residual blockers with owners.
- Do not mark B0056-01 complete because the strict aggregate is not green.
- Do not start B0056-02 or later research until the aggregate owners resolve their failures and blocked evidence gates and a fresh strict aggregate passes.