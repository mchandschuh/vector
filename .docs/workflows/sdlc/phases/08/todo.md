# Phase 08 — Durable Agent Roles, Tool APIs, and Workflow-Backed Hello World Todo

**Status:** Planned delivery ledger. Phase 07 proves bounded deterministic fixtures and
existing generic Workflow primitives, but does **not** provide persistent agent roles,
capability-aware worker claims, durable attempt suspension/resume, an agent-facing API,
or a running worker. The direct `automation/interactive_hello_world.js` experiment is an
external process-local precursor, not Phase 08 implementation evidence.

**Predecessors:** [Phase 06 — Workflow-Backed Automatic Execution](../06/README.md) ·
[Phase 07 — Workflow Review, Readying, and Observability](../07/README.md).
**Generic architecture owner:** [Workflow detailed design](../../../workflow/workflow_module_detailed_design.md)
§§5–6, 13, 21–22, 35–36, 46–47, and 53–59.
**Implementation prompts:** [steps/](./steps/README.md) provides detailed standalone prompts
for every row P8-01 through P8-20; the ledger remains authoritative for implementation status.

## Purpose and first vertical slice

Phase 08 turns the deterministic Phase 07 Hello World simulation into one durable,
pull-based, external-agent reference path. A human submits the ambiguous command
`build a hello world app`; a bounded clarification role proposes the language question;
the human answer is durable and re-evaluates only the affected target; then one
capability-matched implementor worker claims a ready successor, receives a
version/digest-bound context and a slim SDLC tool surface, runs Cline inside the existing
isolated runner boundary, and returns independently observed Git/terminal evidence for
independent review.

```text
human raw command
  → SDLC intake / exact scoped work
  → clarification-role target (capability matched)
  → agent proposes structured language question
  → durable SDLC clarification + generic Workflow wait
  → human-attributed answer
  → dirty target / deterministic readiness reconciliation
  → capability-matched implementor claim
  → exact context + attempt-bound role-tool manifest
  → external Cline / isolated repository / host observations
  → candidate ingestion
  → independently capability-matched review
  → accepted | revision-required | failed-terminal
```

The first slice is deliberately one namespace, one repository/branch write scope, one
language-choice policy, one clarification author profile, one implementor profile, one
reviewer profile, and `maxClaims = 1` per worker pull. It is not a general product
discovery engine, fleet scheduler, remote API service, or arbitrary MCP server.

## Architectural decisions to implement in order

### A. Agent profiles, worker capabilities, and target selection

An **agent profile** is immutable, versioned policy metadata—not a process credential and
not an agent transcript. Its descriptor has a stable `profileId`, exact profile version or
digest, role, declared capability IDs, allowed role-tool operation IDs, instruction/profile
 descriptor/artifact identity, output contract, profile-owned agent settings, runner limits, and filesystem/network
 posture. Secrets, raw database credentials, unbounded shell authority, and human approval
authority are prohibited from descriptors.

Domain modules declare profile/tool vocabulary; generic Workflow persists generic worker
registration/last-seen facts and binds a claim to a selected exact profile. Readiness or a
domain-owned execution-requirements provider returns the exact required profile/capability
set for a dispatchable target. Generic claim selection is:

```text
active queue projection
AND revalidated auto-dispatch readiness
AND target-required profile/capabilities ⊆ registered worker profile/capabilities
AND existing target and repository-write-scope exclusion
ORDER BY deterministic priority, tie breaker, target identity
```

Profile matching is a generic selector over opaque stable IDs. SDLC decides that
`sdlc.hello-world-implementor@1` or `sdlc.independent-reviewer@1` is required; Workflow
does not branch on those names. A worker may advertise multiple exact declared profiles but
does not gain the union of unrelated role tools for a claimed attempt.

### B. Domain-owned slim agent APIs and startup tool manifest

The existing CLI command registry is an operator interface, not an agent API. Phase 08
adds a separate declarative `agentToolDefinitions` contribution to trusted
`VdbDomainModule` releases. Core validates ownership, unique stable operation IDs,
descriptor/profile references, JSON request/result schemas, declared mutability, and
required capability. It loads descriptors only after the module source is verified and
the module is startup-admitted; it never imports arbitrary tool code from an agent request.

Each descriptor identifies its domain module and exposes a narrow module-owned executor
factory. The generic host constructs an **attempt-bound tool manifest** after claim and
context compilation. It contains only descriptors allowed by the selected exact profile,
with module/version/source-integrity plus canonical manifest digest, target/attempt/session
correlation, input/output schema versions, and expiry. The host validates each invocation,
enforces the attempt/role/capability/scope binding, supplies only a narrow DTO facade to the
module executor, redacts/bounds response data, records a safe invocation receipt, and fails
closed on expiry, stale lease, unknown operation, schema violation, or module/profile/digest
mismatch.

The runner may initially adapt this provider to Cline local-session `extraTools`. The same
`listTools`/`callTool` provider contract is intentionally compatible with Cline's MCP tool
adapter later; MCP is a transport adapter and never replaces Vector authorization. The
initial Cline session must use an explicit core-tool allowlist/policy in addition to this
role-tool manifest: `enableTools: true` by itself is not a role boundary.

Initial SDLC tool sets are deliberately small:

| Profile | Allowed SDLC role operations | Explicit exclusions |
| --- | --- | --- |
| `sdlc.clarification-author@1` | Read its bounded assigned context; propose one structured clarification question with rationale, affected exact references, answer format/options, and idempotency identity. | Answer/cancel/reopen a question; approve/finalize readiness; create arbitrary work; access Git, runner lease, or storage. |
| `sdlc.hello-world-implementor@1` | Read bounded assigned package/context; report a structured blocker or request clarification through the host; optionally report progress. | Direct record/queue/lease mutations, evidence/review acceptance, raw database/config/secrets, other targets, and self-captured authoritative results. |
| `sdlc.independent-reviewer@1` | Read a bounded independent-review packet and return a structured recommendation with exact citations. | Review its own implementation, accept directly, change candidate/evidence, or resolve human decisions. |

The runner, not a tool call from the agent, performs heartbeat, release/wait transition,
workspace creation, Git/build/test capture, Phase 02 ingestion, candidate submission,
and final workflow disposition.

### C. Durable human wait/resume

Workflow adds a generic durable wait/suspension projection linked to an exact target,
attempt (when a runner discovers the wait), domain-owned condition reference, waiter
reason, source idempotency key, and correlation/session identifiers. It does **not** store
or interpret an SDLC question answer. `waiting-for-human` releases/deactivates the active
lease before any human wait is exposed. The wait may be satisfied only through a domain
mutation/event whose exact successor reference is validated by the domain provider.

On an answer, cancellation, or supersession, the generic service marks the relevant target
dirty and reconciles it. A newly `auto-dispatch` successor/re-evaluated exact target enters
the existing queue projection normally; a still-blocked target has no queue row. Expiry,
release, cancellation, stale context, duplicate messages, and `executed-not-recorded` retain
their distinct recovery semantics. Workflow never assumes that every clarification answer
makes a target ready.

SDLC owns the language policy, structured clarification content, intended human answerer,
affected references, clarification successor semantics, and decision to generate successor
work/package versions. An agent's question proposal is untrusted until SDLC validates and
persists it under its selected policy; a human answer is explicitly human-attributed.

## Capability coverage register

## B0001 profile-driven runtime correction (2026-09-18)

B0001 is the approved breaking correction for the profile/Cline configuration boundary
identified by the P8-18 live audit. Autonomous Workflow profiles now own a required,
extensible `agentSettings` object with a literal bounded `systemPrompt` and ordered
`modelChain` entries. Generic core validates and digests the complete object; core
persistence stores it as `agent_settings`; SDLC definitions provide explicit
`openrouter` profile values. The runtime carries exact profile identity and the full
settings object, while application-owned API keys are injected only in memory at the
Cline boundary. Only the first model-chain entry is selected; escalation/fallback is
deferred.

The stable profile prompt and transient compiled Workflow context are separate. The
leased target context is compiled, bounded, redacted, and digest-recorded before the
adapter receives a deterministic prompt composition. Prompts, credentials, transcripts,
and raw sensitive context remain excluded from manifests, durable bundles, traces, and
failure receipts. The direct `automation/interactive_hello_world.js` prototype remains
outside this path.

Delivery/evidence record:

- B0001-01 contract: `72ff304`; focused Workflow profile tests passed.
- B0001-02 persistence: `897b177`; migration 049 and repository round-trip/fail-closed
  integration passed in a fresh disposable PostgreSQL fixture.
- B0001-03 SDLC migration: `e723e3f`; full module unit/integration suite passed in a
  fresh disposable fixture. The strict SDLC operator audit remains blocked by an existing
  duplicate `sdlc clarify answer` module command registration after namespace/install.
- B0001-04 runtime settings: `308921c`; focused Workflow/runner tests passed and exact
  profile/first-model/secret boundaries are covered.
- B0001-05 adapter boundary: `dba7e74`; focused adapter tests and strict fake-SDK audit
  proved explicit provider/model/prompt/key forwarding, restrictions, redaction, and cleanup.
- B0001-06 P8-18 composition: `8d54905`; focused Workflow/runner/module tests passed and
  the live path now resolves profile settings/context before adapter invocation.
- B0001-07 validation: `4def36a`; fresh P8-18 C2 and C3-B1 passed, but C3-B2 reached
  SDK session start and returned `finishReason=error` before any tool call (`toolCalls=0`,
  `toolCallAttempts=0`). C3-B3/C3-B4 and downstream C4/C5 remain unproven. The fresh
  container and data directory were absent after teardown. This is not P8-18 completion
  evidence and is not promoted by B0001.

B0001 does not implement model fallback/escalation, token limits, profile debug controls,
transcript continuation, provider credential storage, broad tools/MCP/network/shell
authority, or Python P8-19 migration. Existing typecheck runner-session export errors and
the SDLC command-registry collision remain separately owned blockers.

This register compares the Phase 08 plan directly to the supplied inventory. A **row**
means the capability is a bounded Phase 08 delivery; **existing boundary** means its
primitive already exists but its listed integration is owned by a named Phase 08 row;
**deferred** means it is deliberately not claimed by the Phase 08 Hello World slice.
No `deferred` item is an implicit Phase 08 completion criterion.

### Supplied partially implemented capabilities

| Capability | Current boundary | Phase 08 disposition |
| --- | --- | --- |
| Command provenance is retained only in the Hello World process; general SDLC record persistence is missing. | Direct prototype only. | **P8-02** persists bounded raw-command provenance. |
| Explorer can propose questions, but they are not automatically persisted as clarification requests. | Proposal-only focused role. | **P8-13** validates/persists a live agent proposal under SDLC policy. |
| Client can display questions, but no agent-question-to-inbox flow exists. | Existing inbox/list transition. | **P8-13** emits a durable clarification/inbox item; **P8-14** supplies answer coordination. |
| Human answers can request readiness re-evaluation, but no coordinator performs it. | Existing transition/provider signal. | **P8-14** publishes condition satisfaction; **P8-08** drives dependent reconciliation. |
| Successor work items can be represented, but creation/re-evaluation is not orchestrated. | Domain records can represent successors. | **P8-07** specifies successor semantics; **P8-14/P8-08** enact and reconcile them. |
| Ready targets can reconcile into the durable Workflow queue, but reconciliation is caller-driven. | Existing `WorkflowReconciliationService`. | **P8-08** adds bounded scheduled/on-event reconciliation; **P8-11** consumes it. |
| Claims, leases, heartbeats, terminal operations, release, and expiry APIs exist, but no worker runtime consumes them. | Existing generic primitives. | **P8-09** publishes a runner-safe façade; **P8-11/P8-12/P8-13/P8-15/P8-16** consume lifecycle operations. |
| Runner-to-Workflow result submission is composable but disconnected from interactive Hello World. | Existing ingestion coordinator/candidate façade. | **P8-15** connects host observations; **P8-18/P8-19** prove reference integration. |
| Candidate capture, validation, and repair history exist in bounded fixtures but not a continuous worker. | Existing `IsolatedRunner` and coordinator. | **P8-15** integrates one worker attempt; **P8-16** owns terminal/recovery loop. |
| Review/acceptance policies exist, but review is not automatically dispatched after worker output. | Existing independent review evaluator. | **P8-17** creates/queues a separate review target. |
| Python is prototype-supported but not independently live-demonstrated. | Prototype supports `main.py`. | **P8-19** independently proves selected Python path after JavaScript baseline. |
| Prototype verifies execution/teardown but not complete SDLC evidence chain. | Direct process-local result. | **P8-18/P8-19** prove durable receipts/review/teardown. |

### Supplied not-implemented capabilities

| Capability | Phase 08 disposition |
| --- | --- |
| General natural-language intake into requirements, architecture, criteria, tests, and work items. | **Deferred:** unrestricted product discovery exceeds Phase 07 U1/U2 boundary. **P8-02** is bounded command provenance plus supplied scope/package inputs only. |
| Automatic conversion of `build a hello world app` into a workflow-addressable SDLC target. | **P8-02/P8-07** bounded Hello World intake and target/package construction. |
| Agent analyzes command, returns structured question, client presents it, human answers, implementation resumes. | **P8-07/P8-11/P8-12/P8-13/P8-14/P8-08/P8-18**. |
| Agent-driven language selection; client currently asks deterministically. | **P8-07/P8-12/P8-13**; agent proposes the question, human selects language. |
| Durable `waiting-for-human` state. | **P8-06**. |
| Durable attempt-to-clarification linkage. | **P8-06/P8-13**. |
| Automatic Workflow resume after a human answer. | **P8-14/P8-08/P8-11/P8-12**. |
| Durable session checkpoints or same-session continuation. | **Deferred:** Phase 08 records session correlation/disposition only. **P8-11/P8-12** starts a fresh, pinned session after each claim; continuation/checkpoint lifecycle needs separate recovery design. |
| Automatic launch of a fresh successor agent session after clarification. | **P8-11/P8-12/P8-14**. |
| Notifications, callbacks, events, webhooks, or subscriptions for answers. | **Deferred:** P8-14 uses an in-process/domain condition notification and P8-08 bounded polling; external delivery is later transport/UI work. |
| Generic arbitrary `enqueue(task)` API. | **Deferred by design:** queue remains a readiness projection; **P8-08** never introduces arbitrary enqueue. |
| Automatic discovery/population from new domain records. | **Deferred:** P8-02 registers only bounded intake-created target; broad discovery requires domain lifecycle policy. |
| Background or scheduled Workflow reconciliation. | **P8-08** bounded interval/on-condition reconciliation. |
| Persisted agent-profile registry. | **P8-03**. |
| Persisted role registry. | **P8-03:** generic registry stores opaque profile/role declarations; SDLC vocabulary is **P8-07**. |
| Versioned capability declarations and grants. | **P8-03/P8-04**. |
| Worker registration or capability advertisement. | **P8-04/P8-11**. |
| Capability-aware role-to-task matching. | **P8-05/P8-11**. |
| Durable role/provider/model configuration in Workflow. | **P8-03** profile registry; **P8-11/P8-12** bind selected model/session configuration without persisting secrets. |
| Long-running agent-worker pull loop / production process polling queue. | **P8-11** supplies a bounded long-running external worker loop; fleet/deployment supervision remains deferred. |
| Automatic Cline launch from claimed task. | **P8-11/P8-12**. |
| Generic worker-facing CLI/API for claim and lease operations. | **P8-09** runner-facing typed API/library; operator CLI and remote HTTP API are deferred. |
| Automatic heartbeat management from a live agent worker. | **P8-12**. |
| Automatic complete/fail/retry submission by a worker. | **P8-16**. |
| Crash recovery around live agent sessions. | **P8-16:** lease/session disposition and no-repeat external-effect recovery; durable Cline checkpoint/resume remains deferred. |
| Parent/child agent-run relationships. | **Deferred:** no multi-agent hierarchy in the first slice; retain simple causation references only. |
| Durable agent workflow state separate from execution observations. | **P8-06/P8-11/P8-16** attempt/wait/session lifecycle state remains separate from Phase 02 observations. |
| Full queue → Cline → runner → ingestion → review orchestration. | **P8-08 through P8-18**. |
| Persistent Workflow-backed Hello World execution. | **P8-18** JavaScript baseline and **P8-19** Python proof. |
| Independent review integrated into interactive Hello World prototype. | **P8-17/P8-18** create the durable replacement path; direct prototype remains unmodified precursor. |
| Phase 02 ingestion integrated into interactive Hello World prototype. | **P8-15/P8-18** integrate the durable replacement path; direct prototype remains unmodified precursor. |
| Automatic merge, push, deployment, or production orchestration. | **Deferred:** explicitly out of scope. |

## Ordered delivery ledger

Every row below is a planned delivery contract, not proof that the capability already
exists. Complete rows in order and refresh `.docs/current-task/` for each row. New
durable generic state requires a core-owned, domain-neutral numbered migration under
`src/core/storage/postgres/sql/`; `modules/` own no DDL. Every rejected mutation requires
read-after-rejection non-persistence. Every strict durable fixture uses generated identities,
explicit teardown, and final absence proof.

- [x] **P8-01 | Blocking — adopt Phase 08 decisions and closed terms.** Define stable
  identifiers, error/receipt envelopes, source idempotency, correlation rules, availability
  gates, and ownership for raw command, execution requirement, role/profile, worker,
  capability grant, agent tool, manifest, wait, session, and runner result. State that queue
  projections are not arbitrary jobs and that agent tools are not CLI commands. **Evidence:**
  decision/adoption and static contract review. **Non-goal:** persistence or worker execution.
  **Proven 2026-09-16:** `node scripts/test/phase8_decision_adoption_test.js --strict`,
  `npm run audit:phase8-decisions -- --strict`, `npm run check:audit-manifest`,
  `npm run typecheck`, and `git diff --check` passed. Evidence tier: documentation
  review / CLI audit. No runtime availability is claimed.

- [x] **P8-02 | Blocking — persist bounded raw-command provenance and intake.** Add an SDLC
  public intake façade that stores the originating human command as a durable record and
  creates a bounded requirement/work-item draft only when exact repository, product scope,
  acceptance-criterion/test-policy references, and actor provenance are supplied. Reject
  missing scope rather than infer architecture or general requirements. **Evidence:** focused
  SDLC schema/provider tests and strict PostgreSQL provenance/rejection audit. **Non-goal:**
  general natural-language product discovery.
  **Proven 2026-09-17:** colocated `BoundedIntakeService` unit tests passed 7/7;
  strict fresh-process PostgreSQL audit `node --import tsx scripts/test/phase8_bounded_intake_test.js --strict`
  passed H1/B1/B2/B3/N1/N2/N3/N4/T1/T2, proving exact human provenance, canonical replay/conflict,
  rejection readback, no Workflow target/queue/attempt/lease side effect, and fixture teardown/absence.
  `npm run check:audit-manifest`, `npm run typecheck`, syntax checks, and `git diff --check` passed.
  Evidence tier: unit / CLI audit / fresh-process PostgreSQL.

- [x] **P8-03 | Blocking — add generic versioned profile/role and capability declarations.**
  Add core contracts and domain-neutral persistence for immutable profile descriptors,
  opaque role/capability IDs, enabled/disabled lifecycle, integrity digest, and non-secret
  model/runner constraints. Modules contribute vocabulary; core validates identity/lifecycle
  and retains profile-version history. **Evidence:** focused tests and strict PostgreSQL
  profile-version/disable/rejection/portability audit. **Non-goal:** worker registration or
  target matching.
  **Proven 2026-09-17:** focused `WorkflowProfileService` tests passed 4/4; strict fresh-process
  PostgreSQL audit `node --import tsx scripts/test/phase8_profile_declarations_test.js --strict`
  passed migration replay, synthetic non-SDLC portability, exact/enabled lookup, immutable
  supersession/history, source replay/conflict, secret rejection, invalid lookup, disable/fail-closed,
  and teardown/absence. `npm run check:audit-manifest`, `npm run typecheck`, syntax checks, and
  `git diff --check` passed. Evidence tier: unit / CLI audit / fresh-process PostgreSQL.

- [x] **P8-04 | Blocking — add generic worker registration and capability grants.** Add a
  runner-facing registration/renewal façade that persists worker instance identity, advertised
  exact profile versions, capability-grant digest, last-seen/expiry, and safe endpoint-free
  metadata. Reject unregistered, expired, disabled, or profile-mismatched workers. **Evidence:**
  strict PostgreSQL restart/expiry/idempotency/rejection audit. **Non-goal:** claiming work.
  **Proven 2026-09-17:** focused `WorkflowWorkerService` tests passed 3/3; strict fresh-process
  PostgreSQL audit `node --import tsx scripts/test/phase8_worker_registration_test.js --strict`
  passed migration replay, exact profile/grant admission, fresh-service restart readback,
  expiry/reaping, explicit replacement/revocation, grant/secret/active-conflict negatives,
  no target/queue/attempt/lease side effect, and teardown/absence. Manifest check, typecheck,
  syntax checks, and `git diff --check` passed. Evidence tier: unit / CLI audit / fresh-process PostgreSQL.

- [x] **P8-05 | Blocking — make claim selection capability aware.** Extend generic target
  execution requirements and `claimNext` so it selects only an active queue projection whose
  exact required profile/capabilities are satisfied by the registered worker, before stable
  `SKIP LOCKED` ordering. Bind the chosen profile/grant digest to the attempt while retaining
  token fencing and repository-write-scope exclusion. **Evidence:** strict competing-worker
  audit. **Non-goal:** worker polling or transport.
  **Proven 2026-09-17:** generic Workflow lease/profile/worker unit tests passed 9/9;
  strict fresh-process PostgreSQL audit `node --import tsx scripts/test/phase8_capability_claim_test.js --strict`
  passed capability matching, deterministic incompatible-row skipping, scope/provenance,
  source replay, expired/missing/disabled fail-closed availability, and teardown/absence.
  `npm run check:audit-manifest`, `npm run typecheck`, syntax checks, and `git diff --check` passed.
  Evidence tier: unit / CLI audit / fresh-process PostgreSQL / synthetic portability.

- [x] **P8-06 | Blocking — add generic durable wait and attempt-condition linkage.** Add
  `waiting-for-human` attempt/wait lifecycle state and generic persistence for exact target,
  attempt, condition reference, reason, idempotency, and correlation. Transitioning to wait
  releases/deactivates the lease while retaining history; duplicate/stale/cancelled/expired
  transitions fail closed. **Evidence:** strict PostgreSQL wait/release/restart/reclaim audit.
  **Non-goal:** SDLC question semantics or answer delivery.
  **Proven 2026-09-17:** focused `WorkflowWaitService` tests passed 3/3; strict fresh-process
  PostgreSQL audit `node --import tsx scripts/test/phase8_wait_state_test.js --strict` passed
  atomic lease retirement, stale-token rejection, restart readback, exact condition satisfaction,
  fresh reclaim, cancellation/expiry history, no notification/SDLC side effect, and teardown/absence.
  Manifest check, typecheck, syntax checks, and `git diff --check` passed. Evidence tier:
  unit / CLI audit / fresh-process PostgreSQL.
  **Second-pass reverified 2026-09-17:** corrected stale migration-tail assertion to ordered
  inventory-position proof; final combined strict fixture `vector-p80610-final-1789674796-8592`
  passed P8-06 lifecycle/replay/rejection/teardown invariants with explicit container/data absence;
  scoped commit `23911ff`.

- [x] **P8-07 | Blocking — define SDLC role profiles, clarification target, and successor/package requirements.**
  Add the SDLC `clarification-author`, Hello World implementor, and independent-reviewer
  profile definitions; evolve policy/package/planned-commit contracts to declare their required
  exact profile/capability sets and successor dispositions. From the bounded intake record,
  construct and register the addressable clarification-author target/package with exact command,
  work-item, repository, scope, and language-policy inputs. Define language-policy-supported
  values and successor mapping without granting approval/evidence authority. **Evidence:**
  schema/provider/target-registration/readiness/context tests and strict policy/rejection audit.
  **Non-goal:** persisting an agent question or inferring an unscoped target.
  **Proven 2026-09-17:** focused SDLC provider/manifest tests passed 6/6; strict fresh-process
  PostgreSQL audit `node --import tsx scripts/test/phase8_clarification_targets_test.js --strict`
  passed exact clarification target provenance, human-only readiness boundary, synthetic generic
  provider portability, invalid authority/language/reference rejection, no queue/attempt side effect,
  and teardown/absence. Manifest check, typecheck, syntax checks, and `git diff --check` passed.
  Evidence tier: module unit / CLI audit / fresh-process PostgreSQL / synthetic portability.
  **Second-pass reverified 2026-09-17:** added validated generic module profile contributions for
  clarification-author, Hello World implementor, and independent reviewer plus exact successor/package
  policy; final combined strict fixture `vector-p80610-final-1789674796-8592` passed role-policy,
  target/readiness, portability, and teardown invariants; scoped commit `3385bf4`.
  **B0013-02 reverified 2026-09-24:** fresh sourced PostgreSQL fixture `b0013-c2-after-1790266561-484211`
  passed the current five-profile role-policy and clarification-target owner with all invariants proven;
  fixture teardown/absence passed.

- [x] **P8-08 | Blocking — run bounded durable reconciliation after intake and answers.** Add
  a core runner/scheduler-safe reconciliation façade plus one bounded periodic/on-condition
  reconciler. It consumes registered exact targets and later condition notifications, marks only
  affected targets dirty, evaluates readiness, creates/removes queue projections, and never
  offers arbitrary enqueue or broad discovery from all new records. This makes the P8-07
  clarification-author target dispatchable before a worker polls. **Evidence:** strict
  PostgreSQL initial-target/dependency-only invalidation/requeue/unrelated-target/restart audit.
  **Non-goal:** fleet scheduler or webhook delivery.
  **Proven 2026-09-17:** focused `WorkflowReconciliationService` tests passed 4/4; strict fresh-process
  PostgreSQL audit `node --import tsx scripts/test/phase8_reconciliation_test.js --strict` passed
  explicit batch bounds, fresh/blocked/stale projection reconciliation, restart replay, idempotent
  requeue, per-target failure containment, and teardown/absence. Manifest check, typecheck, syntax
  checks, and `git diff --check` passed. Evidence tier: unit / CLI audit / fresh-process PostgreSQL /
  synthetic readiness portability.
  **Second-pass reverified 2026-09-17:** added core migration 047 and source-idempotent condition
  notification intake with provider-dependent dirtying and no direct queue write; final combined strict
  fixture `vector-p80610-final-1789674796-8592` passed notification, bounded/requeue/failure/teardown
  invariants with notification/queue absence; scoped commit `2b69ceb`.
  **Proven 2026-09-17:** focused `WorkflowReconciliationService` tests passed 4/4; strict fresh-process
  PostgreSQL audit `node --import tsx scripts/test/phase8_reconciliation_test.js --strict` passed
  explicit batch bounds, fresh/blocked/stale projection reconciliation, restart replay, idempotent
  requeue, per-target failure containment, and teardown/absence. Manifest check, typecheck, syntax
  checks, and `git diff --check` passed. Evidence tier: unit / CLI audit / fresh-process PostgreSQL /
  synthetic readiness portability.

- [x] **P8-09 | Blocking — publish the generic worker control façade.** Expose typed,
  lease-scoped runner operations for register, reconcile, claim-one, heartbeat, compile context,
  wait/release/fail, executed-not-recorded, candidate completion, and expiry reaping. Keep
  repositories, transactions, raw credentials, and generic operator CLI commands unavailable to
  agents/modules. **Evidence:** public façade unit/contract tests and strict stale-token/
  unavailable-capability audit. **Non-goal:** remote HTTP/gRPC transport.
  **Proven 2026-09-17:** focused `WorkflowRunnerControlService` tests passed 3/3; strict
  fresh-process PostgreSQL audit `node --import tsx scripts/test/phase8_worker_control_test.js --strict`
  passed DTO-only safe claim/control composition, context/wait/candidate delegation, missing-generation,
  stale-token, wrong-worker rejection, and teardown/absence. Manifest check, typecheck, syntax checks,
  and `git diff --check` passed. Evidence tier: unit / CLI audit / fresh-process PostgreSQL.
  **Second-pass reverified 2026-09-17:** completed worker register/renew, reconcile/notify, and safe
  attempt-status DTO operations and removed arbitrary target payloads from receipts; final combined
  strict fixture `vector-p80610-final-1789674796-8592` passed DTO/authority/teardown invariants with
  explicit absence; scoped commit `70d4167`.

- [x] **P8-10 | Blocking — add trusted declarative domain agent-tool definitions.** Extend
  `VdbDomainModule`/loader/startup/module registry with validated `agentToolDefinitions`:
  stable operation ID, module/profile/capability binding, request/result schemas, mutability,
  DTO executor factory, redaction/size policy, and source/version integrity. The descriptor
  descriptor validation consumes the opaque generic profile identity from P8-03 and the SDLC role binding
  from P8-07. Reject duplicate, malformed, untrusted, or unavailable descriptors. **Evidence:**
  **Proven 2026-09-17:** focused descriptor/module tests passed 5/5; strict fresh-process PostgreSQL
  audit `node --import tsx scripts/test/phase8_agent_tool_definitions_test.js --strict` passed descriptor
  identity/schema/profile/capability admission, duplicate/forbidden/identity rejection, synthetic
  non-SDLC portability, and profile teardown/absence. Manifest check, typecheck, syntax checks, and
  `git diff --check` passed. Evidence tier: unit / CLI audit / fresh-process PostgreSQL / synthetic portability.
  module startup and synthetic non-SDLC portability/admission/denial audit. **Non-goal:**
  executing a tool for an attempt.
  **Second-pass reverified 2026-09-17:** added descriptor API/digest, bounded description,
  attempt/target/context/lease/session scope expiry, and explicit denied-authority admission; final
  combined strict fixture `vector-p80610-final-1789674796-8592` passed descriptor, synthetic portability,
  and teardown invariants with explicit absence; scoped commit `65d10b8`.
  **B0013-02 reverified 2026-09-24:** the same fresh sourced fixture passed the current six-descriptor
  set, requirement-author profile admission, duplicate/forbidden/identity negatives, synthetic portability,
  and teardown/absence.

- [x] **P8-11 | Blocking — assemble an attempt-bound tool manifest and pull worker.** After a
  compatible claim and compiled context, construct a canonical digest-pinned manifest limited
  to the selected profile, target, lease expiry, context/package, and session correlation.
  Implement one external `vector-agent-runner` loop with `maxClaims=1`, bounded polling/backoff,
  worker registration, reconciliation/claim, fresh-session launch request, cleanup, and safe
  status. Its first target is the queued P8-07 clarification-author target. **Evidence:** strict
  fresh-process PostgreSQL claim-to-manifest/pull-worker audit. **Non-goal:** session execution,
  daemon supervision, or concurrent writers.
  **Proven 2026-09-17:** focused attempt-manifest/worker tests passed 2/2; strict fresh-process
  PostgreSQL audit `node --import tsx scripts/test/phase8_attempt_manifest_test.js --strict` passed
  one-claim safe DTO/manifest provenance, deterministic restart replay, mismatched identity rejection,
  and teardown/absence. Manifest check, typecheck, syntax checks, and `git diff --check` passed.
  Evidence tier: unit / CLI audit / fresh-process PostgreSQL / synthetic portability.

- [x] **P8-12 | Required — run Cline with only the pinned role tools and manage heartbeats.**
  Adapt the manifest provider to Cline local `extraTools` (transport-neutral `listTools`/
  `callTool` for later MCP), select explicit Cline built-in-tool allowlists, disable unnecessary
  spawn/team behavior, correlate a fresh Cline session to the attempt, and renew lease while
  active. Expiry/cancellation/session failure stops tools and hands control to recovery.
  **Evidence:** adapter tests and strict stale/unlisted-tool/no-database-environment/
  **Proven 2026-09-17:** focused `ClineAdapter` tests passed 2/2; strict fake-SDK audit
  `node --import tsx scripts/test/phase8_cline_adapter_test.js --strict` passed explicit built-in/tool
  restrictions, fresh-session cleanup, heartbeat containment, unlisted/expired rejection, and no
  transcript/external fixture state. Manifest check, typecheck, syntax checks, and `git diff --check`
  passed. Evidence tier: unit / CLI audit / fake-SDK adapter.
  **Proven 2026-09-17:** focused `ClineAdapter` tests passed 2/2; strict fake-SDK audit
  `node --import tsx scripts/test/phase8_cline_adapter_test.js --strict` passed explicit built-in/tool
  restrictions, fresh-session cleanup, heartbeat containment, unlisted/expired rejection, and no
  transcript/external fixture state. Manifest check, typecheck, syntax checks, and `git diff --check`
  passed. Evidence tier: unit / CLI audit / fake-SDK adapter.
  heartbeat-stop audit. **Non-goal:** durable same-session checkpoint/resume.

- [x] **P8-13 | Blocking — persist an agent-proposed clarification and enter human wait.**
  Use the live clarification-author session from P8-12 to call one bounded SDLC operation with
  schema-valid structured question, attempt/profile/context/input provenance. Validate language
  policy; persist/reuse the clarification request; link it to the P8-06 wait; and expose it
  through the existing human-inbox read surface for the client. The host then releases the
  attempt into `waiting-for-human`; agents cannot answer/cancel/reopen/approve. **Evidence:**
  strict PostgreSQL/Cline agent-question/inbox/wait/authority/idempotency audit. **Non-goal:**
  human answer, successor creation, or resumption.
  **Proven 2026-09-17:** focused SDLC agent-clarification tests passed 6/6; strict fresh-process
  PostgreSQL/fake-Cline audit `node --import tsx scripts/test/phase8_agent_clarification_test.js --strict`
  passed one-question persistence, generic wait delegation, human-filtered inbox, replay, answer/foreign-
  target/wrong-human/language rejection, no queue/attempt side effect, and teardown/absence. Manifest
  check, typecheck, syntax checks, and `git diff --check` passed. Evidence tier: module unit / CLI audit /
  fresh-process PostgreSQL / fake-Cline.

- [x] **P8-14 | Blocking — coordinate human answer to successor and condition satisfaction.**
  Extend the human clarification transition path so an intended human's valid answer records its
  exact successor reference, emits one idempotent domain condition-satisfied notification, and
  asks SDLC to create/update the defined successor work/package records. The P8-08 reconciler
  consumes that notification, so only a ready successor re-enters the queue and P8-11 launches a
  fresh matching session. Wrong-human, agent, stale, invalid-language, duplicate, and cancelled
   cases remain non-mutating. **Evidence:** strict PostgreSQL attributed-answer/successor/
   requeue/fresh-session/rejection audit. **Proven 2026-09-17:** focused answer/successor/reconciliation
   tests passed 13/13; strict fresh-process PostgreSQL audit `npm run audit:phase8-human-answer-successor -- --strict`
   passed attributed successor/condition, rejection containment, and teardown/absence with generated namespace
   and disposable container/data directory removed. Manifest, typecheck, lint, syntax, and `git diff --check`
   passed. **Non-goal:** notification/webhook delivery or session continuation.

- [x] **P8-15 | Required — integrate host-observed isolated execution and Phase 02 ingestion.**
  Have the worker host compose `IsolatedRunner` and `RunnerIngestionCoordinator` for the
  compatible implementor target created after P8-14: create the worktree, capture candidate
  OID/diff/snapshots, run bounded declared commands, redact output, ingest snapshot/run/result
  receipts, retain repair history, and keep agent claims separate. **Evidence:** strict real-Git
  candidate/validation/ingestion/repair audit. **Non-goal:** complete/fail/retry orchestration.
  **Proven 2026-09-17:** `npx vitest run modules/sdlc/tests/unit/RunnerObservationService.test.ts modules/sdlc/tests/unit/RunnerIngestionCoordinator.test.ts --reporter=dot` passed 8/8; strict `node --import tsx scripts/test/phase8_observed_execution_test.js --strict` passed host-observation, agent-claim, Phase 02 bridge, and teardown invariants against disposable PostgreSQL/Git fixture `vector-p815-411189` on port 55415. The container, generated data directory, and ID file were explicitly removed and verified absent after root-owned cleanup. Typecheck, lint, syntax, manifest, and whitespace checks passed. Evidence tier: unit / CLI audit / fresh-process PostgreSQL / real-Git.

- [x] **P8-16 | Blocking — automate worker terminal disposition and crash recovery.** Add one
  bounded worker state machine that submits candidate completion, release, fail, retry, or
  `executed-not-recorded` reconciliation with source idempotency. Persist session start/end/
  failure disposition separately from execution observations; after a crash/expiry, do not
  repeat an unknown external effect and permit only a fresh successor session where policy
  allows. **Evidence:** strict PostgreSQL/Git crash/expiry/unknown-effect/retry audit.
  **Non-goal:** Cline transcript checkpoint restoration or parent/child agents.
  **Proven 2026-09-17:** focused disposition/control tests passed 9/9; strict
  `node --import tsx scripts/test/phase8_runner_disposition_test.js --strict` passed
  complete/replay, unknown-effect no-repeat, stale-token rejection, and teardown against
  disposable PostgreSQL/Git fixtures. Typecheck, lint, syntax, manifest, and whitespace checks
  passed. Evidence tier: unit / CLI audit / fresh-process PostgreSQL / real-Git.
  **Second-pass reverified 2026-09-17:** added transaction-scoped source-key fencing and
  conflicting session identity rejection. Focused disposition tests passed 7/7; strict
  disposable PostgreSQL/Git audit passed B1/B2/N1/N2/N3/T1, including unknown-effect
  no-repeat, stale authority, conflicting replay, and `container_absent=PASS data_absent=PASS`.
  Commit `c6c51e6`; evidence tier: unit / CLI audit / fresh-process PostgreSQL / real-Git.

- [x] **P8-17 | Required — automatically create and dispatch independent review work.** On
  candidate completion, have SDLC create/register the exact review successor, apply the
  independent reviewer profile requirement, and let P8-08 reconciliation plus P8-11 capability
  capability matching dispatch it. Provide a separate read-only review packet/tools; reject
  implementor profile, worker, or session reviewing/accepting its own candidate. **Evidence:** strict
  PostgreSQL/Git review-dispatch/self-review/revision-versus-retry audit. **Non-goal:**
  merge/push/deploy.
  **Proven 2026-09-17:** focused review/provider tests passed 12/12; strict
  `node --import tsx scripts/test/phase8_review_dispatch_test.js --strict` passed durable
  review packet/registration/queue/replay, self-review, acceptance-authority, and teardown
  invariants against disposable PostgreSQL/Git fixture on port 55417. Typecheck, lint, syntax,
  manifest, and whitespace checks passed. Evidence tier: unit / CLI audit / fresh-process
  PostgreSQL / real-Git.
  **Second-pass reverified 2026-09-17:** canonicalized bounded packet references, required
  durable replay lookup, and added revised-candidate identity coverage. Focused tests passed
  8/8; strict disposable PostgreSQL/Git audit passed B1/B2/B3/B4/N1/N2/T1, including
  distinct revised review, self-review/acceptance rejection, and teardown/absence. Commit
  `31865e5`; evidence tier: unit / CLI audit / fresh-process PostgreSQL / real-Git.

- [x] **P8-18 | Blocking — prove persistent real-agent JavaScript Hello World.** In a strict
  fresh-process PostgreSQL/Git fixture, persist `build a hello world app`, register/reconcile the
  clarification-author target, run a real bounded clarification-author Cline session, expose its
  persisted question through the client inbox read surface, prove no retained lease during
  waiting, record the human JavaScript answer, prove successor/requeue/fresh compatible session,
  run a Cline implementor, ingest host-observed exact `Hello World` output, then dispatch and
  complete independent review. Capture profile/manifest/session/lease/candidate/receipt
  correlations and teardown/absence. **Non-goal:** general code generation quality. **Evidence:**
  strict fresh-process PostgreSQL/Git real-agent JavaScript fixture, named authority-negative
  operations, and final teardown/absence.
  **Implemented-unproven 2026-09-17 second pass:** the audit now refuses to load runner/provider
  code unless an explicit composed durable fixture is available. JavaScript preflight/report,
  provider-not-invoked strict negative (`P8_DURABLE_FIXTURE_REQUIRED`), syntax, typecheck, lint,
  manifest, and whitespace checks passed. The required durable/live evidence remains unproven.
  **Fresh B0003 reassessment 2026-09-18:** strict disposable PostgreSQL/Git live audit reached C3-B2
  after the shared Cline wrapper was added. It emitted a safe `cline_sdk_start_config` trace before
  the clarification model request (`providerId=openrouter`, effective profile model
  `openai/gpt-4o-mini`, credential presence only, bounded 250-character previews, one admitted
  tool, `builtInToolCount=0`). The SDK still returned `finishReason=error` without an error payload;
  C3-B2/C3-B3/C3-B4 and downstream C4/C5 remain unproven. C2/C6 passed and the disposable
  database/container/Git fixture were torn down and verified absent. Evidence tier: fresh-process
  PostgreSQL/Git/provider CLI audit; no P8-18 promotion.
  **Proven 2026-09-21:** a fresh strict explicit-provider disposable PostgreSQL/Git/OpenRouter
  audit passed the complete JavaScript owner gate. It proved C2-H1/C2-B1..B3/C2-N1,
  C3-B1..B4, C4-B1..B4, C5-B1..B5/C5-N1, and C6-N1..N3. The run observed real Cline SDK
  session starts, OpenRouter HTTP 200 transport, restricted clarification and implementor
  tool calls, host-owned `index.js` creation, exact `node index.js` output `Hello World`,
  candidate/snapshot/run/result receipts, token-fenced disposition, and an independently
  claimed review. The unique PostgreSQL container, data directory, Git fixture, and generated
  state were absent after teardown. P8-18 is proven independently; P8-20 remains a separate
  final-gate decision.

- [x] **P8-19 | Required — independently prove persistent real-agent Python Hello World.**
  Repeat P8-18 with a human Python answer and `main.py`/`python3` declared validation, proving
  supported-language selection, successor/package generation, worker execution, Phase 02
  receipts, and independent review are not JavaScript-only. **Evidence:** separate strict
  PostgreSQL/Git real-agent fixture and teardown/absence. **Non-goal:** expanding languages or
  treating two examples as general-language support.
  **Implemented-unproven 2026-09-17 second pass:** retained independent `p819_` identities and
  exact `main.py`/`python3 main.py` validation, and added predecessor/provider-not-invoked guards.
  Python preflight/report, strict `P8_18_LIVE_EVIDENCE_REQUIRED` negative, syntax, typecheck,
  lint, manifest, and whitespace checks passed; the durable/live evidence remains blocked.
  **Proven 2026-09-18:** P8-19 now owns a separate `p819_` strict Python fixture rather than a
  direct SDK smoke test. Its fresh explicit-provider disposable PostgreSQL/Git audit passed
  `H1`, `H2`, `B1`, and `T1`; concrete durable graph/clarification steps `C2-B1..B3/C2-N1` and
  `C3-B1..B4`; Python successor `C4-B1..B4`; and execution/review `C5-B1..B5/C5-N1`. Real
  OpenRouter HTTP 200 sessions made only the provider-safe aliases for the authorized
  clarification operation and `sdlc.hello-world.write-main-python@1`; the host wrote only
  `main.py`, independently observed `python3 main.py` output `Hello World`, ingested the
  candidate/snapshot/run/result receipts, persisted disposition, and claimed independent review.
  Strict descriptor admission and fixture teardown passed; the disposable container and root-owned
  data directory were absent after cleanup. Evidence: `/tmp/p819-live-owner-final-1789836934.log`.
  The pre-existing aggregate P8-18 C2-H1 count/reporting limitation remains separately visible and
  is not used as Python evidence.

- [x] **P8-20 | Blocking — publish Phase 08 audit matrix and final gate.** Add a named matrix
  and audit-manifest owner for each implemented row, availability/help/catalog/schema/module
  portability checks, focused worker/agent fixtures, and an isolated aggregate audit. Do not
  promote Phase 08 when an asserted composite rule lacks a dedicated executable owner.
  **Evidence:** fresh final-gate results, scoped diff, and documentation review. **Non-goal:**
  promoting deferred transport, session-continuation, fleet, or deployment capabilities.
  **Implemented-unproven 2026-09-17 second pass:** matrix rows and manifest owners are parsed
  and checked for all six P8-15–P8-20 rules; the final gate also requires every row to be
  implemented, independent JS/Python live run IDs, and preserved deferred scope. Matrix
  coverage (111 rules), manifest (91 audits), module catalog, schema extracts, decision
  adoption, typecheck, lint, syntax, and whitespace passed. The corrected strict final gate
  **Proven 2026-09-21:** the strict final gate was run with the independently recorded live
  evidence identifiers `p818_d67d340671bf` for JavaScript and
  `/tmp/p819-live-owner-final-1789836934.log` for Python. H1/H2/B1/B2/B3/N1/N2/N3/T1 all
  passed and the gate reported `PROMOTED PHASE_08`. Matrix/manifest coverage and audit-manifest
  checks also passed. Deferred transport/session-continuation/fleet/deployment scope remains
  explicitly unpromoted.

## Required dependency chain

The Phase 08 implementation sequence is intentionally producer-before-consumer. A later row
may use a previously delivered primitive but may not simulate its missing predecessor:

```text
P8-01 closed contracts
  → P8-02 persisted bounded command/intake
  → P8-03 profile/capability identities → P8-04 worker registration → P8-05 matching
  → P8-06 generic wait/attempt-condition state
  → P8-07 SDLC role bindings + registered clarification target
  → P8-08 reconciliation queues that target → P8-09 runner façade
  → P8-10 trusted role-tool descriptors → P8-11 claimed attempt-bound manifest/pull worker
  → P8-12 fresh restricted Cline session + heartbeat
  → P8-13 agent question persistence + durable wait + client inbox read
  → P8-14 human answer/successor/condition notification → P8-08 requeue → P8-11 fresh session
  → P8-15 host observation/Phase 02 ingestion → P8-16 terminal/recovery
  → P8-17 independent review target/reconciliation/worker
  → P8-18 JavaScript reference proof → P8-19 Python proof → P8-20 final gate
```

The existing client/inbox presentation is deliberately a read operation in P8-13; Phase 08 does
not add notification transport. The runner starts a fresh session after a requeued successor;
it never assumes durable same-session continuation.

## Required Phase 08 audit invariants

The final matrix assigns a dedicated strict audit owner to each P8 row and additionally proves:

1. Queue population remains exact-readiness reconciliation, not `enqueue(task)` or discovery of
   arbitrary records.
2. Profile/role/capability/worker/target/attempt/context/manifest/session correlations are
   versioned, digest-bound where required, reconstructible, and secret-free.
3. A trusted domain module can contribute a restricted role tool, while malformed/untrusted/
   duplicate descriptors and stale/unlisted calls fail closed.
4. Agent question, human answer, wait release, dependent invalidation, successor re-evaluation,
   fresh compatible worker session, and requeue preserve distinct authority and durable history.
5. Live-worker heartbeat, failure, expiry, cancellation, and unknown-external-effect recovery
   never permit a stale lease/session to mutate state or repeat an unknown side effect.
6. Runner-observed Git/terminal/Phase 02 facts remain distinct from agent claims; candidate
   completion automatically produces independently capability-matched review work.
7. JavaScript and Python persistent real-agent Hello World fixtures independently prove the full
   reference path and final fixture absence.

## Explicitly deferred beyond Phase 08

- General autonomous natural-language product/architecture/criterion/test discovery; automatic
  discovery of every new domain record; broad decomposition trees; W8 semantic enrichment and
  broad W9/W10 fan-out/fan-in/cross-domain workflows.
- Durable Cline transcript checkpoints, same-session continuation, parent/child agent hierarchies,
  and remote session recovery. Phase 08 uses fresh attempt-correlated sessions only.
- Notification delivery, callbacks, webhooks, subscriptions, inbox UI, remote HTTP/gRPC APIs,
  arbitrary MCP server installation, browser/network authority, and worker-fleet deployment.
- Concurrent repository writers, multi-repository execution, daemon supervision, automatic
  merge/push/deploy, model escalation, calibrated quality scoring, or general production
  orchestration.
- Arbitrary `enqueue(task)` APIs, module-private DDL, agent-visible secrets/database credentials,
  agent self-acceptance, or treating an agent response/passing tool call as authoritative evidence.
