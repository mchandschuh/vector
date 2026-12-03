# README outline for Vector (not the README)

Each section lists the facts in the repository that support it (file paths), and for each claim whether evidence exists. Claims about the experiment are marked: evidence, or not supported and the smallest experiment that would supply it.

## 1. What Vector is
- Versioned records, typed relationships, search and pluggable domain modules on PostgreSQL, with an HTTP server and a thin CLI.
- Evidence: `package.json` (name, `bin/vector.js`, `start:server`), `src/core/storage/RecordService.ts`, `src/core/relationships/relationshipDefinition.ts`, `src/core/modules/domainModule.ts`, `bin/vector-server.js`.

## 2. Status and what is and is not verified
- Typecheck and build pass from a clean clone; unit suite passes (347 files, 1,699 tests) with a symlinked `node_modules`. Evidence: this assessment, to be re-recorded in B0060 step 10.
- Aggregate audit 159 of 179 passed; 20 audits disabled. Evidence: `.docs/test-failures/B0056-01-aggregate-20261113.md`, `scripts/test/audit-manifest.json` (`aggregateEnabled: false` x 20).
- Not verified: database-backed integration tests, the managed HTTP runtime, Docker builds.

## 3. Architecture in one screen
- Record versioning: `src/core/storage/RecordService.ts`, `src/core/storage/postgres/sql/007_current_record_version_invariants.sql`.
- Schema validation: `src/core/schemas/SchemaService.ts`, `modules/core/schemas/`.
- Relationships: `src/core/relationships/relationshipDefinition.ts`, `src/core/storage/RelationshipService.ts`.
- Module contract: `src/core/modules/domainModule.ts`, `src/core/contracts/VdbCommandModule.ts`.
- Lease-based work queue: `src/core/workflow/WorkflowLeaseService.ts`, `sql/039_workflow_attempt_leases.sql`.
- Hybrid search: `src/core/search/PostgresSearchProvider.ts` implements `hybridSearch` (line 201) with RRF fusion (line 232), pgvector cosine (`<=>`, lines 96-99) and `ts_rank` full text (lines 170-174). Evidence: code read; unit tests for it not yet checked.
- Graph: relationships are relational tables. Apache AGE is built (`docker/postgres/Dockerfile:6-13`) and created in `src/core/storage/postgres/sql/001_init.sql:8`, but no Cypher or `ag_catalog` query was found in `src/`, `scripts/`, `modules/` or `tests/`. Say "typed relationships in PostgreSQL tables"; do not call AGE a graph database in use. Smallest fix: remove AGE, or add one query that uses it.

## 4. The experiment and its hypothesis
Owner's claim: deterministic, graph-derived context can save tokens and stop an agent overlooking related information.

- Mechanism exists: `src/core/context/ContextBundleService.ts` builds bundles under a `ContextTokenBudget` (line 27). It uses deterministic whitespace-unit estimates, and the file says so (line 63). Evidence: code. Not evidence of token savings, because the counts are not provider tokens.
- "Saves tokens": not supported. No measurement comparing bundle context with a baseline. Smallest experiment: the same 10 to 20 tasks, run with (a) graph bundle, (b) grep or whole-file context. Record provider-reported input tokens per run, and task success against a pre-labelled answer key.
- "Stops an agent overlooking related information": not supported. The repository has retrieval gold fixtures (`modules/sdlc/tests/fixtures/threeRepositoryGoldDataset.mjs`, `tests/fixtures/modules/temporal-portability/gold-phase3.json`) and a runner (`src/commands/retrieval-evaluate.command.ts`, `src/core/retrieval/RetrievalEvaluationService.ts`). These measure retrieval ranking, not agent behaviour. Committed results were not located in this pass. Smallest experiment: seed each task with a related record that the agent needs, remove it from one arm, and measure recall of that record in the agent's answer across the two arms.
- Process weaknesses acknowledged, and addressed in the `sdlc` repository: the repository contains evidence of weaknesses (`.docs/current-task/`, B0056 `IN_PROGRESS`, 20 disabled audits, commit `b6a7b66` "Recover after repository was corrupted"). It does not link the `sdlc` repository. Owner must supply the URL, and the claim "addressed" needs the `sdlc` repository's own evidence. Not determined here.

## 5. Evidence and limits (state plainly)
- No measured experiment is in the repository.
- The research reports under `.docs/` are not measurements (`.docs/vector-deep-research-report.md`, `.docs/workflows/sdlc/sdlc_deep_research.md`).
- The bugfix method is `.cline/skills/bugfixes/SKILL.md`; 59 dossiers under `.docs/bugfixes/`.

## 6. Repository map
- `src/` core; `modules/core`, `modules/sdlc`, `modules/habits`, `modules/personal` domain modules; `tests/`; `scripts/test/` (phase-numbered audits, 198 files); `automation/` (agent orchestration scripts); `.docs/` (plans, dossiers, logs); `docker/`; `docs/` (three setup guides).
- Say which are product and which are internal process, so a reader is not misled by the volume of `.docs/`.

## 7. Quickstart (only what step 10 verifies)
- `npm ci` needs access to the `llm` dependency until B0060 step 05 is done.
- `npm run typecheck`, `npm run build`, `npx vitest run tests/unit`.
- Database and Docker steps: see `docs/local-instance.md` and `docs/development-postgres.md`.

## 8. Licence
- Depends on the owner's decision (B0060 step 06). Options: MIT (already declared in `package.json`, no `LICENSE` file yet), Apache-2.0, AGPL-3.0, or all rights reserved.

## Claims to avoid
- "Knowledge graph" as a database feature (AGE unused).
- "Hybrid search is measured" (no measurement found).
- "Saves tokens" or "stops overlooking" as results.
- "Fully tested" (integration and audit suites not run; 20 disabled).
