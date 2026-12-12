# Evidence

What this plan rests on, and what it does not know. Read on 2026-12-12 at the commits named in
[README.md](README.md). Citation prefixes: none for this repository, `sdlc:` for the sdlc repository,
`habits:` for `vector-module-habits`.

Only files were read. No test, migration, instance command or container was run. One sdlc command was run,
read-only, in the sdlc repository: `work-item list --json`.

## Facts the design depends on

### The work queue

| # | Fact | Source |
| --- | --- | --- |
| 1 | A work definition today is an `AgentWorkDefinitionContribution` from a module; it must select a model and supply context, system prompt and prompt components | `src/core/agentWork/contracts.ts:92-109`, `:152-167`; `src/core/agentWork/AgentWorkDefinitionAdmission.ts:88`, `:104-106` |
| 2 | Component ids must begin with the contributing module's id | `AgentWorkDefinitionAdmission.ts:99`, `:153` |
| 3 | The core module has no entrypoint: `modules/core` holds `module-catalog.json` and `schemas/` | directory listing |
| 4 | Triggers are record events and relationship events | `contracts.ts:15-20` |
| 5 | The readiness cycle handles one namespace and discovers targets from journal changes, at most `maxTargetsPerSourceChange` per change | `src/server/agentWorkReadinessCycle.ts:115`, `:147-200`, `:196` |
| 6 | Only the readiness outcome `auto-dispatch` is queued | `src/core/workflow/PostgresWorkflowProjectionRepository.ts:45`, `:81` |
| 7 | One active queue entry and one active attempt per exact target; a claim deactivates the entry; expiry and release reactivate it | `src/core/storage/postgres/sql/038_workflow_readiness_projection.sql:62`; `039_workflow_attempt_leases.sql:47`; `src/core/workflow/PostgresWorkflowAttemptRepository.ts:49`, `:83-86`, `:112` |
| 8 | Waits belong to a leased attempt; AgentWork enters one only for the `question` outcome; satisfying a wait reactivates the queue entry | `045_workflow_waits.sql:9`; `src/core/agentWork/materialization.ts:127`, `:134-141`; `src/core/workflow/WorkflowWaitRepository.ts:41-52` |
| 9 | The worker has two modes, both model-driven; structured completion is unavailable without a configured runtime module | `src/runner/AgentWorkerExecutionMode.ts:1`; `src/runner/AgentWorkerRuntimeFactory.ts:60-69`, `:92` |
| 10 | The queue stores no repository or branch | `056_workflow_queue_without_repository_scope.sql:1-7` |
| 11 | The dispatch refactor (declarative definitions, `core.readiness.record`, shell invocation, exit-code dispositions, AgentWork as invocation kind `agent`) is a document; no code implements it | `.docs/work-queues/work-queue-dispatch-refactor.md`; no match for `WorkQueueDispatch` under `src/` or `tests/` |
| 12 | Module installation writes schema records by SQL and appends no journal change | `src/core/modules/PostgresModuleInstallationService.ts:117-137`; no occurrence of `journal` in that file or in `PostgresModuleInstallationRepository.ts` |
| 13 | Record creation and versioning append journal changes | `src/core/storage/RecordService.ts:632`, `:1045` |

### Records, schemas, modules

| # | Fact | Source |
| --- | --- | --- |
| 14 | A record whose type has no schema is accepted unvalidated | `src/core/schemas/SchemaResolver.ts:66-73` |
| 15 | Only records of kind `user` and `imported` are queued for embedding | `src/core/embeddings/EmbeddingQueueWriter.ts:67` |
| 16 | The embedding column has 1536 dimensions | `src/core/storage/postgres/sql/001_init.sql:73` |
| 17 | Domain modules are separate repositories named `vector-module-<id>`; only `modules/core` is in Vector | `src/core/modules/moduleLocations.ts:12-17`; directory listing |
| 18 | Installation checks source trust and integrity, audits definitions, refuses a second schema for a governed type, and requires a plan for incompatible changes | `src/core/modules/NodeModuleSourceVerifier.ts:22-37`; `src/core/modules/ModuleDefinitionPreflight.ts:18-36`; `PostgresModuleInstallationService.ts:74-85`, `:100-111`, `:125-126` |
| 19 | The server installs no module by itself | `docs/local-instance.md` (line 120) |
| 20 | Catalog sizes: habits 3 record types and 2 relationship types; personal 1 and 0; sdlc 35 and 30; temporal-portability-audit 0 and 5 (installable entries) | each repository's `module-catalog.json`, counted by script |

### Relationships

| # | Fact | Source |
| --- | --- | --- |
| 21 | Definition resolution: exact predicate, namespace default, core default; the core default is permissive | `src/core/relationships/PostgresRelationshipDefinitionResolver.ts:6`, `:16-19`; `.docs/decisions.md`, D5 |
| 22 | The cross-namespace authorization policy in use denies every pair | `src/core/relationships/crossNamespacePolicy.ts:87-107`; `src/core/cli/ContextFactory.ts:148` |
| 23 | Semantic link proposals exist, are same-namespace, need both records embedded, and can be accepted only into an `asserted` predicate | `src/core/retrieval/SemanticLinkProposalService.ts:57`, `:77-91`, `:143` |

### sdlc

| # | Fact | Source |
| --- | --- | --- |
| 24 | No agent runs `sdlc work-item new`; agents write drafts, the user approves, the request filer files | `sdlc:SKILL.md` §3.1 (line 380), §3.8 (line 1143); `sdlc:.claude/hooks/sdlc-agent-guard.mjs:18-21`, `:996` |
| 25 | Draft location, states, format, and the `Request-Draft: <key>` line | `sdlc:SKILL.md` §3.8; line 1190 |
| 26 | `sdlc --repository <name>` selects another registered repository | `sdlc:src/cli/main.ts:18-19`; `sdlc:README.md` |
| 27 | The human-questions inbox: schema and read commands exist; write commands do not | `sdlc:schemas/human-question/v1/human-question.schema.json`; `sdlc:src/cli/commands/question/` (two files); `sdlc:SKILL.md:278-281` |
| 28 | `origin.agent` and `origin.stage` of a question are closed lists of sdlc's own agents and stages | the schema, `$defs/Origin` |
| 29 | WI-0206 (`ask`, `answer`, `resolve`, `withdraw`) is `active`; WI-0312 `active`; WI-0311 `planned`; WI-0200 `written` | output of `sdlc work-item list --json`, 2026-12-12 |
| 30 | Neither Vector nor any of the four module repositories is bound to sdlc | no `.sdlc/` directory in any of them, listed 2026-12-12 |

### The roadmap

| # | Fact | Source |
| --- | --- | --- |
| 31 | The release plan: sdlc first; work as sdlc work items; queues independent of repositories; the queue and agent work layer reviewed before repair | `.docs/release-to-github/README.md:15`, `:18`, `:23`, `:60`, `:79` |

## A disagreement between two sdlc documents

`sdlc:.docs/inter-repository-notifications.md` (fact 11) says the agent guard allows `work-item new` to
the planner, implementer, reviewer, integrator and steward. `sdlc:SKILL.md` §3.1 and §3.8 and the guard's
own source (`sdlc-agent-guard.mjs:18-21`, `:996`) say no agent runs it. The guard source is the code, so
this plan follows it and treats the older document as out of date on that point. Its statement that the
command can file in another repository through `--repository` is consistent with `src/cli/main.ts` and
is used here only as a description of what the command can do.

## Not verified

1. Whether a process that is not an sdlc agent is meant to write request drafts into a repository's
   `requires-approval/` directory. The format is documented; an external writer is not.
2. Whether the Vector runtime container can reach the module repositories or the sdlc home. The plan
   assumes it cannot and puts that work on a host worker.
3. How a required-relationship rule with enforcement `error` behaves at write time: whether a record can
   be created before its required edge exists. Only the type (`relationshipDefinition.ts:35-47`) and the
   lint code were read.
4. Whether the activation and cursor tables are keyed by namespace in the way the TypeScript types
   suggest (`src/core/agentWork/activation.ts:15-40`); migration 051 was skimmed, not read in full.
5. Whether relationship-definition installation appends journal changes. Only the schema path was read
   (fact 12).
6. Whether schema records ever receive embeddings by a path other than the queue writer.
7. Whether the derived retrieval document store can hold type descriptions
   (`src/core/retrieval/contracts.ts`).
8. Whether `requestedBy: vector-intake` and `fromRepository: vector` would be accepted by every sdlc
   stage that reads them.
9. The behaviour of any of this code when run. Nothing was executed; several audits were disabled as of
   2026-11-13 according to `.docs/release-to-github/README.md:29`.
10. Any threshold in this plan. All are starting values without measurement.
11. `vector-module-personal`, `vector-module-sdlc` and `vector-module-temporal-portability-audit` beyond
    their catalogs and top-level listings.
