# Assessment for publication

A read-only assessment of this repository made on 2026-12-03 by a research agent, saved as written apart from machine-specific paths, which are replaced by placeholders. It lists what was verified and what was not determined. Decisions taken since are in `README.md` beside this file and override the options this assessment leaves open.

---

VECTOR PUBLICATION ASSESSMENT (read-only; nothing in the Vector repo was changed; no secret values printed)

FILES WRITTEN (outside this repository)
- README-outline.md: written as a file (Write was accepted).
- B0060/README.md, B0060/steps/B0060-01 to -11 (11 step files, each with Acceptance criteria at the top of Test), B0060/current-task/todo.md (numbered-commit table per SKILL.md section 4), notes.md, review.md. Draft only, not in the Vector repo.
- REPORT.md: REFUSED by the harness (subagents must return findings as text). Its content is below, inline. Helper scripts (scan, licence, fix) are in the scratchpad work folder.

VERIFIED FACTS
- Git: master, clean tree, 28 commits (2026-11-10 onward), no tags, no other branches. 1,967 tracked files. Largest: package-lock.json 368 KB; .docs/ is 622 files and 6.5 MB; scripts/ 219 files; modules/ 467 files; src/ 320 files; tests/ 248 files.
- No tracked binaries, logs, dumps, archives or generated output. git ls-files -ci --exclude-standard: 0 tracked-but-ignored files.
- Ignored and untracked: .cline-iterations/ (91 MB), audit.log, vector.audit.log, test.log, .vector-instance/, .env (mode 600, not read).
- Secrets: no live credential found in the working tree or in any of the 28 commit snapshots (masked scan; gitleaks/trufflehog not installed). Found: one synthetic OpenAI-format fixture string in automation/test/role_event_logger_test.js:31 and :48 (the test calls it fixture-secret-value); literal development DB passwords in test fixtures (e.g. tests/unit/PostgresStorageProvider.test.ts:49, modules/sdlc/tests/unit/testDatabaseConfig.test.ts:12-68, automation/test/orchestrator_test.js:1456), not equal to the .env.example placeholder, owner must confirm they are not live. The compose file uses variable references only. False positives: resolveConfig.ts:162 and auditConfiguration.js:14 (flag names), auditConfiguration.js:85 (redaction marker).
- Commit metadata: ONE distinct author and committer address across all 28 commits, on a personal-mail domain (not noreply). Commit messages contain the owner's GitHub handle (inside the llm dependency URL) and a home-directory path (e.g. the B0057 messages). So history exposes personal contact data and identifiers; history must be re-authored or squashed.
- Personal data in files: emails are only example.test/example.invalid and third-party package metadata (izs.me in package-lock). No phone numbers. 141 tracked files / 767 lines contain <home> (worst: .docs/bugfixes/B0051/README.md 27 lines; .docs/long-term-planning/phase5a_...md 22; B0055 and B0057 .cline-iterate/prompt.md ~20 each). The owner's handle appears in 9 files (package.json:268; package-lock.json:15,6990; .docs/current-task/{notes,review,todo}.md; B0057-01 steps lines 91,122,125,149; src/core/agentWork/requestComposition.ts:119 as a schema URI namespace, plus tests). "Janus" (a consumer deployment outside this repo) appears in 20 files, 63 lines (e.g. .docs/bugfixes/B0052/README.md). No personal-life content found; habits and personal modules hold synthetic data. "Michael" standalone once (.docs/workflows/sdlc/phases/03/examples.md:19, sample id).
- Licence: no LICENSE, COPYING or NOTICE tracked. package.json declares "license": "MIT" (line ~ top), with no author or repository field. Direct dependencies are MIT, Apache-2.0, BSD, ISC. llm is UNLICENSED (installed package metadata) and pinned as git+https://github.com/<owner>/llm.git#<sha> (package.json:268). Non-standard transitive: @sap/xssec (SAP Developer License Agreement), @sap/xsenv ("see LICENSE"), @cline/core, @cline/llms, @cline/shared (no licence field). The lockfile edge from @cline/sdk to @sap is only partly traced (inferred). No vendored code and no copyright headers in tracked code. Research .docs contain about 18 quoted blocks; long excerpts not checked.
- Docker: docker/vector/Dockerfile uses FROM node:24-bookworm-slim and RUN npm ci --omit=optional (line 8), which needs git for the llm dependency. Whether that base image ships git is INFERRED (believed not), not verified. docker/postgres/Dockerfile clones apache/age (PG17 1.6.0) and pgvector v0.8.2 from GitHub; public and pinned.
- Clean-clone test: git clone of the tracked tree to scratch, node_modules symlinked from the working copy (not a fresh npm ci, which would fetch the llm repo; not run). npm run typecheck exit 0; npm run build exit 0; npx vitest run tests/unit: 347 files, 1,699 tests, all passed, exit 0 (~57 s).
- Not run: npm ci from clone, npm test (managed DB), integration tests, the 191 scripts/test audits, Docker builds.
- Method (.cline/skills/bugfixes/SKILL.md): section 1 (dossier .docs/bugfixes/B####/ with README.md and steps/*.md; .docs/current-task/ todo.md, notes.md, review.md), 1.1 (status header from five values), 4 (numbered commits in current-task todo.md, statuses planned, implemented-unproven, proven), 5 (sequential loop), 7 (completion gate). Step files: B####-NN-slug.md with sections Objective, Design, Implement, Test, Review, Commit; Commit holds the subject. Commit subjects: "B0053: ...", "B0056-C03: ...", "B0057-C02-followup: ...". 59 dossiers, no index. Status tally: 27 IMPLEMENTATION_COMPLETED, 15 COMPLETED_EVIDENCE_DOCUMENTED, 2 IN_PROGRESS, 2 DESIGNED, 1 WRITTEN; 12 dossiers have no canonical header on line 2 (B0001-B0008, B0020-B0022, B0030); B0022 uses a non-permitted value. Recent examples: B0053 (12 steps, per-commit evidence headings, complete), B0055 (1 step), B0056 (IN_PROGRESS, one unslugged step file B0056-01.md).
- The current-task requirement: commit ae84a97 ("B0057-B0059: Remove current-task dossier requirement") removed it only for B0057 to B0059 and says it does not change the repository-wide skill. SKILL.md section 1 still requires the dossier, so the method and practice conflict. (Earlier I wrote that it was removed generally; that was wrong.)
- Graph: no Cypher, ag_catalog or create_graph query code found in src, scripts, modules or tests. Apache AGE is built (docker/postgres/Dockerfile:6-13) and created (src/core/storage/postgres/sql/001_init.sql:8), so AGE is installed but unused. The relationships are relational tables. The "unused graph extension" is AGE. The GraphAnswer*.mjs group in modules/sdlc is wired into modules/sdlc/index.mjs and has tests, so it is connected but its use in an experiment is not determined.
- Hybrid search: src/core/search/PostgresSearchProvider.ts implements pgvector cosine (lines 96-99), ts_rank full text (170-174), hybridSearch (201) and RRF fusion (232). Unit tests for it not checked.
- Retrieval evaluation: committed gold fixtures exist (modules/sdlc/tests/fixtures/threeRepositoryGoldDataset.mjs; tests/fixtures/modules/temporal-portability/gold-phase3.json) with a runner (src/commands/retrieval-evaluate.command.ts). It measures ranking, not agent behaviour. Results not located.
- Token claims: src/core/context/ContextBundleService.ts:27 (ContextTokenBudget) and :63 (counts are deterministic whitespace units, not provider tokens). No measured token savings or agent-success comparison anywhere in the repo (searched .docs and docs).
- Stubs and dead code: src/core/search/NotImplementedSearchProvider.ts has no references outside its own file. 8 TODO/FIXME/not-implemented hits in src and modules/*/src. 20 aggregate audits disabled (scripts/test/audit-manifest.json; ledger .docs/test-failures/B0056-01-aggregate-20261113.md; 159 of 179 passed). 169 of 198 scripts/test files are referenced from package.json.
- Root: no README.md, no LICENSE. docs/ has 3 setup guides. Root init is an unexplained shell script.

CORRECTED VIEW OF ISSUES (hours are estimates)
Blocking before any publication:
1. Licence: add LICENSE and reconcile package.json "MIT" (owner decision; 1 h once decided).
2. Commit metadata: personal-mail author on all 28 commits and handle/home paths in messages; squash to a fresh initial commit with a neutral identity, or re-author (2-3 h, including tree comparison).
3. llm dependency: fresh clone cannot install unless the owner's repo is public and reachable; vendor the ILlmProvider interface or publish llm under a licence (3-6 h). Public status not determined (not fetched).
4. Owner decisions on the owner's handle (9 files plus schema URIs) and Janus references (20 files): publish, redact or keep (0.5 h decision, 1-2 h to apply).
5. Missing root README that states purpose and status (4 h, with step 09 claims checked against files).
Should-fix:
6. 767 home-path lines in 141 files (3 h).
7. Synthetic sk- fixture and literal DB-password fixtures (1-2 h; the sk- string may trip push-protection scanners).
8. Curate .docs (622 files, 6.5 MB), scripts/test phase audits (198), automation/ (64), modules/sdlc: keep, curate or archive (6-12 h; largest reputational lever).
9. Remove dead AGE (or add one real query) and NotImplementedSearchProvider; check the 8 TODOs (2-3 h).
10. Untrack .docs/current-task, .cline/ workspace files and .cline-iterate prompts (1 h); resolve the current-task conflict between SKILL.md section 1 and commit ae84a97 (0.5 h).
11. Fix 12 dossier status headers and the non-permitted B0022 value (1 h).
12. Verify whether node:24-bookworm-slim has git; add git to the Dockerfile if not (1 h).
13. Confirm @sap/xssec is absent from production installs (npm ls @sap/xssec --omit=dev) (0.5 h). Downgraded from blocking: a transitive licence does not constrain the repo's own licence and nothing redistributes node_modules.
14. Check research .docs for long verbatim excerpts (2 h).
15. Clean-clone install path, documented with embedding-key and Docker-image requirements (3-4 h).

BIGGEST REPUTATIONAL RISK: the first view is 6.5 MB of agent-generated phase plans, 198 phase-numbered audit scripts, 20 disabled audits and no README, which reads as unreviewed generated output, and the experiment's central claims (token saving, reduced overlooking) have no measurement.

THREE STRENGTHS A REVIEWER WOULD FIND
1. A clean clone typechecks, builds and passes 1,699 unit tests with no .env and no instance configuration (verified).
2. Design layering is concrete: record versioning enforced in SQL (sql/007_current_record_version_invariants.sql) and RecordService; schema validation; typed relationship definitions; a trusted module loader with source verification (src/core/modules/NodeModuleSourceVerifier.ts). Hybrid search with RRF fusion is real code (PostgresSearchProvider.ts:201-232).
3. Honest status accounting: dossiers separate IMPLEMENTATION_COMPLETED from COMPLETED_EVIDENCE_DOCUMENTED, and the aggregate audit ledger records the 20 disabled audits rather than hiding them.

NOT DETERMINED
- Whether the llm repository is public and installable (not fetched).
- Whether the Docker base image has git; whether docker/vector builds (not built).
- Whether the litteral DB passwords in test fixtures are live (unlikely; owner to confirm).
- Whether Janus and the owner's handle may be published (owner decision).
- Whether any research-doc excerpt is a copyright problem (not checked in full).
- Whether the sdlc repository is public and its URL (needed to support "addressed in the sdlc repo").
- Whether hybrid search and the GraphAnswer group have passing unit tests (not checked).
- Whether any experiment result exists outside the repo.
- Whether the search provider's tests cover RRF.

README OUTLINE (full text in README-outline.md). Sections: what Vector is; status and verification (typecheck/build/unit pass; 159 of 179 audits; DB and Docker not verified); architecture with file paths; the experiment and hypothesis; evidence and limits; repository map (product vs process); quickstart (only what step 10 verifies); licence (owner decision). Claims without evidence: "saves tokens" (no measurement; smallest experiment: same 10-20 tasks, graph bundle vs grep/whole-file context, provider-reported tokens and success against a labelled answer key); "stops overlooking related information" (no measurement; smallest experiment: seed a needed related record, remove it from one arm, measure recall); "addressed in sdlc" (needs the sdlc repo's URL and evidence); "knowledge graph" as a database feature (AGE unused; say relational typed relationships).

STATUS MESSAGES SENT: scan counts (after scans) and draft written.
