# B0053 — Make Vector a service-managed asynchronous runtime
## STATUS: IMPLEMENTATION_COMPLETED

## Objective

Convert Vector from a manually started HTTP runtime plus process-per-command CLI into a
service-oriented local application with one authoritative long-running `vector-server`, thin
CLI clients, durable asynchronous operations, automatic queue processing, restart-safe
AgentWork coordination, and independently restartable agent workers.

The intended local topology is:

```text
PostgreSQL
    ↑
vector-server.service
    ├── vector CLI/API clients
    └── vector-agent-worker.service(s)
```

The server is authoritative. Multiple workers may intentionally load-share through durable
leases. Multiple authoritative servers for one database are not supported by this bugfix.

## Observed defect

The current Vector HTTP process is long-running but is not yet a service-managed asynchronous
runtime:

- `/home/michael/src/personal/vector/src/server/main.ts` starts one process-scoped runtime and
  HTTP listener, but no background embedding or AgentWork supervisor.
- `/home/michael/src/personal/vector/src/server/httpServer.ts` awaits command execution and
  serializes requests behind one in-process promise queue; a caller remains attached to a
  long-running command until it completes.
- `/home/michael/src/personal/vector/bin/vector.js` starts a fresh local CLI runtime for each
  invocation. It is not an HTTP client of the running server.
- `/home/michael/src/personal/vector/src/commands/embeddings-process.command.ts` creates an
  `EmbeddingWorker` only when an operator explicitly invokes the command.
- AgentWork, workflow leases, and `PullWorker` contracts exist, but no long-running worker
  process is composed and no server-side readiness loop starts at runtime.
- The Vector and Janus deployments have no committed systemd/service-manager definition, and
  the current containers were observed with restart policy `no`.
- A second server started on another port could connect to the same database without an
  authoritative-server singleton boundary.

Consequently, a caller that posts a large batch and then exits does not by itself leave a
process responsible for draining the durable queues. A later manually started process may
perform unrelated work, and two manually started server processes are not distinguished as
one authority versus an accidental duplicate.

## Scope

- Define and enforce the `vector-server` / client / worker process boundary.
- Prevent multiple authoritative servers from serving the same database identity.
- Add a typed local server/client transport without duplicating domain behavior.
- Route normal CLI use through the already-running server; retain explicit local recovery mode.
- Add durable asynchronous operation submission/status for long-running administrative work.
- Start embedding processing from a managed runtime rather than from a caller request.
- Start AgentWork readiness/reconciliation from the authoritative server.
- Add the narrow worker registration, claim, lease, manifest, and result lifecycle needed by a
  restartable agent worker.
- Package health, graceful shutdown, and service-oriented configuration.
- Prove caller termination, server restart, worker restart, durable queue recovery, and the
  absence of competing authoritative servers.

## Explicit non-goals

- No multi-server HA, leader election, or cross-host consensus.
- No public Internet API or tenant authentication redesign.
- No arbitrary shell, executable-path, Docker, or process-execution endpoint.
- No module-owned PostgreSQL DDL or migration.
- No replacement queue or lease model parallel to existing embedding/workflow authority.
- No Janus deployment or Janus module implementation in this repository.
- No claim of live provider-backed agent completion from unit or fake-provider evidence.
- No silent direct-database fallback from normal CLI client mode.

## Dependencies and authority

- Process topology authority: `/home/michael/src/personal/vector/.docs/long-term-planning/process_topology.md`.
- Existing server boundary: `/home/michael/src/personal/vector/src/server/main.ts` and
  `/home/michael/src/personal/vector/src/server/httpServer.ts`.
- Existing runtime composition: `/home/michael/src/personal/vector/src/core/cli/runtimeStartup.ts`
  and `/home/michael/src/personal/vector/src/core/cli/ContextFactory.ts`.
- Existing embedding queue/worker: `/home/michael/src/personal/vector/src/core/embeddings/`.
- Existing workflow/worker contracts: `/home/michael/src/personal/vector/src/core/workflow/`,
  `/home/michael/src/personal/vector/src/core/agentWork/`, and
  `/home/michael/src/personal/vector/src/runner/PullWorker.ts`.
- Janus consumer coordination: `/home/michael/src/personal/janus/.docs/bugfixes/B0002/`.

The Vector repository owns generic runtime, queue, lease, API, and worker contracts. Janus
owns service deployment, local paths, provider configuration, and any repository-specific
trusted module contribution.

## Ordered implementation steps

The first two commits are documentation-only preparation and evidence closure. The numbered
implementation steps begin at `B0053-C03` so the preparation commits remain immutable and
traceable.

1. [B0053-01 — Define authoritative process topology](steps/B0053-01-authoritative-process-topology.md)
2. [B0053-02 — Enforce the authoritative-server singleton](steps/B0053-02-authoritative-server-singleton.md)
3. [B0053-03 — Add the server/client transport contract](steps/B0053-03-server-client-transport.md)
4. [B0053-04 — Route the normal CLI through the server](steps/B0053-04-thin-cli-routing.md)
5. [B0053-05 — Add durable asynchronous operations](steps/B0053-05-durable-async-operations.md)
6. [B0053-06 — Start the embedding supervisor](steps/B0053-06-embedding-supervisor.md)
7. [B0053-07 — Start the AgentWork readiness supervisor](steps/B0053-07-agentwork-readiness-supervisor.md)
8. [B0053-08 — Expose the fenced worker protocol](steps/B0053-08-worker-control-protocol.md)
9. [B0053-09 — Add the restartable agent worker](steps/B0053-09-agent-worker-process.md)
10. [B0053-10 — Package lifecycle and health](steps/B0053-10-runtime-packaging-health.md)
11. [B0053-11 — Prove restart and end-to-end recovery](steps/B0053-11-restart-recovery-evidence.md)

## Numbered commit ledger

| Commit | Outcome | Status |
| --- | --- | --- |
| `B0053-C01` | Record the service-managed process boundary, defect characterization, scope, and step plan. | committed `10089b83452723b4f38d79c42e66ced01ca3055f` |
| `B0053-C02` | Record preparation validation, exact pre-existing worktree boundaries, and the handoff to implementation. | committed by this preparation change |
| `B0053-C03` | Define and test the authoritative server/client/worker topology. | proven; committed `934c3a3d7b8ffc4f5892617152f74e5c3f1b6edf` |
| `B0053-C04` | Add a database-backed singleton lease for one authoritative server per database. | implementation completed; connection-loss/full-suite evidence remains open |
| `B0053-C05` | Add the typed local server/client transport contract. | proven; committed `be1ae1335352dda076c13e674c555eeb31c2caf1` |
| `B0053-C06` | Route normal CLI operations through the managed server. | committed `65c7c531`; corrective `df0d456b` |
| `B0053-C07` | Add durable asynchronous operation submission and status. | implementation completed; C13 server-restart evidence passed |
| `B0053-C08` | Start durable embedding processing from the service runtime. | implementation completed; restart/concurrency evidence remains open |
| `B0053-C09` | Start server-owned AgentWork readiness and reconciliation. | implementation completed; focused readiness evidence passed; runtime readiness evidence remains open |
| `B0053-C10` | Expose the fenced worker registration/claim/result protocol. | implementation completed; C13 claim/process evidence passed |
| `B0053-C11` | Add the independently restartable agent worker process. | implementation completed; C13 OS/process recovery evidence passed |
| `B0053-C12` | Package lifecycle, shutdown, health, readiness, and degraded status. | implementation completed; fresh C13 process evidence passed |
| `B0053-C13` | Prove caller termination, server/worker restart, queue recovery, and singleton rejection. | evidence complete in `3c220fd7`; root C04/C08 gates remain open |

Every commit is governed by the current-task dossier at
`/home/michael/src/personal/vector/.docs/current-task/`. Each entry records separate Design,
Implement, Test, Review, and Commit gates; a passing lower-tier test does not close a higher-tier
restart, persistence, security, provider, or operator criterion.

## Current status

`IMPLEMENTATION_COMPLETED`. B0053-C01 is committed as
`10089b83452723b4f38d79c42e66ced01ca3055f`; B0053-C02 is the evidence-only handoff contained in
the preparation change. No production runtime behavior, migration, service startup, database
mutation, provider call, or Janus source change is included in this preparation. Implementation
implementation and C13 evidence are complete through the corrective commits
`0bf9db1e`, `73c41c69`, `9e087ac2`, and `7622957d`; B0053 is not yet
`COMPLETED_EVIDENCE_DOCUMENTED` because C04 connection-loss/full-suite and C08
embedding-supervisor restart/concurrency evidence remain open.

### B0053-C03 evidence

- Focused topology tests, typecheck, lint, build, and `git diff --check` passed.
- Commit: `934c3a3d7b8ffc4f5892617152f74e5c3f1b6edf` (`B0053-C03: Define authoritative Vector process topology`).

### B0053-C04 evidence

- Added a dedicated PostgreSQL `pg.Client` session advisory lock and integrated it before HTTP listener exposure.
- Duplicate ownership is rejected with sanitized `VECTOR_SERVER_ALREADY_OWNED` output; graceful close releases ownership for reacquisition.
- Focused ownership/server tests, typecheck, lint, build, and a fresh disposable PostgreSQL probe passed.
- Connection-loss behavior and the complete test suite remain unproven; B0053-C04 is not yet fully evidenced.

### B0053-C05 evidence

- Added the typed HTTP-only `VectorServerClient` with explicit `VECTOR_SERVER_ENDPOINT` discovery, bounded JSON responses, sanitized stable transport errors, and correlation/idempotency metadata.
- Reused the existing server command-file adapter; no direct client runtime, database, module-loading, migration, CLI-routing, or Janus change was made.
- Focused transport/server tests, typecheck, lint, build, source review, and `git diff --check` passed.
- Commit: `be1ae1335352dda076c13e674c555eeb31c2caf1` (`B0053-C05: Add the Vector server client transport contract`).

### B0053-C06 evidence

- Added the thin normal CLI route through the managed server's bounded `/v1/cli` transport.
- Preserved local storage migration and recovery boundaries; normal server unavailability does not silently fall back to a local runtime.
- Focused routing/transport/server tests, typecheck, lint, build, source review, and `git diff --check` passed.
- Fresh-process caller/server smoke remains open until the managed server is launched and exercised; the current C06 implementation is being committed separately from unrelated worktree changes.
- Corrective follow-up `B0053-C06-R1` preserves local routing for `doctor --assert-healthy`; the
  explicit database bootstrap probe found and covered this parser regression.

### B0053-C07 evidence

- C07 design adds a generic core-owned durable operation record rather than reusing the
  workflow-attempt operation journal, which is scoped to workflow attempts.
- The HTTP contract is `POST /v1/operations` with `202 Accepted`, operation identity, status URL,
  and required idempotency key; `GET /v1/operations/:id` returns durable status.
- A server-owned dispatcher claims leased rows and persists completion/failure; an in-memory
  promise is not the source of truth.
- Added generic core-owned `vector_operations` persistence in migration `055`, idempotent submit/status,
  bounded result/error envelopes, cancellation, and a lease-based server dispatcher seam.
- Focused operation/HTTP tests (21), typecheck, lint, build, migration inventory checks, and
  `git diff --check` passed.
- Fresh disposable PostgreSQL evidence passed explicit `prepare:test-db` plus migration, submit,
  idempotent replay, conflict rejection, claim/completion, stale-lease recovery, failure readback,
  cancellation, and teardown checks.
- A full fresh server restart while an operation is queued/running remains a C13 operator-evidence
  gate; the implementation does not claim that higher-tier proof here.

### B0053-C09 evidence

- Added the server-owned `AgentWorkReadinessCycle` and composed it into the authoritative server
  lifecycle through `AgentWorkReadinessSupervisor`.
- The cycle admits only exact trusted module definitions/releases, activates durable definition/cursor
  state, consumes bounded contiguous graph-journal intervals, revalidates exact target providers,
  evaluates readiness, and commits Workflow registration/projection/queue plus discovery receipt and
  cursor advancement through the existing transaction-only coordinator.
- Added lifecycle, pause/disable, bounded failure, shutdown, and no-duplicate-global-cycle tests.
- Focused C09/server/AgentWork tests (26), typecheck, lint, build, and `git diff --check` passed.
- Strict fresh PostgreSQL `audit:agentwork-readiness` passed bootstrap, cursor/receipt progression,
  queue admission, replay without duplicate queue/receipt, unavailable exact-release rejection,
  and teardown/absence proof.
- Fresh server-process restart and worker execution remain later C13/C10/C11 evidence; this step does
  not claim those higher tiers.

### B0053-C10 evidence

- Added the server-owned `VectorWorkerControlProtocol` composition over the existing registration,
  profile, lease, claim, context, manifest, and candidate authorities.
- Added bounded `/v1/worker/register`, `/renew`, `/claim`, `/heartbeat`, `/complete`, `/fail`,
  `/release`, `/mark-executed-not-recorded`, and `/attempt-status` routes.
- Worker mutations carry explicit registration/lease identity; public manifests omit the claim token,
  while the opaque capability is returned only to the worker for subsequent fenced calls.
- Focused worker transport/control tests (20), typecheck, lint, build, and diff checks passed.
- Strict fresh PostgreSQL `audit:worker-control` passed exact profile/grant admission, registration,
  renewal, duplicate-generation rejection, explicit replacement, secret metadata rejection, and
  teardown/absence.
- A fresh queued attempt claim/manifest and independent worker process are explicitly not claimed
  here; they require the complete execution requirement fixture and B0053-C11/C13 process evidence.

### B0053-C11 evidence

- Added `AgentWorkerProcess`, HTTP-only `WorkerControlClient`, configurable runtime factory, and
  `bin/vector-agent-worker.js`.
- The worker registers/renews its identity, polls compatible claims, creates one bounded
  attempt-scoped Cline session through `ClineAdapter`, heartbeats through the fenced protocol,
  submits structured completion/failure, cleans up on stop/failure, and supports replacement
  registration generations.
- The process contains no PostgreSQL/storage/queue/readiness authority; credentials are supplied only
  through worker runtime configuration and the public manifest omits claim tokens.
- Focused worker-process tests (2), strict fake-SDK `audit:agent-worker-process`, typecheck, lint,
  build, and diff checks passed.
- Fresh OS-level worker restart, real queued claim/provider execution, lease recovery, and full
  server/process evidence remain C13 higher-tier gates.

### B0053-C08 evidence

- Added the server-owned `EmbeddingSupervisor` with explicit enablement, cadence, concurrency, batch, and claim-limit configuration.
- Supervisor health state includes lifecycle, worker, queue-depth, last-run, summary, and bounded error information; shutdown stops scheduling and waits for active runs.
- Reused the existing `EmbeddingWorker` queue claim, lease, retry, terminal-failure, and completion behavior without changing embedding identity or queue schema.
- Focused supervisor/worker tests (9 tests), typecheck, lint, and build passed.
- Fresh PostgreSQL server restart/recovery and managed-server concurrent-worker evidence remain open; C08 is not fully evidenced.

### B0053-C12 evidence

- Reconciled distinct liveness (`/healthz`) and readiness (`/readyz`) responses with bounded database,
  module, queue, embedding, AgentWork, active-attempt, and externally supervised worker facts.
- Added worker registration revoke-on-stop, `start:worker`, and external supervisor/image documentation
  for the independently restartable worker entrypoint.
- Focused health/HTTP/worker tests (16 in final C12 rerun), typecheck, lint, build, Compose rendering,
  and `git diff --check` passed.
- Docker build passed and produced inspectable image `vector-runtime:b0053-c12` (manifest
  `sha256:2e9b317e1c8acf5862430cffaf053631f8876a38927058cfc2b6adb3b076b9c3`).
- Fresh-process SIGTERM, startup, and worker registration/readback evidence passed in the C13
  lifecycle/recovery audits; C12 implementation remains credited, while C08's separate embedding
  restart/concurrency gate remains open.

### B0053-C13 evidence

- Fresh disposable PostgreSQL fixture used with explicit database arguments and `prepare:test-db`.
- Fresh compiled `dist/server/main.js` process reached `/healthz` and `/readyz`; bounded health facts
  contained no secrets. Exact image/source/runtime receipt recorded for `vector-runtime:b0053-c12`.
- A caller submitted a durable operation and was terminated with `SIGTERM`; operation persistence was
  read back independently from PostgreSQL.
- The first server process was terminated and a fresh server process restarted on the same database;
  the operation status endpoint and database row remained readable after replacement.
- A second fresh server on another port was rejected with sanitized `VECTOR_SERVER_ALREADY_OWNED`.
- Server teardown removed generated operation fixtures and post-teardown absence passed.
- Fresh strict lifecycle audit `b0053-final-lifecycle-1791092658-554373` passed
  `FRESH_SERVER_LIFECYCLE`, `DURABLE_CALLER_AND_RESTART`, `SINGLETON_REJECTION`, and
  `TEARDOWN_ABSENCE`; its disposable container/data teardown was verified.
- Fresh strict worker/provider audit `b0053-recovery12-1791092902-563329` passed
  `B0053_C13_WORKER_RECOVERY`: exact execution requirement/profile/queue admission; real HTTP
  worker claim followed by SIGKILL; expired-lease recovery by a generation-2 replacement; real
  OpenRouter completion; no duplicate completion or requeue; provider-backed terminal failure;
  no duplicate/requeue after failure; generation/revocation readback; and fixture absence.
- Fresh live owner `b0053-final-provider-1791092669-555179` recorded a current-run,
  provider-backed receipt for `audit.phase8-real-agent-javascript` using OpenRouter
  `openai/gpt-5.6-luna`, with verified teardown and no credential in the receipt.
- C13 is complete at its required evidence tier. Root B0053 remains `IMPLEMENTATION_COMPLETED`
  because C04 connection-loss/full-suite and C08 embedding-supervisor restart/concurrency evidence
  remain open; this is not a provider blocker.

### B0053-C13 status

- C13 fresh server/caller/singleton/teardown, worker restart/lease recovery, provider completion,
  provider failure, retry-through-recovery, no-duplicate, registration lifecycle, and absence evidence
  are now documented at the required operator tier.
- Corrective implementation commits delivered during the evidence run: `0bf9db1e` (reap expired
  leases before claims), `73c41c69` (deduplicate static/factory module commands at startup),
  `9e087ac2` (rebind HTTP claim capability for worker heartbeats), and `7622957d` (prevent terminal
  workflow re-enqueue).
- Root owner/next action: run the remaining C04 connection-loss/full-suite and C08 embedding
  restart/concurrency evidence before changing the root status to `COMPLETED_EVIDENCE_DOCUMENTED`.