# Vector long-term-planning answers (repository audit)

**Audit date:** 2026-09-09  
**Primary rule:** executable checked-in code and tests take precedence over design prose. Status labels mean **IMPLEMENTED**, **PARTIAL**, **PLANNED**, **RESERVED**, **INFERRED**, or **NOT FOUND** as defined in `questions_01.md`.

## Executive summary

Vector is an **IMPLEMENTED** Node.js/TypeScript CLI plus reusable persistence/services layer for a versioned, namespace-scoped PostgreSQL knowledge store. It stores immutable record versions, direct/governed relationships, schemas, embeddings/search, module installations, assertions, and (in the current checkout) generic temporal lifecycle/projection structures. It is not an HTTP service, scheduler, agent host, mobile application, or source-control/CI authority. `package.json:4-9` calls it “A versioned semantic vector database CLI for coding agents”; `.docs/summary.md:5-14` correctly says that Git/CI/source/deployment remain external authorities.

The SDLC module is materially more than vocabulary: `modules/sdlc/index.mjs:51-63` registers snapshot/Git capture, observed run/result ingestion, review/evidence, clarification, handoff, gate, context/trace and audit commands. Nevertheless, actual agent orchestration, planned-commit readiness, role runners, inbox prioritization, remote API, notifications, access control, and multi-repository/cloud execution remain **PLANNED**—notably Phase 06 says unambiguously: “**no Phase 06 runtime capability exists today**” (`.docs/workflows/sdlc/phases/06/README.md:1-4`).

**Most important finding — AGE:** Apache AGE is an unnecessarily enforced deployment/startup dependency, not an implemented graph-runtime dependency. It is installed by migration `001_init.sql:6-8`, configured by Compose, reported by `healthCheck`, and required for `report.ok` (`PostgresStorageProvider.ts:81-90,190-198`), but no runtime code executes Cypher, `ag_catalog`, `create_graph`, AGE graph labels, or AGE functions. Graph/lineage traversal is relational/application-side (`GraphTraversalService.ts:8-26`; `lineage.command.ts:18`). AGE can be made optional after changing migration/readiness/development-test provisioning; pgvector cannot, because the schema and vector-search SQL use its type/operators/index.

**Documentation discrepancies:** Phase 03’s overview calls itself design-only (`phases/03/README.md:1-4`) despite present temporal commands, services, SQL tables, and audit scripts in the checkout. Conversely, Phase 02’s old `agent-workflows.md:3-10` still says target-state/not runtime-supported, while `phases/02/README.md:5-14` and `modules/sdlc/index.mjs` show significant implementation. The module catalog is the more precise availability source: its Phase-2 entries explicitly say runtime is limited to installed generic capabilities (`modules/sdlc/module-catalog.json:27-32,101-104`).

---

## 1. Current system boundary (Q1–10)

| Q | Answer and status | Evidence / tests |
|---|---|---|
| 1 | **IMPLEMENTED:** durable project knowledge/provenance: versioned records/schemas, relationships/assertions, namespace isolation, pgvector/FTS retrieval, import/export, module lifecycle, temporal views. | `.docs/summary.md:18-73`; `src/core/storage/postgres/sql/001_init.sql:25-112`; `package.json:15-64`. |
| 2 | **IMPLEMENTED boundary / PLANNED exclusions:** Vector does not own source content, Git/CI/issue/deploy truth, LLM hosting, shell execution, UI, secrets, merge/deploy, or scheduler. | `.docs/workflows/sdlc/phases/06/README.md:31-34,81-88`; `.docs/workflows/sdlc/phases/02/agent-workflows.md:12-14`. |
| 3 | **IMPLEMENTED CLI/library only. NOT FOUND** HTTP/gRPC/daemon/server. **PLANNED** module role CLI—not a network runtime. | `package.json:6-14`; no production HTTP framework dependency (`package.json:88-93`); Phase 06 role proposal `README.md:60-69`. |
| 4 | **IMPLEMENTED local assumptions:** CLI discovers commands from its installed filesystem; config scans cwd/home; trusted module paths are local; snapshot/Git commands run local `git` in a worktree. | `src/cli/main.ts:32-69`; `resolveConfig.ts:95-115`; `SnapshotCommands.mjs:10-19`. |
| 5 | **IMPLEMENTED location-independent DB core:** `pg.Pool` uses a database URL from host/port/SSL and all storage services use SQL/transactions. It can connect to a reachable remote PostgreSQL compatible with migrations/extensions. | `PostgresStorageProvider.ts:24-31,207-245`; `resolveConfig.ts:159-163`. |
| 6 | **IMPLEMENTED:** yes—migration SQL read, local config, command/module discovery/import, JSON command-file/import/export, and SDLC snapshot/Git inspection. Core record CRUD itself does not require a project checkout. | `PostgresStorageProvider.ts:34-46`; `main.ts:32-55`; `SnapshotCommands.mjs:12-25`. |
| 7 | **PARTIAL:** core only ingests supplied observations; SDLC directly invokes local Git for snapshot, ref observation, and commit projection. It does not manage repositories or mutate Git. | `SnapshotCommands.mjs:10,16-25,63-70`; `GitWorktreeCaptureProvider` tests prove bounded argv/redaction. |
| 8 | **IMPLEMENTED:** Vector does not run builds/tests. It stores caller-observed runs/results; `executed-not-recorded` is explicitly nonpersistent/retryable. | `LifecycleViewCommands.mjs:4-5`; Phase-2 commands contract `commands.md:18-21,68-70`; `LifecycleViewCommands.test.ts`. |
| 9 | **Existing interfaces:** CLI JSON/dry-run/command files; schemas/relationships; snapshots/Git ingest; observed CI run/evidence/review ingestion; external locators/digests. **NOT FOUND:** native issue-tracker/CI webhooks, Git provider API, MCP or event bus. | `main.ts:224-251`; `RunIngestionCommands.mjs:12-29`; `SnapshotCommands.mjs:62-72`. |
| 10 | **Requires significant new architecture:** authenticated multi-tenant HTTP/gRPC API, request identity/authorization, API-safe error/correlation/idempotency handling, event/outbox/callbacks, service lifecycle/health endpoints, rate limits/audit and worker integration. Reuse services/DTOs, not CLI process startup. | CLI composition boundary `runtimeStartup.ts:49-105`; Phase-06 proposed contracts `role-runners-cli.md:18-61`. |

## 2. PostgreSQL, pgvector, Apache AGE (Q11–20)

### pgvector

**IMPLEMENTED code paths:**
1. Migration creates `vector` extension and `record_versions.embedding vector(1536)` (`001_init.sql:6-8,66-74`).
2. Migration creates the partial HNSW cosine index (`002_indexes.sql:6-13`).
3. `PostgresSearchProvider.vectorSearch()` uses `$1::vector` and `<=>` cosine distance (`PostgresSearchProvider.ts:29-107`); `hybridSearch()` composes vector and FTS results (`196-260`).
4. Writes/embedding generation populate the embedding field through the record/embedding services (covered by `tests/unit/search/PostgresSearchProvider.test.ts`, `tests/unit/embeddings/OpenRouterEmbeddingProvider.test.ts`, `scripts/test/semantic_search_test.js`).
5. health/doctor detects the extension (`PostgresStorageProvider.ts:54-90`; `tests/integration/PostgresStorageProvider.integration.test.ts:540-549`).

Without pgvector, migration fails creating the typed column/index and semantic/hybrid search cannot run. Keyword search and relational record/relationship functions are conceptually independent, but current startup/migration readiness treats the installation as unhealthy/unusable. This is **IMPLEMENTED** required functionality.

### AGE

**All executable AGE references (and no others found):**

* provisioning: `docker/postgres/Dockerfile:13-25`, `docker/postgres/initdb/00-vector-databases.sh`, `compose.yaml:6,13`;
* migration: `CREATE EXTENSION IF NOT EXISTS age` in `src/core/storage/postgres/sql/001_init.sql:8`;
* health DTO/query/check: `src/core/contracts/StorageProvider.ts`, `PostgresStorageProvider.ts:54-90,190-198`;
* test provisioning/assertions: `scripts/test/module_runtime_test.js:132`, `tests/integration/PostgresStorageProvider.integration.test.ts:549`, `tests/unit/PostgresStorageProvider.test.ts:279-339`, and fixtures for doctor/init/context.

**NOT FOUND:** `cypher`, `ag_catalog`, `create_graph`, `load 'age'`, AGE labels, graph projection SQL, AGE functions, or AGE-specific table/triggers. Therefore Q13 has the above list only; no AGE-specific query path exists. Q14: AGE is **PARTIAL/unnecessarily enforced**, provisioned/readiness-required in anticipation, not needed by implemented relationship traversal. Q15: removing AGE causes `001_init.sql` and any integration/audit setup that calls `CREATE EXTENSION age` to fail; health/doctor becomes unhealthy because `report.ok` requires `extensions.age`; the named unit/integration assertions above fail. Record CRUD, relational relationships, `lineage`, `explain`, `sdlc context`, and pgvector search contain no AGE call to fail after the readiness check is relaxed.

Q16–18: CLI startup does not separately issue an AGE probe, but every normal runtime migrates and health/doctor explicitly checks it. `doctor` requires it only because `healthCheck().ok` requires *all* extensions. No AGE graph migration exists. Make extension creation and `extensions.age` optional/diagnostic, remove AGE from `report.ok`, and provide non-AGE development/CI images; this does not alter implemented graph behavior. Q19: `lineage` delegates to relational `RecordService`; `explain` lists direct relational links and optional FTS score (`explain.command.ts:46-62`); bounded current-state context uses application BFS (`GraphTraversalService.ts:8-26`), not recursive SQL or AGE. Q20: **INFERRED/PLANNED only**—deeper relationship traversal is discussed in research/Phase 5+, never specified as an AGE implementation commitment.

---

## 3–4. SDLC model, agents, scheduling, and planning/design (Q21–79)

**Q21–34 (schemas/records/relationships):** The SDLC module has **IMPLEMENTED** installed schemas/policies and commands, but individual availability matters. `module-catalog.json` marks Phase 1 records such as `requirement`, `decision`, `work-item`, repository, feature and code-artifact as enabled; it marks execution/clarification/snapshot/evidence definitions Phase 2 enabled with the limiting statement “runtime behavior remains limited to installed generic capabilities”; and marks build/component/deployment/release etc. `future-reserved` (`module-catalog.json:7-32,63-104`). Do not infer an entity/service from a schema.

Implemented planning representations are ordinary versioned records plus governed direct links. `sdlc requirement plan`, `change plan`, `validation plan`, and `work implement` construct declarative mutation plans (`PlanningConvenienceCommands.test.ts`); `sdlc relate` validates predicates/endpoints/cycles and `sdlc context` returns bounded related current state (proof: `scripts/test/sdlc_module_test.js:B2–B7`). `decomposes`, `dependsOn`, `produces`, `validates`, `implements`, `clarifies`, and `supersedes` policy vocabulary can represent hierarchy, prerequisites, artifacts, criterion links and decisions, subject to catalog availability. No implemented scheduler interprets them as “next work.”

**Q35–45 (agent profiles/roles):** **NOT FOUND** a persisted agent-profile registry, capability grants, agent assignment/lease, LLM session management, or autonomous loop. **PLANNED** Phase 06 names planner/explorer/implementor/test/reviewer/QA/human-clarifier roles and proposes typed role commands (`role-runners-cli.md:20-61,132-162`). These are design artifacts, expressly unavailable (`Phase 06 README:92-98`). Current actor objects are provenance fields (`ClarificationCommands.mjs:3-6`; run schema `execution-run.definition.json:77-103`), not authentication/authorization.

**Q46–65 (work decomposition/scheduling):** **PARTIAL model, NOT FOUND orchestration.** A work-item hierarchy and dependency edges can be persisted and queried; mutation plans are transactional and have idempotency support. There is no readiness scheduler, dependency resolver, queue, worker, parent/child run model, durable workflow/state machine, Temporal, or background service. The only “what next” capability is calling commands/reads externally. Phase 06 proposes planned commits, readiness evaluation and prioritized questions (`phases/06/README.md:25-29,36-55`; `human-decision-inbox.md:18-60`). Keep scheduling outside Vector.

**Q66–79 (planning/design fidelity):** **PARTIAL.** Requirements can contain acceptance criteria; decisions can contain alternatives, and record versions preserve prior versions. Direct `supersedes`/lineage links plus version history provide a basis to retain rejected/superseded material. Exact schema/version references exist in `record_versions` (`001_init.sql:55-59`) and Phase-2 contracts demand exact qualified refs. But there is no generic planning artifact version-selection policy, no automatic stale-context prevention, no dedicated design-alternative comparison/evaluator, no explicit ordering separate from dependency, and no automatic acceptance-criterion-to-evidence engine beyond module-specific planned/implemented evidence assertions. Agents must use exact references and re-query; the proposed Phase-06 freshness/readiness mechanism is not runtime.

---

## 5–8. Clarification, runs, retrieval, and environments (Q80–133)

### Clarification / human in loop (Q80–97)

**IMPLEMENTED lifecycle:** `sdlc clarify ask` creates a versioned multi-question record; `list` and `show` read it; `answer`, `cancel`, and `reopen` update by creating a successor record version with optional expected-version CAS. The implementation is in `modules/sdlc/src/ClarificationCommands.mjs:1-6`; the schema provides request status, requester/intended answerer, stable question ID/text/rationale/required/format/affected exact refs/gates/state and attributed answer value/actor/time (`sdlc-record-clarification-request.definition.json:62-88,149-210`). Prior versions preserve answers. The module audit flags duplicate IDs, orphan requests, open required questions, non-human answers and missing assumptions (`ClarificationAuditProvider.test.ts`).

**IMPLEMENTED but limited gates:** `sdlc gate check` is a pure, caller-input-driven evaluation. It blocks only an open required question whose `blocksGates` includes the selected gate; it does not fetch clarification records, mutate a run, signal subscribers, or resume work (`ClarificationGateCommands.mjs:1-3`). Thus gate enforcement remains the caller/orchestrator’s job. There is no blocked execution-run state, event/webhook/notification/subscription/callback, poll endpoint, mobile/backend API, or automatic resume (**NOT FOUND**). An external service can submit a CLI `sdlc clarify answer` with expected version, but there is no HTTP API or explicit idempotency key for answers; retry behavior is CAS conflict rather than proven idempotent submission. Approval/rejection is not a distinct general command; cancel/reopen/answer exist. Phase 06 plans inbox priority, defer/reject and human-attributed responses but says these extensions are not current (`human-decision-inbox.md:62-95`).

### Execution runs and durable workflow (Q98–110)

**IMPLEMENTED observation model:** an `execution-run` denotes a caller-observed invocation (test/build/review/migration/analysis), source authority/idempotency identity, actor, invocation time, command/tool, completeness and optional external artifact locator/digest—not an LLM session or workflow attempt (`sdlc-record-execution-run.definition.json:62-123`). An `execution-result` is its normalized outcome/scope/external artifact (`execution-result.definition.json:62-137`). `sdlc run ingest` creates/reuses deterministic run/result records based on authority and idempotency key and reports conflict on mismatching existing payload (`RunIngestionCommands.mjs:7-29`; proof `scripts/test/sdlc_evidence_test.js:B4–B5`).

No parent/child runs, checkpoint/resume, durable agent state, leases, retry policy, queue/concurrency semantics, or generic external workflow ID link is implemented. The external engine must retain workflow definition/version, queued/running/blocked/retry state, task leases, checkpoint/prompt/tool state, sandbox identity, and resume signals. Write back Vector facts: actor/correlation, exact context/snapshot, input/output digests/locators, execution/result/review/evidence, Git/CI IDs, decision/clarification links and immutable receipts. External IDs are available as generic external-system refs/schema fields, not a completed Temporal/GHA integration.

### Context/retrieval (Q111–122)

**IMPLEMENTED:** agent callers choose retrieval. Generic semantic, keyword and hybrid search use pgvector/FTS/filtering; `sdlc trace` delegates to `currentContext.get` and returns bounded direct state, marked `inferred:false` (`LifecycleViewCommands.mjs:5`; `PostgresSearchProvider.ts:29-107,196-260`). `sdlc context`/BFS is explicit relationship traversal with defaults depth 3/nodes 100/paths 100 (`GraphTraversalService.ts:1-26`). `lineage` is bounded separately. This is direct/current graph plus similarity/keyword, not recursive authoritative work-item context assembly.

**NOT FOUND:** a retrieval policy that treats semantic results as authority, recursive scope-aware aggregation of requirements/decisions/runs/clarifications, persisted context snapshots, context budget/ranking strategy, summaries/compression, or automatic stale-embedding migration. Some embedding metadata/text hash exists (`001_init.sql:66-73`; `002_indexes.sql:45-47`), but no demonstrated re-embedding orchestration for model/dimension/schema changes. Deeper AGE/Cypher is at most **INFERRED future optimization**, not required for bounded relational traversal.

### Agent environment/security (Q123–133)

**PARTIAL:** no agent executor, Docker/Kubernetes/VM/serverless sandbox design, worktree allocator, credentials broker, agent command permission model, or network/filesystem/Git/CI/cloud permissions. SDLC snapshot capture directly runs `git` locally but enforces trusted-root containment, argv invocation, timeout/buffer and redaction (`SnapshotCommands.mjs:10-25`; `GitWorktreeCaptureProvider.test.ts:9-19`). `--dry-run` plans mutations but is not an authorization token (Phase 1 commands doc warning, `.docs/workflows/sdlc/phases/01/commands.md:56`).

External command modules are executable imports. Custom/built-in discovery imports filesystem code (`main.ts:32-55`); trusted module loading/integrity controls reduce but do not eliminate multi-tenant risk (`runtimeStartup.ts:49-105`; Phase-1 interfaces `interfaces.md:204-216`). In cloud, run only reviewed/immutable module artifacts in a trusted runtime; do not permit tenant-provided module paths.

---

## 9–16. Service, multi-tenancy, security, operations, tests (Q134–212)

**Service suitability (Q134–146):** reusable seams include `RecordService`, schema/relationship/assertion/mutation-plan services, `PostgresStorageProvider`, format-independent command `run()` functions, module registry and DTOs. CLI parsing/output is reasonably separated by adapters/context, but `main()` reads `process.argv`, recursively reads/imports local files, logs to console and sets `process.exitCode` (`main.ts:72-251`), so wrap services rather than embed `main`. PostgreSQL pooling already exists (`max:10`) and transactions are per `withTransaction` callback (`PostgresStorageProvider.ts:24-31,217-245`). A singleton process can share a pool, but no proof exists for concurrent multi-user namespace isolation, service auth, long-lived module reload, cancellation or request-scoped configuration. No HTTP API/versioning/rate limits/pagination guarantee exists.

**Multi-tenancy (Q147–159):** namespaces are **IMPLEMENTED logical isolation**, with `namespace` in core tables and foreign key (`001_init.sql:10-37,40-54,83-99`). This is not tenant identity, RLS, authenticated authorization, quota, encryption boundary, or cross-namespace sharing model. Several policies explicitly defer cross-namespace authorization to Phase 4 (`phases/01/README.md:52-58`; Phase 2 `README.md:68-71`). A cloud design needs tenant/project mapping, RLS or separate DBs, authenticated principals, service-only DB credentials, quotas, audit, retention/deletion/backup policy and safe namespace provisioning.

**Security/provenance (Q160–188):** **PARTIAL.** Secrets are supplied by env/config and may be exposed to local child process environment; run ingestion rejects secret-looking command/result text (`RunIngestionCommands.mjs:3-5,20`) and Git capture redacts remotes. Actor-shaped fields and source authority are provenance, not verified identities. Mutation receipts/version history and `created_by` exist, but attribution is caller-controlled; no login/RBAC/API keys/tenant authorization/prompt-injection policy/audit-event stream. The Phase-2 design supplies strong intended controls—allowlisted capture, redaction, argv, limits, external raw-log locators and actor distinctions (`agent-workflows.md:232-245`)—but deploy them in a trusted ingestion/API layer. Administrators should manage namespaces/modules/schema/policies/migrations/exports; agents should have least-privilege scoped record/proposal writes; humans should make approvals/answers; CI should ingest signed/attested observations.

**Operations (Q189–200):** logging is console-oriented with configurable text/format setting; no proven structured correlation trace/metrics/tracing. `doctor` reports DB/extensions/tables/module/assertion/temporal projection/backfill health (`PostgresStorageProvider.ts:54-204`), useful for readiness but currently assumes extensions and a configured local-style DB. JSONL export/import is an application transfer feature, not a substitute for managed PostgreSQL PITR/logical/physical backups; use database backups for full consistent recovery, especially extensions/indexes/history. Migrations replay idempotently at every CLI start under an advisory lock (`PostgresStorageProvider.ts:34-51`); this is safe for local concurrent startup but not a zero-downtime/rolling-deploy migration protocol. No compatibility/version negotiation is implemented.

**Tests/readiness (Q201–212):** PostgreSQL integration/audit scripts exist: storage provider integration, semantic search, namespace/schema/relationship/lineage/doctor/concurrent-writer audits, SDLC module/evidence audits and temporal scripts (`package.json:15-64`). pgvector is required by storage/semantic tests. AGE tests only assert/provision/readiness as listed above; none test AGE graph behavior. Temporal correctness, SDLC snapshot/run/evidence/clarification and concurrent writers have targeted tests, but no load tests, cloud failure/partition tests, managed-Postgres compatibility matrix, service auth/RLS tests, webhook/idempotent delivery tests, scheduler/retry/resume tests, isolated-worker tests, or representative large-project benchmark dataset were found. Those are the highest deployment risks.

---

## 17. Roadmap synthesis (Q213–220)

**Explicit plans:** Phase 1 module governance; Phase 2 traceability/evidence/Git snapshot and observation; Phase 3 bitemporal lifecycle/projections; Phase 4 federation/cross-namespace authorization; Phase 5 retrieval optimization; and proposed Phase 06 planned commits, role runners, readiness/prompt compilation and human decision inbox. Sources: `.docs/workflows/sdlc/plan.md:8-20`, `phases/01/README.md:39-58`, `phases/02/README.md:57-72`, `phases/03/README.md:8-48`, `phases/06/README.md:23-98`.

No explicit plans were found for a cloud HTTP service, mobile client, push notifications, Temporal/another named workflow engine, Kubernetes agent sandboxes, MCP server, webhooks/event bus, or complete authentication/multi-tenant authorization implementation. Phase-06 is a control-plane *proposal*, and explicitly keeps external effects outside transactions (`README.md:31-34`; `role-runners-cli.md:11-14`). The apparent end-state is **INFERRED**: Vector as PostgreSQL-backed versioned SDLC knowledge/provenance/policy ledger, with external agent runtime, workflow scheduler, Git/CI, user-facing API/mobile and notifications.

## Implemented vs planned matrix

| Capability | Status | Current implementation | Explicit plan | Gap |
|---|---|---|---|---|
| Versioned knowledge graph | IMPLEMENTED | PostgreSQL records, schemas, governed relationships, assertions | layered bitemporal graph | richer temporal/federation views |
| Semantic retrieval | IMPLEMENTED | pgvector HNSW + FTS/hybrid | Phase 5 optimization | freshness/ranking/context policy |
| Git snapshots/observations | IMPLEMENTED | local Git capture/observe/ingest | broader federation | remote provider integration |
| Run/result/review/evidence ingestion | IMPLEMENTED | caller-observed, idempotent run ingestion | evidence model | actual executor/CI adapters |
| Clarifications/gate query | PARTIAL | versioned ask/answer/cancel/reopen; caller-input gate check | Phase-06 inbox | notifications, durable blocked/resume |
| Agent profiles/role runners | PLANNED | actor provenance only | Phase 06 | implement roles/capabilities |
| Work scheduling/durable workflows | NOT FOUND | links only | Phase-06 readiness concepts | external scheduler/queue/state |
| Remote service/mobile | NOT FOUND | CLI JSON only | no concrete service/mobile plan | API/auth/eventing/UI |
| AGE graph traversal | RESERVED/NOT FOUND | extension/readiness only | deeper traversal rationale | justify then implement or remove AGE |

## Agentic SDLC workflow reconstruction

**Implemented usable loop:** external agent/human creates requirements/decisions/work/test records and governed links → captures a local trusted Git snapshot or ingests external Git/CI observations → executes tools externally → ingests run/result/review/evidence with exact IDs/digests → uses `sdlc trace/context`, `gate check`, history/relationships/search to decide next action → creates versioned clarification and later records an answer → external caller retries/resumes. The evidence is `modules/sdlc/index.mjs:51-63`, `SnapshotCommands.mjs`, `RunIngestionCommands.mjs`, `ClarificationCommands.mjs`, and `LifecycleViewCommands.mjs`.

**Envisioned loop (PLANNED):** idea → requirements/decisions/tests → consistency review → work items/planned commits → design/exploration → clarification/pattern choice → readiness → deterministic prompt → isolated implementation agent → Git/snapshot + validation ingestion → review → completion (`phases/06/README.md:36-44`). The planner/implementor/tester/reviewer/QA role ordering is detailed in `role-runners-cli.md:132-162`; it is not execution evidence.

## Human-in-the-loop analysis

Today Vector durably stores a question, intended answerer, exact affected refs, gates, assumptions and attributed answer history. It can expose a deterministic, *input-supplied* gate result and a stateless handoff envelope. It lacks the crucial cloud loop: persistent work blocked state; subscriptions/outbox; authenticated human endpoint; mobile/push/voice UX; answer idempotency/deduplication; workflow correlation/lease; and scheduler resume. A mobile/backend must therefore poll/query (or, preferably, consume a future transactional outbox), submit an authenticated expected-version answer through a new API, and signal the external workflow engine; Vector should record the answer/decision/provenance but must not become the scheduler.

## Cloud constraints and recommended boundaries

* **PostgreSQL:** managed PostgreSQL supporting pgvector and the selected vector dimension/HNSW; TLS, private networking, backups/PITR, migration owner credentials, connection limits/pooling. Do **not** require AGE unless future Cypher features justify self-managed PostgreSQL.
* **Vector application/API:** stateless authenticated service wrapper, request/actor/correlation IDs, scoped transactions, RLS/separate tenant DB decision, rate limits, audit/outbox, versioned API; no tenant-controlled executable modules.
* **Agent workers:** isolated ephemeral worktrees/clones/containers, short-lived least-privilege credentials, constrained network, explicit Git/CI adapters, immutable artifact/log storage and cleanup.
* **Orchestrator:** owns queues, dependency scheduling, leases, retries, checkpoints, cancellation, blocked/resume, parallelism and workflow timeouts; writes provenance to Vector.
* **Mobile/backend + notifications:** owns identity/session/authorization, operator inbox UI, push/mobile/voice delivery, webhook retry/dedup and resume signal. It calls Vector through the API and never accesses DB credentials directly.
* **Git/CI:** remain source/build authority. They execute and attest; Vector records normalized observations, exact snapshot/locator/digest and applicability—not inferred success.

## Interface inventory

**Useful now:** PostgreSQL storage/transaction interface; record/schema/relationship/assertion/mutation-plan services; JSON CLI envelopes and dry-runs; command registry/module contract; JSONL transfer; semantic/keyword/hybrid search; Git snapshot/ref/commit commands; run/evidence/review/clarification/handoff/gate/trace commands.

**Design next:** authenticated REST/gRPC API; service identity and RBAC/RLS; command/service request DTOs without CLI coupling; event/outbox plus webhook subscription; workflow/run external references, idempotency and status model; agent profile/capability policy; context snapshot/selection policy; sandbox/Git/CI adapter contracts; notification/mobile answer contract; metrics/tracing/audit-log and migration compatibility protocol.

## Prioritized gap analysis

1. **P0:** remove or optionalize AGE readiness before selecting managed PostgreSQL; retain pgvector requirement.
2. **P0:** build authenticated service/API and tenant authorization boundary before exposing remote agents/users.
3. **P0:** add external durable orchestrator and transactional event/outbox integration; do not embed it in Vector.
4. **P1:** implement durable blocked-work/clarification-to-resume contract and mobile notification/backend.
5. **P1:** define agent profiles, capability policy and isolated execution adapter; never trust imported module code from tenants.
6. **P1:** complete context selection/freshness/exact-version snapshot rules.
7. **P2:** managed-cloud, load, recovery, RLS and security test matrix; benchmark real project corpora.
8. **P2:** evaluate AGE/Cypher only with demonstrated deep-traversal workloads.

## Open architectural questions

1. Is the desired tenant isolation RLS/shared database, database-per-tenant, or deployment-per-tenant—and what cross-project sharing is permitted?
2. Which external orchestrator owns workflow identity, retry/lease semantics, and resume delivery?
3. What identity/authority mechanism proves a mobile human answer rather than accepting caller-provided `actor.kind`?
4. What pgvector dimension/model migration, embedding reindex and stale-record policy is operationally acceptable?
5. Which managed PostgreSQL offering meets pgvector performance/backup needs, and is any future AGE/Cypher workload strong enough to justify sacrificing that option?
6. What security boundary and retention policy applies to snapshots, prompts, raw logs, external locators and agent credentials?