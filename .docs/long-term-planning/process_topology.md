# Vector Process Topology — Detailed Design

**Status:** Proposed architecture for future implementation
**Purpose:** Seed future work for evolving Vector from process-per-command execution into a persistent local service capable of continuous asynchronous agentic work.
**Primary recommendation:** Long-running authoritative `vector-server` plus independently restartable long-running `vector-agent-worker` processes, with ephemeral per-attempt model/runner sessions.
**Relationship to AgentWorkDefinition:** `AgentWorkDefinition` describes agent work semantics. This document describes the processes that discover, schedule, execute, observe, and persist that work.

---

## 1. Executive summary

Vector is evolving from a command-oriented application into a continuously operating system.

The desired user experience is approximately:

```text
human provides idea
        ↓
Vector performs planning
        ↓
agents perform bounded work
        ↓
Vector asks humans only when required
        ↓
human answers asynchronously
        ↓
work automatically resumes
        ↓
requirements/design/tests/implementation/review progress
        ↓
newly ready work is automatically claimed
        ↓
application evolves until quiescent or blocked
```

That experience should not depend on:

* keeping VS Code open;
* repeatedly starting a CLI process;
* reloading every trusted module for every command;
* manually starting every agent;
* manually registering every newly ready target;
* one interactive conversation remaining alive.

The recommended target process topology is:

```text
                  human/operator interfaces
        ┌──────────────┬──────────────┬─────────────┐
        │              │              │             │
       CLI          VS Code          UI/API      automation
        │              │              │             │
        └──────────────┴───────┬──────┴─────────────┘
                               │
                        local service API
                               │
                    ┌──────────▼──────────┐
                    │    vector-server    │
                    │    long-running     │
                    ├─────────────────────┤
                    │ PostgreSQL pool     │
                    │ trusted modules     │
                    │ module registry     │
                    │ schemas/relations   │
                    │ AgentWorkDefs       │
                    │ graph journal       │
                    │ readiness/cursors   │
                    │ Workflow queue      │
                    │ leases/attempts     │
                    │ context planning    │
                    │ materialization     │
                    │ human inbox         │
                    └──────────┬──────────┘
                               │
                     worker protocol / leases
                               │
              ┌────────────────┴────────────────┐
              │                                 │
     ┌────────▼─────────┐              ┌────────▼─────────┐
     │ vector-agent-    │              │ vector-agent-    │
     │ worker           │              │ worker           │
     │ coding           │              │ review/research  │
     ├──────────────────┤              ├──────────────────┤
     │ provider adapter │              │ provider adapter │
     │ OpenRouter/Cline │              │ model adapter    │
     │ worktree tools   │              │ admitted tools   │
     │ command observer │              │ host observer    │
     └────────┬─────────┘              └────────┬─────────┘
              │                                 │
       ephemeral attempt                 ephemeral attempt
              │                                 │
       model/session/runner              model/session/runner
```

The three important lifetimes are:

```text
vector-server         long-lived: days/months
vector-agent-worker   long-lived: hours/days
agent attempt/session short-lived: one leased work attempt
```

A profile is not a process.

An `AgentWorkDefinition` is not a process.

A queue target is not a process.

They are durable policy and state consumed by these processes.

---

# 2. Current architectural basis

This design builds on existing Vector capabilities rather than replacing them.

The current repository already has architectural seams for:

* verified trusted module loading;
* deterministic module registries;
* module identity/digest validation;
* generic module contributions;
* durable Workflow queue projections;
* worker registration;
* worker capability matching;
* attempt creation;
* fenced leases;
* lease renewal and expiry;
* typed runner-control façades;
* bounded context construction;
* wait states;
* isolated Git work;
* host-observed command/test results;
* persistent execution ingestion.

Current Worker/Workflow evidence already demonstrates that a registered worker generation is required for claims and that stale or wrong-worker lease capabilities fail closed. That is the correct basis for separating worker processes from the authoritative coordination process.

The current system does **not** yet establish a production daemon topology as an architectural requirement.

Several existing automatic-flow audits deliberately exclude daemon scheduling.

This document fills that design gap.

---

# 3. Goals

The future process model MUST support:

1. A persistent Vector runtime that does not reload modules for every client command.
2. Persistent database connection pooling.
3. Continuous processing of AgentWorkDefinition readiness.
4. Continuous queue processing independent of user interaction.
5. Multiple replaceable worker processes.
6. Worker restart/crash recovery using existing leases.
7. Ephemeral model sessions rather than indefinitely running model conversations.
8. Human questions that may remain unanswered for hours or days without retaining an active worker/model session.
9. Module addition/removal/versioning without changing queue semantics.
10. Thin CLI/UI clients.
11. Strong separation between authoritative state and agent execution.
12. Local-first operation today with a path toward remote workers later.
13. Minimal repeated initialization cost.
14. Process restart without losing semantic progress.
15. Independent scaling of authoritative coordination and expensive model execution.

---

# 4. Non-goals

The first implementation does not need:

* Kubernetes;
* distributed consensus;
* multiple active Vector database servers;
* cross-region replication;
* arbitrary remote workers over the public Internet;
* a service mesh;
* multiple independently deployed microservices for every subsystem;
* hot-reloading arbitrary executable module code without explicit activation;
* exactly-once model execution;
* exactly-once external side effects;
* generalized cluster scheduling.

The contracts should not prevent those possibilities later, but the first persistent runtime should remain operationally simple.

---

# 5. Process roles

The proposed architecture has four primary process roles.

## 5.1 `vector-server`

`vector-server` is the authoritative long-running Vector application service.

It owns:

* PostgreSQL connection pool;
* schema-compatibility checks;
* trusted module loading;
* active module registry;
* schema registry;
* relationship-definition registry;
* command registry;
* Workflow profile registry;
* AgentToolDefinition registry;
* AgentWorkDefinition registry;
* AgentWork handler registry;
* graph-change journal processing;
* definition activation/cursor state;
* readiness evaluation;
* Workflow target projection;
* queue admission/removal;
* attempt coordination;
* lease authority;
* server-bound tools;
* trusted proposal validation;
* trusted materialization;
* human clarification/inbox state;
* API/RPC service;
* durable audit/provenance.

It is authoritative.

Normal clients do not directly connect to Vector's PostgreSQL database.

Agent workers do not directly connect to Vector's PostgreSQL database.

## 5.2 `vector-agent-worker`

A worker is a long-running execution host.

It owns:

* worker registration;
* worker heartbeat/renewal;
* claim polling or server-driven claim wakeups;
* lease renewal;
* provider credentials assigned to that worker;
* model/provider adapter;
* ephemeral agent sessions;
* worker-bound tool implementations;
* isolated repository/worktree lifecycle;
* approved command execution;
* filesystem observation;
* result/receipt submission.

A worker is **not authoritative** over:

* graph state;
* queue state;
* readiness;
* acceptance;
* human decisions;
* persistent evidence;
* materialization.

The worker performs bounded operations under a lease granted by `vector-server`.

## 5.3 Attempt runner/session

Each claimed item creates one attempt.

The attempt may use:

* one model invocation;
* a multi-turn model session;
* a Cline SDK session;
* an isolated runner subprocess;
* a worktree.

The session is short-lived relative to the worker.

A session MUST NOT survive indefinitely waiting for a human answer.

If the agent needs human input:

```text
agent proposes question
→ trusted question materialization
→ attempt terminates/waits durably
→ lease retires
→ human answers later
→ graph changes
→ readiness reevaluated
→ new attempt may be claimed
```

## 5.4 Thin clients

Examples:

* `vector` CLI;
* VS Code extension;
* web interface;
* administrative UI;
* scripts.

Normal clients communicate with `vector-server`.

They should not:

* initialize the entire module runtime;
* own a PostgreSQL pool;
* perform queue scheduling;
* perform worker claims;
* load provider credentials.

---

# 6. Why the server should load modules

Trusted module loading currently establishes domain behavior such as:

* schemas;
* relationship definitions;
* commands;
* validators;
* policies;
* profiles;
* tool definitions;
* AgentWorkDefinitions.

Repeatedly loading this state for every CLI command has several disadvantages:

```text
startup cost
module verification cost
registry reconstruction
database connection setup
configuration reconstruction
inconsistent process-local registry lifetime
difficulty supporting asynchronous scheduling
```

The authoritative server should therefore load the active installed modules and retain the resulting registry generation.

Clients interact with this registry indirectly through typed API commands.

This moves normal operation from:

```text
CLI starts
→ load configuration
→ connect DB
→ verify/load modules
→ build registries
→ perform command
→ terminate
```

to:

```text
server starts once
→ connect DB
→ verify/load modules
→ build registries
→ serve many operations

CLI starts
→ send request
→ receive response
→ terminate
```

---

# 7. Module/database boundary remains unchanged

Moving module loading into a daemon MUST NOT change the existing module database boundary.

Modules still:

* ship no PostgreSQL DDL;
* cannot perform startup schema mutation;
* cannot require per-module migrations;
* persist domain state through generic core storage;
* use generic mutation services;
* remain safe to load against an already provisioned database.

Core migrations remain independent of module activation.

The recommended server startup policy is therefore:

```text
connect PostgreSQL
→ verify core schema compatibility
→ refuse startup if required core migration is missing
→ load active installed modules
→ build registry
→ begin service
```

Normal server startup SHOULD NOT silently invent module-specific DDL.

A future deployment may choose whether core migrations can be automatically applied, but this is separate from module loading.

---

# 8. Recommended deployment topology

The normative target is:

```text
1 authoritative vector-server
N vector-agent-workers
1 PostgreSQL instance/service
N ephemeral attempt/session environments
```

Initially:

```text
N = 1
```

is sufficient.

For the user's current environment:

```text
vector-server
+
vector-agent-worker
    provider: OpenRouter
    agent adapter: Cline
    repository access: local
```

would be the likely first useful production topology.

---

# 9. Why not put everything in one daemon permanently?

A monolithic daemon is a good transitional implementation:

```text
vector-daemon
 ├── server
 ├── scheduler
 ├── worker
 └── runner
```

It solves:

* repeated module loading;
* repeated DB setup;
* lack of asynchronous work.

However, keeping model execution in the authoritative process creates unnecessary coupling.

A model/runner failure should not jeopardize:

* the API;
* module registry;
* journal processor;
* human inbox;
* other workers;
* database coordination.

Therefore the target boundary should separate:

```text
authority
from
execution
```

even if both roles temporarily run inside one binary/process during migration.

---

# 10. Process topology options

## Option A — Process-per-command

```text
CLI
→ DB
→ modules
→ work
→ exit
```

Advantages:

* simplest deployment;
* current mental model;
* naturally stateless process.

Disadvantages:

* repeated module startup;
* repeated DB setup;
* poor asynchronous behavior;
* no durable in-process scheduler;
* difficult continuous agent work.

**Recommendation:** Retain only as a recovery/testing mode.

## Option B — Single `vector-daemon`

```text
vector-daemon
  server + modules + scheduler + workers
```

Advantages:

* minimal implementation complexity;
* immediately removes repeated startup;
* supports background work.

Disadvantages:

* runner/model failures share process;
* worker resource spikes affect authoritative service;
* provider credentials coexist with DB credentials;
* harder future scaling.

**Recommendation:** Useful migration stage, not final topology.

## Option C — `vector-server` + workers

```text
vector-server
     │
     ├──── vector-agent-worker
     ├──── vector-agent-worker
     └──── future specialized workers
```

Advantages:

* clear authority boundary;
* worker crash isolation;
* provider-secret isolation;
* independent scaling;
* directly composes with leases;
* reusable for non-SDLC AgentWorkDefinitions;
* server modules load once.

Disadvantages:

* requires RPC protocol;
* process supervision;
* worker registration/liveness.

**Recommendation:** Normative target.

## Option D — Full microservice decomposition

Separate services for:

* graph;
* modules;
* scheduler;
* queue;
* context;
* runner;
* materialization.

**Recommendation:** Do not implement now.

The current database and generic Workflow contracts provide adequate coordination without introducing a distributed-service architecture.

---

# 11. Authority boundary

The central invariant is:

> `vector-server` owns durable authority; workers own temporary execution capability.

The server may issue:

```text
attempt identity
lease identity
opaque lease token
manifest
selected model
selected tools
workspace requirements
context/provenance identity
```

The worker may return:

```text
tool requests
model output
candidate file state
command observations
execution receipts
failure information
```

The worker cannot directly write authoritative graph state.

---

# 12. Database access

## Server

`vector-server` owns the normal Vector PostgreSQL credentials.

It maintains a bounded connection pool.

The pool should support:

* reconnect;
* health checks;
* transaction isolation;
* bounded acquisition timeout;
* clean shutdown;
* instrumentation.

## Workers

Workers SHOULD NOT receive Vector PostgreSQL credentials.

They interact through the server's typed protocol.

This materially improves the existing security model:

```text
compromised model
   ↓
worker tool boundary
   ↓
worker RPC boundary
   ↓
server domain validation
   ↓
database
```

rather than:

```text
agent process
→ database
```

## Clients

Normal CLI/UI clients also should not require database credentials.

Administrative recovery mode may remain an exception.

---

# 13. Service API boundary

The implementation should define a typed local service protocol.

The exact transport is not yet normative.

Candidates:

* Unix domain socket;
* local TCP;
* HTTP/JSON;
* HTTP/2;
* gRPC;
* MessagePack RPC.

For initial local deployment, a Unix domain socket is attractive because it provides:

* filesystem ownership/permission controls;
* no exposed TCP listener by default;
* easy local CLI discovery.

The semantic API is more important than transport.

---

# 14. API families

At minimum the service boundary should support four API families.

## 14.1 Client command API

Used by CLI/UI for normal domain commands.

Example conceptual call:

```text
executeCommand({
  commandId,
  args,
  actor,
  idempotencyKey
})
```

The server invokes the same trusted command façade used today.

The RPC layer must not become an alternate domain implementation.

## 14.2 Worker control API

Operations conceptually include:

```text
registerWorker
renewWorkerRegistration
claimWork
renewLease
release/failAttempt
getAttemptManifest
submitAttemptResult
submitHostObservation
```

Exact contracts should reuse existing Workflow DTOs where possible.

## 14.3 Attempt tool API

Server-bound tools execute through the server.

Every call carries enough identity to verify:

* worker;
* registration generation;
* attempt;
* lease;
* target;
* manifest;
* tool descriptor.

## 14.4 Administrative API

Examples:

```text
health
readiness
module inventory
module activation
definition inventory
definition activation
cursor state
queue inspection
worker inventory
attempt inspection
pause/resume
```

Operator authority must be explicit.

---

# 15. Worker identity and registration

A worker declares stable runtime information such as:

```ts
interface WorkerRegistration {
  workerInstance: string;
  workerKind: string;
  capabilityIds: readonly string[];
  providerCapabilities: readonly string[];
  workspaceCapabilities: readonly string[];
  sourceIdentity: string;
}
```

Existing Workflow already has worker registration generation and capability-aware claims.

The process model should preserve that rather than create a new worker identity system.

Registration should have a renewable lifetime.

Expired registrations cannot claim.

A restarted worker gets a new generation.

---

# 16. Worker capability model

Workers should be capability-oriented rather than role-oriented.

Avoid:

```text
requirement-author-worker
architecture-worker
test-worker
```

Prefer capabilities such as:

```text
cap.model.openrouter
cap.model.cline
cap.workspace.read
cap.workspace.write-isolated
cap.git.observe
cap.command.test
cap.network.none
```

AgentWorkDefinitions/profiles determine semantic role.

Worker capabilities determine whether a process can physically execute that role.

That allows one worker to run many declarative roles.

---

# 17. Profile execution

A Workflow profile does not run.

A profile is an exact versioned policy input.

The server resolves:

```text
AgentWorkDefinition
+
WorkflowProfile
+
model-selection policy
+
selected tools
+
target
+
context
+
workspace posture
```

into an attempt manifest.

Conceptually:

```text
profile
  determines role/capability/model ceiling

definition
  determines work semantics

worker
  provides physical execution capabilities

server
  computes allowed intersection

manifest
  freezes result for this attempt
```

The worker executes the manifest.

---

# 18. Model/provider credentials

The preferred topology is:

```text
vector-server
  knows which provider/model is authorized
  does NOT need provider secret

vector-agent-worker
  has provider credential
  executes provider call
```

For the current environment:

```text
vector-agent-worker
  OPENROUTER_API_KEY
```

can execute an exact manifest-selected OpenRouter model.

The server persists:

* provider ID;
* model ID;
* selection policy;
* attempt provenance.

It need not persist the credential.

A worker must not substitute another model merely because its configured provider supports it.

---

# 19. Cline integration

Cline should be treated as one possible agent-session adapter.

A worker might implement:

```text
AgentSessionAdapter
 ├── Cline SDK adapter
 ├── direct OpenRouter structured-output adapter
 └── future local-model adapter
```

`AgentWorkDefinition` does not know which application library executes it.

The manifest contains semantic execution requirements.

The worker chooses an admitted adapter that satisfies them.

Initially the existing Cline path may be the primary coding adapter.

---

# 20. Attempt lifecycle

Normal lifecycle:

```text
queue entry
→ compatible worker claims
→ server creates/fetches attempt + lease
→ server plans context/manifest
→ worker receives manifest
→ worker starts fresh agent session
→ tool/model interactions
→ worker submits final structured result
→ server validates/materializes
→ attempt terminal
→ lease retired
```

A worker must not retain hidden semantic state needed by the next attempt.

All future progression derives from durable state.

---

# 21. Human-wait lifecycle

Human questions must not pin a worker process.

Correct behavior:

```text
agent detects required question
→ structured question result
→ server materializes clarification
→ attempt reaches terminal/wait disposition
→ worker releases resources
→ lease retires
→ clarification exists durably
→ hours/days may pass
→ human answers
→ server persists answer/successor
→ graph journal advances
→ work definition reevaluates
→ fresh attempt is eventually claimed
```

This is essential to asynchronous operation.

---

# 22. Graph-journal processor location

The AgentWorkDefinition graph-journal/readiness processor belongs in `vector-server`.

Reasons:

* requires authoritative database transactions;
* advances definition cursors;
* creates readiness projections;
* admits queue entries;
* should run exactly against server registry generation;
* should not depend on workers.

Workers consume resulting queue entries.

They do not process graph-journal readiness.

---

# 23. AgentWorkDefinition handlers

Trusted AgentWorkDefinition domain handlers should normally execute server-side.

Examples:

```text
readiness handler
context selector
proposal validator
materializer
question router
```

This ensures they execute in the authoritative trusted module environment.

They receive bounded facades, not direct storage authority beyond what their contract permits.

The worker receives the resulting bounded context/manifest.

---

# 24. Tool execution locations

Agent tool descriptors should eventually declare execution location:

```ts
executionLocation:
  | 'server'
  | 'worker';
```

## Server-bound tools

Appropriate for:

* submit clarification proposal;
* lookup bounded authoritative state;
* save draft domain proposal;
* other authoritative-domain interactions.

They execute over worker→server RPC under the active lease.

## Worker-bound tools

Appropriate for:

* read workspace file;
* search text;
* edit isolated workspace;
* run approved validation;
* inspect Git;
* query local build artifacts.

These execute locally on the worker.

The manifest pins which operations are admitted.

---

# 25. Worker-side module code

The preferred initial model is:

> Workers do not load arbitrary domain modules.

This keeps:

* domain semantics;
* graph materializers;
* module verification;
* module registry

inside `vector-server`.

Most worker-side tools should initially be generic host capabilities.

Examples:

```text
workspace.read-file
workspace.search
workspace.edit
workspace.run-approved-command
workspace.git-status
```

If future modules genuinely need specialized worker-side executors, introduce an explicit signed worker-extension contract rather than casually loading all domain modules into every worker.

That is deferred.

---

# 26. Registry generation

A long-running server needs explicit module-registry generation semantics.

Conceptually:

```text
registry generation 14
  module A v2
  module SDLC v9
  AgentWorkDefinition set X
```

An attempt manifest records the exact identities/digests it needs.

A later module reload creates:

```text
registry generation 15
```

It must not mutate the meaning of already-running attempt 14.

---

# 27. Module installation and reload

Several policies are possible.

The recommended first implementation is conservative:

```text
install/upgrade module
→ verify candidate
→ persist installation
→ build candidate registry generation
→ validate complete registry
→ atomically publish new generation
```

If registry construction fails:

```text
current generation remains active
```

Do not partially replace registrations.

Existing module-registry conflict behavior already favors fail-closed preservation of prior state.

---

# 28. Hot reload versus restart

Initial production support SHOULD NOT require arbitrary hot executable-code replacement.

Acceptable first approach:

```text
module installation recorded
→ explicit server reload command
→ quiesce new scheduling briefly
→ build new registry generation
→ activate
```

or even:

```text
module installation recorded
→ controlled vector-server restart
```

The architecture should allow later live registry replacement, but correctness is more important than avoiding a brief restart.

---

# 29. In-flight attempts during module upgrade

An attempt is pinned to:

* definition ID/version/digest;
* profile version;
* tool descriptor digests;
* module release identity;
* materializer identity.

Upgrading a module does not silently retarget that attempt.

Possible policy:

```text
old exact runtime still available
→ attempt may finish

old exact runtime unavailable
→ attempt fails safely/stale
→ new readiness cycle decides successor work
```

Never execute old manifest semantics using new module code simply because IDs happen to match.

---

# 30. Server startup lifecycle

Recommended startup order:

```text
1. parse configuration
2. acquire instance identity
3. open PostgreSQL pool
4. verify database connectivity
5. verify core schema/migration compatibility
6. load active module installation inventory
7. verify/load trusted modules
8. build complete registry generation
9. load definition activations/cursors
10. recover Workflow operational state
11. start graph-journal readiness processor
12. start worker/control API
13. start client command API
14. report READY
```

The service should not report ready before registries and core persistence are consistent.

---

# 31. Server shutdown lifecycle

Graceful shutdown:

```text
1. mark server draining
2. stop accepting new administrative mutations that require long work
3. stop new readiness batches
4. finish/rollback in-flight DB transactions
5. stop issuing new claims if server brokers claims
6. allow bounded API completion
7. close listeners
8. close PostgreSQL pool
9. terminate
```

Worker leases do not need to be force-rewritten during server crash/shutdown.

They naturally expire/reclaim.

---

# 32. Worker startup

Recommended:

```text
1. read worker-local configuration
2. load provider credentials
3. discover vector-server
4. authenticate
5. register worker/capabilities
6. receive registration generation
7. begin heartbeat
8. begin bounded claim loop
```

The worker does not load Vector database state.

---

# 33. Worker shutdown

Graceful worker shutdown:

```text
1. stop claiming new work
2. mark draining if protocol supports it
3. finish current attempt within configured bound
   OR safely abort/report
4. stop lease renewal
5. clean isolated workspace according to runner policy
6. unregister/expire
```

A force-killed worker is handled through lease expiry.

---

# 34. Server crash recovery

PostgreSQL remains source of truth.

Therefore a server restart should:

```text
reload registry
→ reload activations/cursors
→ inspect durable queue/attempt/lease state
→ resume journal from committed high-water marks
→ continue reconciliation
```

In-memory state must be reconstructible.

No semantic progress should exist only in server RAM.

---

# 35. Worker crash recovery

A worker crash produces:

```text
lease stops renewing
→ lease expires
→ attempt becomes reclaimable/failed according to policy
→ compatible worker may claim successor/retry
```

Opaque fencing tokens prevent the old worker from later committing using stale authority.

This is already aligned with current Workflow semantics.

---

# 36. Database outage

During PostgreSQL outage:

`vector-server` must stop making authoritative progress.

It must not:

* advance readiness cursors;
* issue authoritative materialization receipts;
* pretend queue claims succeeded;
* accept human answers as persisted when they are not.

Workers should fail closed when lease validity cannot be confirmed beyond the allowed protocol window.

A worker may retain temporary local diagnostic information, but it must not assume the result became authoritative.

---

# 37. Network/API outage between worker and server

If worker loses connection:

* it may continue only within explicitly allowed lease semantics;
* mutating server-bound tools become unavailable;
* lease renewal eventually fails;
* result submission may fail;
* stale authority cannot later be reused.

For writable coding attempts, policy may permit temporary local computation while lease remains valid, but authoritative completion requires successful server submission and revalidation.

---

# 38. Process supervision

Process supervision should be external to Vector core.

Examples:

* systemd user service;
* systemd system service;
* launchd;
* Windows Service;
* container supervisor.

For a Linux development workstation:

```text
vector-server.service
vector-agent-worker.service
```

is a natural first operational deployment.

Core should not depend on systemd specifically.

---

# 39. Local discovery

Clients/workers need to locate the server.

A future configuration might define:

```text
VECTOR_SERVER_ENDPOINT
```

Default local deployment may use a well-known Unix socket under a user runtime directory.

Do not hard-code a globally writable socket.

---

# 40. Authentication

Local Unix-socket filesystem permissions may provide the first client trust boundary.

Worker control should additionally bind:

* worker source identity;
* registration generation;
* attempt identity;
* lease token.

Future remote workers require a stronger channel:

* mTLS;
* signed worker identity;
* explicit trust enrollment.

Remote-worker authentication is future work.

---

# 41. Secrets

Secret ownership should be minimized.

Recommended:

```text
vector-server:
  PostgreSQL credential
  server signing/auth material

agent worker:
  model-provider API key
  repository credentials only when explicitly needed

client:
  local API auth only
```

The model never receives these raw credentials.

Provider keys should not be persisted in graph records, manifests, or audit logs.

---

# 42. Observability

Every process should emit structured logs containing safe identities such as:

```text
serverInstance
registryGeneration
workerInstance
workerGeneration
attemptId
definitionId
targetRef
leaseId
```

but never:

* lease token;
* provider API key;
* raw DB password;
* unredacted private prompt contents unless explicitly allowed.

Useful server metrics eventually include:

```text
DB pool utilization
journal lag
definition cursor lag
ready queue depth
active leases
worker count
attempt duration
attempt failures
human waits
materialization failures
```

---

# 43. Health model

Separate:

```text
liveness
readiness
degraded
```

## Server liveness

Process responds.

## Server readiness

Requires at least:

* database available;
* schema compatible;
* registry loaded;
* core services initialized.

## Degraded state

Examples:

* no agent workers connected;
* one AgentWorkDefinition activation paused;
* one provider worker unavailable.

The server may still be operational even when agent execution is temporarily unavailable.

---

# 44. Human-facing status

The operator should be able to distinguish:

```text
Vector server running
database healthy
modules loaded
definitions active
worker connected
provider available
queue has work
work waiting on human
work blocked
system quiescent
```

“Nothing is happening” must not require reading raw logs.

---

# 45. Asynchronous work loop

With the proposed topology:

```text
vector-server continuously:
  process graph journal
  evaluate definitions
  enqueue ready targets

vector-agent-worker continuously:
  renew registration
  claim compatible target
  execute attempt
  report result

vector-server:
  materialize result
  graph changes
  repeat
```

This is the core operational loop for the long-term Vector vision.

---

# 46. Quiescence

The system needs an explicit definition of quiescence.

A namespace/project is quiescent when:

* no currently eligible AgentWorkDefinition target is ready;
* no active attempt exists;
* no immediately retryable attempt exists;
* no pending reconciliation batch exists.

It may still contain:

* human waits;
* policy/manual gates;
* scheduled future work;
* blocked work.

Quiescent does not mean “project complete.”

---

# 47. Backpressure

Persistent workers make resource control necessary.

Core execution policy should bound:

* queue priority;
* concurrent claims per worker;
* concurrent claims per definition;
* concurrent claims per repository;
* model/token budgets;
* context size;
* attempt timeout.

Workers should advertise maximum concurrency.

A coding worker may initially allow:

```text
maxConcurrentAttempts = 1
```

which is reasonable for isolated Git work.

---

# 48. Repository serialization

Certain SDLC operations should serialize by repository/workspace scope.

For example, two independent read-only analysis attempts may safely run concurrently.

Two writable planned-commit attempts against the same branch may require policy-controlled serialization or isolated independent worktrees.

The server's scheduling policy should own that decision.

Workers should not infer exclusivity from filesystem behavior.

---

# 49. Horizontal worker scaling

The lease model naturally permits multiple workers.

Example:

```text
worker A:
  OpenRouter
  writable Git
  test execution

worker B:
  OpenRouter
  read-only
  review

worker C:
  local model
  no repository
  knowledge work
```

Queue eligibility intersects:

```text
definition requirements
profile requirements
worker capabilities
execution policy
```

No AgentWorkDefinition changes are required merely because another worker is added.

---

# 50. Server scaling

Initial contract:

```text
exactly one active authoritative vector-server instance
```

PostgreSQL is durable storage, but the first service implementation should not pretend active-active control-plane behavior is proven.

Future work may support multiple API replicas if:

* registry generation is consistent;
* journal processors use DB fencing;
* activation cursors are safely locked;
* claim authority remains atomic.

That is explicitly deferred.

---

# 51. CLI evolution

The CLI should gradually become a service client.

Future normal command:

```text
vector sdlc ...
```

should conceptually perform:

```text
parse local CLI syntax
→ send typed command request to vector-server
→ render safe response
```

rather than initializing storage/module runtime.

This preserves the existing public command experience while changing process ownership.

---

# 52. Standalone/recovery CLI

A bounded standalone mode should remain available for:

* migration;
* server diagnostics;
* module recovery;
* emergency configuration;
* perhaps offline inspection.

It must not accidentally operate concurrently with the server in a way that violates single-authority assumptions.

Potential controls:

```text
server-instance advisory lock
maintenance mode
explicit --standalone/--recovery flag
```

Exact mechanism requires design.

---

# 53. Migration ownership

Core migrations should likely remain an explicit administrative activity.

Recommended shape:

```text
vector migrate
→ PostgreSQL schema upgraded
→ vector-server starts against compatible schema
```

Whether future server releases automatically migrate is a separate operational decision.

Module activation never performs DDL.

---

# 54. Interaction with AgentWorkDefinition

Process ownership should be explicit:

| AgentWorkDefinition concern  | Process                      |
| ---------------------------- | ---------------------------- |
| Definition/module admission  | vector-server                |
| Definition activation        | vector-server                |
| Journal trigger processing   | vector-server                |
| Readiness handler            | vector-server                |
| Queue admission              | vector-server                |
| Worker capability matching   | vector-server                |
| Claim/lease                  | vector-server                |
| Context handler              | vector-server                |
| Prompt/manifest planning     | vector-server                |
| Provider/model call          | vector-agent-worker          |
| Worker-bound tools           | vector-agent-worker          |
| Server-bound tools           | vector-server via scoped RPC |
| Isolated workspace           | vector-agent-worker          |
| Host command observation     | vector-agent-worker          |
| Structured output validation | vector-server                |
| Trusted materialization      | vector-server                |
| Human inbox                  | vector-server                |
| Graph-change feedback        | vector-server                |

This should become normative.

---

# 55. Why readiness stays server-side

AgentWorkDefinition readiness is authoritative scheduling policy.

If workers evaluated readiness independently:

* workers would need graph access;
* different module versions might disagree;
* queue admission could race;
* module loading would be duplicated;
* workers would gain unnecessary authority.

Therefore readiness belongs in the authoritative server.

---

# 56. Why model execution stays worker-side

Model execution has different operational properties:

* slow;
* expensive;
* provider-dependent;
* potentially unreliable;
* sometimes CPU/memory heavy;
* sometimes requires repository worktrees;
* may need provider secrets.

It therefore belongs outside the authoritative process.

---

# 57. Why materialization returns server-side

Agent output is untrusted.

Materialization changes authoritative graph state.

Therefore:

```text
model output
→ worker transports result
→ server validates
→ server materializes
```

The worker does not materialize directly.

This is one of the strongest security benefits of the process split.

---

# 58. Real-world development example

Suppose the user enters:

```text
Build a small personal budgeting web app.
```

`vector-server`:

```text
creates product intent
→ graph journal
→ requirement-author definition ready
→ queue
```

Worker:

```text
claims requirement work
→ invokes Cline/OpenRouter
→ returns requirements/questions
```

Server:

```text
materializes requirements/question
→ human inbox
```

Human later answers.

Server:

```text
persists answer
→ journal
→ architecture definition ready
```

Worker handles architecture.

Eventually:

```text
planned commit ready
→ coding worker
→ isolated worktree
→ implementation
→ tests
→ host observations
→ server ingestion
→ review becomes ready
→ reviewer worker
→ graph changes
→ next commit becomes ready
```

VS Code need not remain the scheduler.

---

# 59. Development-mode topology

For developer convenience, a single command may initially launch both logical roles:

```text
vector dev
```

conceptually:

```text
start vector-server
start embedded worker
```

This is acceptable as long as the code retains the same logical interfaces.

The monolithic development mode should not introduce a second code path.

---

# 60. Production-local topology

Recommended first operational topology:

```text
PostgreSQL
    ↑
vector-server.service
    ↑
    ├──── vector CLI
    ├──── VS Code integration
    └──── vector-agent-worker.service
                ↓
          Cline / OpenRouter
```

This is sufficient for real asynchronous personal development work.

---

# 61. Future remote-worker topology

Later:

```text
home server
  vector-server
       │
       ├── local coding worker
       └── authenticated remote worker
```

Remote workers require:

* authenticated encrypted transport;
* explicit enrollment;
* stronger workspace transfer rules;
* repository credential isolation;
* network policy;
* revocation.

Do not require this to ship the local service model.

---

# 62. External side-effect workers

Future integrations such as:

* email sending;
* calendar modification;
* purchases;
* deployment;

should probably use specialized integration workers/tools.

They must remain separate from ordinary agent authority.

External side effects require:

* idempotency;
* explicit consent/policy;
* side-effect receipts;
* reconciliation.

This document does not authorize those operations.

---

# 63. Failure matrix

The architecture should eventually prove at least:

| Failure                                         | Expected behavior                                     |
| ----------------------------------------------- | ----------------------------------------------------- |
| server crashes before DB commit                 | transaction absent; restart retries safely            |
| server crashes after committed readiness cursor | restart resumes after committed cursor                |
| worker crashes                                  | lease expires/reclaims                                |
| stale worker returns                            | fenced token rejected                                 |
| provider times out                              | bounded technical retry                               |
| model returns malformed output                  | no materialization                                    |
| server loses DB                                 | authoritative progression stops                       |
| worker loses server                             | lease eventually invalid; no unauthorized persistence |
| module reload fails                             | previous registry remains active                      |
| new module version appears during attempt       | old attempt remains pinned                            |
| human answer arrives after worker gone          | journal makes fresh work ready                        |
| duplicate result submission                     | idempotent receipt/no duplicate materialization       |
| two workers claim same work                     | one fenced claim wins                                 |
| server shutdown                                 | no lost committed state                               |
| process restart                                 | module/queue/cursor state reconstructed               |

---

# 64. Security invariants

The process topology MUST preserve:

1. Only server has normal Vector DB credentials.
2. Workers cannot mutate queue/lease state except through typed server API.
3. Worker registration is explicit and renewable.
4. Every attempt is lease fenced.
5. Every server-bound tool validates current lease/manifest scope.
6. Provider credentials do not enter model prompts or graph records.
7. Agent text is not evidence.
8. Worker-local observations become evidence only through trusted ingestion.
9. Module code executes only after trust verification.
10. Module upgrade does not change in-flight semantics.
11. Clients cannot impersonate workers merely by calling ordinary command APIs.
12. Workers cannot invoke arbitrary server commands as agent tools.
13. Human authority remains distinguishable from worker/model identity.

---

# 65. Persistence invariants

All semantically important progress must survive process restart.

Durable state includes:

* module installation identity;
* active module version;
* definition activation;
* graph journal;
* readiness cursor;
* queue projection;
* worker registration/generation;
* attempts;
* leases;
* waits;
* results;
* materialization receipts;
* human questions/answers;
* evidence.

In-memory caches are reconstructible.

---

# 66. Registry caching

The server may maintain efficient in-memory indexes for:

* logical type→schema;
* predicate→relationship definition;
* command ID→handler;
* AgentWorkDefinition ID/version;
* trigger→definition candidates;
* profile;
* tool descriptor;
* materializer/handler.

These are caches/registries of trusted admitted configuration.

PostgreSQL/module installation state remains the durable source needed to rebuild them.

---

# 67. Performance motivation

Persistent process topology improves:

* module load amortization;
* DB connection reuse;
* journal polling latency;
* queue claim latency;
* human-answer resume latency;
* API response time;
* provider worker reuse;
* worktree/runner resource management.

It also makes background work a first-class runtime behavior rather than an artifact of a long-running CLI invocation.

---

# 68. Suggested implementation sequence

## Stage 1 — Process-boundary decision

Document:

* authoritative server role;
* worker role;
* transport semantics;
* secret ownership;
* standalone/recovery policy.

No runtime change yet.

## Stage 2 — Long-running server shell

Introduce `vector-server` that:

* owns DB pool;
* loads modules once;
* publishes health;
* exposes a minimal command RPC;
* proves repeated CLI requests reuse one server/module registry.

No automatic agent scheduling required yet.

## Stage 3 — Thin CLI

Route selected existing CLI commands through server.

Prove semantic equivalence with current command façade.

Retain recovery commands.

## Stage 4 — Persistent readiness loop

Run:

* graph journal processor;
* AgentWorkDefinition readiness;
* queue reconciliation

inside server.

Prove restart-safe cursor progression.

## Stage 5 — Embedded worker mode

Initially allow the server executable to instantiate the worker implementation behind the worker interface.

This gets end-to-end asynchronous work running quickly.

## Stage 6 — Separate `vector-agent-worker`

Move worker loop into separate process.

Prove:

* registration;
* claim;
* lease renewal;
* manifest retrieval;
* result submission;
* worker crash recovery.

## Stage 7 — Cline/OpenRouter worker adapter

Make the user's current Cline/OpenRouter environment an admitted worker execution backend.

Prove real bounded agent attempt.

## Stage 8 — Service supervision

Provide documented systemd/user-service deployment or equivalent.

Prove restart recovery.

## Stage 9 — Multiple workers

Prove compatible capability matching and concurrent independent targets.

## Stage 10 — Remote worker design

Separate future phase.

---

# 69. Required operator audits

Future implementation should include operator-visible audits demonstrating:

### Server startup

```text
start server
→ DB connected
→ modules verified once
→ registry generation active
→ API ready
```

### CLI reuse

```text
CLI command 1
CLI command 2
CLI command 3
```

all serviced by the same server/module generation without module reload per command.

### Worker lifecycle

```text
worker starts
→ registers
→ renews
→ claims
→ lease visible
→ attempt runs
→ result persisted
```

### Worker crash

```text
claim
→ kill worker
→ lease expires
→ new worker reclaims/retries
```

### Server restart

```text
pending journal/queue state
→ stop server
→ restart
→ same durable state recovered
→ processing resumes
```

### Human wait

```text
agent asks question
→ worker/session gone
→ server remains running
→ answer later
→ new work automatically queued
```

### Module persistence

```text
server loads module
→ many requests
→ no repeated module startup
→ controlled reload
→ registry generation changes
→ old attempts remain pinned
```

---

# 70. Required unit/integration proof

Future implementation should test:

* API DTO validation;
* server/client protocol versioning;
* connection-pool lifecycle;
* module registry initialization;
* registry generation swap;
* worker auth/registration;
* worker heartbeat expiry;
* capability matching;
* lease fencing over RPC;
* provider-secret redaction;
* server-bound tool fencing;
* malformed result rejection;
* duplicate result idempotency;
* graceful shutdown;
* crash recovery;
* database outage;
* worker/network outage;
* stale module generation;
* CLI/server semantic equivalence.

---

# 71. Service protocol versioning

The API itself needs a protocol version independent of Vector application version.

Conceptually:

```text
VectorServiceProtocol v1
VectorWorkerProtocol v1
```

A worker/client with unsupported protocol version fails during handshake.

Do not let subtle DTO drift fail during an active attempt.

---

# 72. Compatibility during migration

The current process-per-command mode will likely coexist temporarily with service mode.

During that period:

* both paths must use the same domain services;
* neither path gets unique semantic behavior;
* tests compare outputs where appropriate;
* direct CLI mode should gradually become recovery-only.

Avoid maintaining two independent implementations.

---

# 73. Configuration

Likely future configuration families include:

```text
server endpoint
DB pool size
server instance name
journal batch size
readiness loop interval
worker heartbeat interval
worker claim concurrency
provider configuration
workspace root
allowed network posture
shutdown grace
```

Security-sensitive values should use existing secret/configuration mechanisms rather than graph records.

---

# 74. Process ownership summary

```text
PostgreSQL
  durable source of truth

vector-server
  authoritative application/control plane

vector-agent-worker
  replaceable execution plane

attempt/session
  ephemeral bounded computation

client
  human/programmatic interface
```

This distinction should remain visible throughout future implementation.

---

# 75. Recommended decision

Adopt the following as the intended topology:

> Vector is a persistent service backed by PostgreSQL. `vector-server` is the authoritative long-running process that loads trusted modules once, maintains generic registries, processes AgentWorkDefinition readiness, owns queue/lease/materialization authority, and exposes typed APIs. `vector-agent-worker` is a separately restartable long-running execution process that registers capabilities, claims fenced work, invokes model/provider sessions, operates bounded host tools/workspaces, and returns observations/results. Individual model sessions are ephemeral and attempt-scoped. CLI, VS Code, and future user interfaces are clients of the server rather than independent Vector runtimes.

A monolithic daemon MAY be used as an implementation stepping stone if it preserves these logical interfaces.

Process-per-command operation MAY remain for bounded maintenance/recovery workflows.

Full microservice decomposition is deferred.

---

# 76. Open design questions

Future planning should explicitly resolve:

1. Exact local RPC transport.
2. Authentication for ordinary local clients.
3. Authentication/enrollment for workers.
4. Whether the first server supports live registry reload or restart-only activation.
5. How standalone maintenance obtains exclusive authority while server is active.
6. Exact pool sizing/configuration defaults.
7. Worker-side secret storage.
8. Whether Cline sessions execute inside worker process or a child runner process.
9. Whether writable-workspace attempts always use child isolation.
10. How server-bound tool RPC is exposed to the model adapter.
11. Whether attempt manifests are pushed with claims or fetched separately.
12. Worker concurrency defaults.
13. Repository serialization policy.
14. Registry-generation persistence format.
15. API protocol evolution.
16. Service supervision packaging.
17. Whether server should listen only on Unix socket by default.
18. When remote workers become supported.
19. Whether active-active server replicas are ever required.
20. How upgrades drain old in-flight attempts.

None of these open questions invalidate the recommended server/worker authority split.

---

# 77. Final invariant

Vector's durable intelligence must not depend on the lifetime of the process currently invoking a model.

The authoritative system lives in:

```text
database
+
trusted module/definition identity
+
durable graph
+
journal/cursors
+
Workflow state
```

A worker is replaceable.

A model session is disposable.

A CLI is a client.

That process topology enables the intended long-term behavior:

```text
human idea
→ persistent Vector service
→ automatically discovered agent work
→ replaceable workers
→ bounded agent execution
→ durable materialization
→ human questions when necessary
→ later answers
→ automatic continuation
→ iterative application development
```

without requiring one VS Code/Cline session—or any single agent process—to remain alive for the lifetime of the project.
