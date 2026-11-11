> **Historical review artifact — superseded.** The adopted stable normative AgentWorkDefinition design is [`agent_work_definition_detailed_design.md`](./agent_work_definition_detailed_design.md). This artifact remains preserved for review history and does not define the active Phase 09 schedule.

# Generalized Agent Work Definition Design

**Status:** Proposed architecture; not an implementation commitment or a claim of runtime availability.

**Date:** 2026-09-23

**Related material:**

- [`workflow_module_detailed_design.md`](./workflow_module_detailed_design.md) — broader Workflow architecture and durable coordination model.
- [`../sdlc/phases/08/steps/P8-01-decisions-and-closed-terms.md`](../sdlc/phases/08/steps/P8-01-decisions-and-closed-terms.md) — agent/runner authority boundaries.
- [`../sdlc/phases/09/planning.md`](../sdlc/phases/09/planning.md) — Phase 09 reuse rules and current scope.

## 1. Purpose

This document specifies a proposed generic `AgentWorkDefinition` abstraction. A work definition is a **trusted, module-supplied composition contract** that turns bounded graph state into potentially queued, lease-bound agent work.

It closes the composition gap between existing Vector primitives:

- domain-module loading and registration;
- exact Workflow targets;
- domain-owned readiness and invalidation;
- durable readiness projections, queues, attempts, and leases;
- profile-bound model/prompt/tool policy;
- context compilation and attempt manifests;
- governed record/relationship mutation plans.

It does **not** add a second queue, scheduler, lease protocol, SQL interface, or agent authority model. It gives modules one coherent way to state what an agentic role means while retaining core ownership of operational state and security-sensitive execution mechanics.

The intended pipeline is:

```text
trusted module loads a definition
  -> core runs bounded discovery over graph changes or a backfill cursor
  -> definition resolves candidates to exact Workflow targets
  -> definition evaluates domain readiness
  -> core persists projections and admits only auto-dispatch work to its queue
  -> capability-matched worker claims a fenced lease
  -> core assembles profile, model, tools, prompt context, and workspace plan
  -> external agent uses only attempt-scoped, manifest-admitted interfaces
  -> agent emits a closed-schema proposal/result
  -> trusted materializer validates and maps it to a generic MutationPlan
  -> records/relationships change with exact provenance
  -> core marks affected registrations dirty, reconciles, and discovers again
```

The output of one agent is ordinary graph state, not an agent-controlled successor queue. New work is discovered and admitted by the same generic process.

## 2. Terms and normative language

The words **MUST**, **MUST NOT**, **SHOULD**, **SHOULD NOT**, and **MAY** are normative.

| Term | Meaning |
| --- | --- |
| **Definition** | An immutable, trusted module contribution describing one class of agent work. |
| **Candidate** | A bounded, graph-grounded suggestion that may resolve to a target. It is not queue state. |
| **Target** | An exact `WorkflowTarget` registered through the core target facade. |
| **Readiness** | A deterministic domain decision about one exact target. It is distinct from candidate discovery and prompt compilation. |
| **Projection** | Core-owned durable readiness/queue eligibility state derived from a target and readiness decision. |
| **Attempt** | A core-owned operational execution history record. It is not a domain record or evidence receipt. |
| **Lease capability** | Opaque, token-fenced authority held by a worker for one active attempt. |
| **Manifest** | Immutable, safe attempt handoff DTO. Its host capability is deliberately not serialized to the agent. |
| **Proposal** | Schema-bounded untrusted agent output. It is not a raw mutation plan. |
| **Materializer** | Trusted module code that validates a proposal and maps it to restricted generic mutations. |
| **Exact work** | Work intentionally tied to specific immutable record versions or repository snapshots. |
| **Current-only work** | Work whose definition requires relevant logical records to remain current at selected lifecycle checkpoints. |
| **Dirty target** | A registered target whose prior readiness projection may need re-evaluation. Dirty does not mean cancelled or stale. |

## 3. Goals

The design SHALL:

1. Preserve generic core ownership of queue, projection, attempt, lease, session, and transaction state.
2. Preserve module ownership of domain vocabulary, discovery semantics, readiness, prompt-context selection, and proposal materialization policy.
3. Allow new useful work to emerge after graph mutation without agent-selected direct successor dispatch.
4. Bind every execution to immutable definition, profile, target, context, tool, workspace, and lease provenance.
5. Allow useful historical/exact-version work as well as current-only work.
6. Prevent an old agent result from silently mutating a newer record version that it did not examine.
7. Fail closed when required modules, definitions, profiles, tools, context, workspace inputs, or leases are unavailable, ambiguous, stale where required, or incompatible.
8. Remain portable: core MUST not branch on SDLC role names, record type names, relationship predicates, provider names, or module IDs.
9. Limit discovery, graph reading, fan-out, retries, prompt size, tools, model turns, and workspace resources.
10. Preserve auditable causality from source graph state through execution and subsequent graph changes.

## 4. Non-goals and explicit deferrals

This proposal SHALL NOT:

- provide arbitrary `enqueue(task)`;
- give agents SQL, storage, transactions, repositories, credentials, or `VdbCommandContext`;
- let an agent select an arbitrary work definition, profile, model, tool, target, repository, path, or authority;
- make model output proof of execution, acceptance, or domain evidence;
- grant agents finalization, approval, risk acceptance, human-answer, merge, push, deploy, or self-review authority;
- treat a context bundle as a transcript continuation/checkpoint facility;
- provide broad worker-fleet orchestration, arbitrary browser/network research, or parent/child agent orchestration;
- introduce module-private Workflow DDL or a module-owned transaction boundary;
- guarantee exactly-once external effects;
- silently imply multi-repository writable execution.

Initial workspace support is deliberately limited to no workspace or a single read-only checkout at an exact commit. Writable candidate worktrees and multi-repository snapshots are later, independently auditable workstreams.

## 5. Existing platform capabilities and ownership

The proposal is additive composition over current core services. It does not recast existing services as SDLC-specific machinery.

| Concern | Existing source/service | Owner now and after this proposal |
| --- | --- | --- |
| Verified executable module loading | `src/core/modules/TrustedModuleRuntimeLoader.ts`, module registry | Core loads only trusted, verified module releases. |
| Module contribution declaration | `src/core/modules/domainModule.ts` | Module declares contributions; core validates activation. |
| Exact target registration | `WorkflowTargetService` | Core persists registrations; module target semantics resolve exact targets. |
| Readiness and invalidation | `WorkflowReadinessService` | Module decides semantics; core invokes, validates, and projects results. |
| Projection/reconciliation | `WorkflowReconciliationService`, projection repository | Core owns durable queue eligibility and reconciliation. |
| Claim/revalidation/lease | `WorkflowLeaseService` | Core owns fenced claims, heartbeat, completion, failure, release, expiry. |
| Profile policy and model chain | `WorkflowProfileService`, `WorkflowAgentRuntimeService` | Profile owns role/model/tool policy; core resolves exact enabled versions. |
| Prompt rendering | `WorkflowContextService` | Module selects content; core renders, redacts, budgets, hashes, and binds it to a lease. |
| Attempt manifest | `WorkflowAttemptManifestService` | Core emits immutable safe runtime provenance. |
| Tool definitions | `AgentToolDefinition` in `domainModule.ts` | Trusted modules declare tools; core admits an attempt-scoped subset. |
| Atomic graph mutation | `MutationPlanService`, `MutationPlan` contracts | Trusted code submits bounded plans; core owns atomic execution and idempotency. |
| Records and governed relationships | record/relationship services | Core enforces versioning, schema, and relationship policy. |

### 5.1 Current capability versus proposed seam

The following are **already implemented primitives**, not promises created by this document: target registration, readiness evaluation, dirty-target lookup, reconciliation, queue eligibility, claim-time readiness revalidation, leases, profiles, context compilation, manifests, and mutation plans.

The following are **proposed new generic seams**: `AgentWorkDefinition`, a definition registry, bounded discovery, graph-change fan-out, execution planning, workspace lifecycle, materialization receipts, and work-definition manifest provenance. They MUST be separately implemented and tested before any module claims availability.

## 6. Authority model

### 6.1 Core owns mechanics

Core MUST exclusively own:

- trusted loading and contribution uniqueness checks;
- durable target registrations, projections, queues, attempts, leases, sessions, and waits;
- worker capability matching and token fencing;
- profile lifecycle lookup and exact runtime resolution;
- tool admission, session/lease expiry enforcement, and schema boundaries;
- context rendering, redaction, size limits, digesting, and bundle persistence;
- workspace root, path derivation, checkout lifecycle, cleanup, and reaping;
- mutation-plan transaction execution and idempotency;
- graph-change receipts, reconciliation budgets, discovery budgets, and loop limits;
- audit/provenance records for every lifecycle transition.

### 6.2 Modules own semantics

A trusted module work definition MUST own only domain-specific semantics:

- candidate selection from bounded graph inputs;
- exact target resolution;
- readiness meaning and scheduling hints;
- freshness requirements for its own target/input classes;
- prompt-context selection and semantic section content;
- role/profile/tool references that are subsets of declared module policy;
- closed result/proposal schema and semantic validation;
- proposal-to-domain-mutation mapping;
- module-specific retry/escalation reason vocabulary.

### 6.3 Agents own no workflow authority

An agent MUST NOT receive direct authority to:

- enqueue or claim arbitrary work;
- read/write queue, target, projection, lease, attempt, session, profile, worker, or manifest storage;
- access arbitrary records or relationships outside admitted tools/context;
- access raw host paths, repository credentials, database credentials, or service credentials;
- submit raw `MutationPlan` operations;
- create assertions/evidence merely by claiming an observation;
- alter definition/profile/workspace/freshness policy;
- map its old result onto a newer source version.

## 7. Module registration contract

`VdbDomainModule` SHOULD gain an optional contribution beside its current target/readiness/context/profile/tool arrays:

```ts
export interface VdbDomainModule {
  readonly apiVersion: 1;
  readonly id: string;
  readonly version: string;

  // Existing contribution arrays omitted.
  readonly agentWorkDefinitions?: readonly AgentWorkDefinition[];
}
```

The definition is trusted executable module code, like the existing Workflow provider callbacks. It MUST only load through the verified module runtime path. Its identity is bound to the module ID, module version, and verified source integrity.

### 7.1 Definition contract

```ts
export interface AgentWorkDefinition {
  readonly definitionApiVersion: 1;
  readonly id: string;
  readonly version: string;

  readonly moduleId: string;
  readonly moduleVersion: string;
  readonly sourceIntegrity?: `sha256:${string}`;
  readonly descriptorDigest: `sha256:${string}`;

  readonly execution: AgentWorkExecutionBinding;
  readonly workspace: AgentWorkspaceRequirement;
  readonly stopPolicy: AgentStopPolicy;
  readonly output: AgentOutputContract;
  readonly loopPolicy: AgentWorkLoopPolicy;
  readonly freshness: AgentWorkFreshnessPolicy;

  discoverCandidates(
    request: AgentWorkDiscoveryRequest,
    graph: AgentWorkGraphReader,
  ): Promise<AgentWorkDiscoveryResult>;

  resolveTarget(
    candidate: AgentWorkCandidate,
    records: WorkflowTargetRecordReader,
  ): Promise<WorkflowTarget | null>;

  evaluateReadiness(
    target: WorkflowTarget,
    records: WorkflowTargetRecordReader,
  ): Promise<WorkflowReadinessDecision>;

  compilePromptContext(
    target: WorkflowTarget,
    records: WorkflowTargetRecordReader,
  ): Promise<AgentPromptContextCompilation>;

  validateProposal?(
    proposal: AgentMutationProposal,
    target: WorkflowTarget,
    records: WorkflowTargetRecordReader,
  ): Promise<AgentProposalValidation>;
}
```

The core registry MUST reject a definition when identity, API version, digest, module ownership, unique key, referenced policy, or static bounds are invalid. It MUST reject ambiguity rather than selecting by load order.

### 7.2 Identity, versions, and digests

Definition IDs SHOULD be globally descriptive and major-versioned:

```text
<module-id>.<work-name>@<major>
```

Examples:

```text
sdlc.requirement-ambiguity-detector@1
sdlc.requirement-consistency-review@1
sdlc.repository-bound-requirement-author@1
sdlc.architecture-option-proposer@1
sdlc.test-strategy-author@1
sdlc.planned-commit-proposer@1
sdlc.implementation-candidate-producer@1
sdlc.independent-candidate-review@1
```

The descriptor digest MUST canonically cover all static policy, including identity, execution binding, workspace requirements, stop policy, output contract, loop policy, and freshness policy. It MUST NOT cover ambient secrets, worker-specific lease tokens, or generated timestamps.

Existing attempts remain bound to the exact definition version/digest in their manifest. A module upgrade MUST NOT silently reinterpret a running attempt or accepted historical receipt.

## 8. Candidate discovery and exact target resolution

Candidate discovery is a module semantic operation, but all graph access, boundedness, deduplication, registration, and reconciliation are core responsibilities.

### 8.1 Discovery request and candidate

```ts
export interface AgentWorkDiscoveryRequest {
  readonly definitionId: string;
  readonly namespace: string;
  readonly changedRefs?: readonly QualifiedRecordVersionRef[];
  readonly cursor?: string;
  readonly maxRecords: number;
  readonly maxRelationships: number;
  readonly maxCandidates: number;
  readonly batchKey: string;
}

export interface AgentWorkCandidate {
  readonly candidateId: string;
  readonly sourceRefs: readonly QualifiedRecordVersionRef[];
  readonly sourceDigest: `sha256:${string}`;
  readonly discoveryReason: string;
  readonly selector: Readonly<Record<string, unknown>>;
}

export interface AgentWorkDiscoveryResult {
  readonly candidates: readonly AgentWorkCandidate[];
  readonly nextCursor?: string;
  readonly omissions: readonly {
    readonly candidateId?: string;
    readonly reasonCode:
      | 'BUDGET_EXCEEDED'
      | 'SOURCE_UNRESOLVABLE'
      | 'UNSUPPORTED_SCOPE'
      | 'STALE_SOURCE'
      | 'POLICY_EXCLUDED';
  }[];
}
```

Every source reference MUST be exact: namespace, logical ID, record ID, and positive record version. A selector is bounded module data used to resolve target semantics; it MUST NOT be a SQL expression, raw graph query, shell command, host path, credential, or arbitrary remote URL.

### 8.2 Bounded graph reader

The current target reader intentionally provides exact reads. Discovery requires a separate, bounded read-only port rather than broadening `VdbCommandContext` or exposing storage:

```ts
export interface AgentWorkGraphReader {
  getExact(ref: QualifiedRecordVersionRef): Promise<WorkflowTargetRecord | null>;
  getCurrentRef(ref: QualifiedRecordVersionRef): Promise<WorkflowCurrentRefResult>;
  listIncoming(ref: QualifiedRecordVersionRef, options: AgentWorkRelationshipReadOptions): Promise<readonly WorkflowIncomingRelationship[]>;
  listOutgoing(ref: QualifiedRecordVersionRef, options: AgentWorkRelationshipReadOptions): Promise<readonly WorkflowOutgoingRelationship[]>;
  findCurrent(request: AgentWorkCurrentRecordQuery): Promise<AgentWorkCurrentRecordPage>;
}
```

The first implementation SHOULD be narrower: changed exact refs, exact reads, and bounded incoming/outgoing relationship reads only. Global scans and expressive graph predicates should wait until their authorization, cost, cursor, and audit contracts are explicit.

The reader MUST enforce namespace/authorization rules, relationship/type allow-lists, cursor and item limits, and exact-reference results. It MUST disclose neither denied record contents nor storage implementation details.

### 8.3 Discovery coordinator

The proposed `AgentWorkDiscoveryService` MUST:

1. resolve only activated, unambiguous definitions;
2. invoke discovery with fixed resource budgets;
3. validate candidate shape, source exactness, digest, definition binding, and duplicate policy;
4. invoke `resolveTarget` using a narrow exact-record reader;
5. register targets through `WorkflowTargetService` or an equivalent core-owned registration path;
6. reconcile only resulting/affected target registrations through `WorkflowReconciliationService`;
7. return an idempotent receipt for candidates, registrations, readiness outcomes, omissions, and failures;
8. never expose a queue-write operation to the definition.

A candidate is not work until it resolves and registers as an exact target. A registered target is not queueable until its readiness outcome is `auto-dispatch` and generic projection rules permit queue admission.

## 9. Readiness, projections, queueing, and claim

The current core already separates target registration, readiness evaluation, durable projection/reconciliation, and lease claim. This design retains that separation.

```text
candidate
  -> resolve exact WorkflowTarget
  -> register target idempotently
  -> evaluate readiness
  -> reconcile durable projection
  -> queue only auto-dispatch targets
  -> claim revalidates exact readiness
```

`evaluateReadiness` MUST remain deterministic for the supplied state. It MUST return the same exact target and a complete input digest, evaluator/policy identity, reason list, and scheduling hint required by current Workflow contracts.

Core MUST continue to enforce that:

- only `auto-dispatch` targets enter/re-enter the queue;
- a scheduling hint is present when auto-dispatch is requested;
- queue entries are rebuildable projections, not domain commands;
- claiming revalidates readiness and input digest;
- an unavailable/ambiguous provider fails closed;
- a definition cannot directly create a lease or attempt;
- a worker cannot claim outside its registered profile/capability constraints.

### 9.1 Distinguish the three evaluations

The following MUST remain separate operations:

| Operation | Question answered | Authority |
| --- | --- | --- |
| Candidate discovery | “Could graph state imply this work?” | Module semantics under core-bounded reads. |
| Readiness | “May this exact target be queued/claimed now?” | Module semantics, core projection/queue enforcement. |
| Prompt-context compilation | “What exact, safe information is supplied to this attempt?” | Module selection, core rendering/redaction/budget enforcement. |

Prompt context is not readiness evidence, and readiness reasons are not permission to send arbitrary graph data to an external agent.

## 10. Freshness, supersession, and dirty-target semantics

### 10.1 Normative rule

**Marking a target dirty means its previously persisted readiness projection may require re-evaluation. It MUST NOT mean automatic cancellation, lease revocation, or “latest version only.”**

Vector records are immutable versions. A newer successor can make one class of work stale while another class remains useful and intentionally historical. The definition, not generic core, determines this semantic distinction.

Examples of valid exact/historical work:

- extract metadata from `requirement@v4`;
- summarize an archived design decision;
- compare two specified historical versions;
- review a candidate at a pinned commit;
- compute enrichment that explicitly attaches to the historical version examined.

Examples commonly requiring currentness:

- author the current product requirement set;
- propose architecture options for current drivers;
- generate current planned commits;
- decide current product requirements readiness;
- execute work requiring the current implementation package/base snapshot.

### 10.2 Freshness policy

Each definition MUST declare an explicit policy:

```ts
export interface AgentWorkFreshnessPolicy {
  readonly requiredAt: Readonly<{
    readonly discovery: 'exact-only' | 'must-be-current';
    readonly queueAdmission: 'exact-only' | 'must-be-current';
    readonly claim: 'exact-only' | 'must-be-current';
    readonly contextCompilation: 'exact-only' | 'must-be-current';
    readonly materialization: 'exact-only' | 'must-be-current';
  }>;

  readonly supersessionBehavior:
    | 'continue-on-exact-version'
    | 'do-not-claim-if-superseded'
    | 'stop-before-context-if-superseded'
    | 'allow-result-but-reject-current-state-mutation'
    | 'require-explicit-rebase';

  readonly invalidatingInputs: readonly {
    readonly logicalTypes?: readonly string[];
    readonly predicates?: readonly string[];
    readonly effect: 'invalidate' | 'historical-only' | 'recompute-if-needed';
  }[];
}
```

`must-be-current` means core MUST use an authorized current-ref lookup at the declared checkpoint and the definition MUST treat unavailable/current/superseded states deliberately. It does not mean a module can infer currentness through raw storage queries.

### 10.3 Lifecycle effects

#### Queued but unclaimed target

When a relevant graph change occurs, core marks the target dirty and reconciles it. A current-only target may become `stale` or otherwise non-auto-dispatch and lose queue eligibility. A historical enrichment target may remain `auto-dispatch`; its source version is still a valid intentional input.

#### Claimed active lease

A graph-change notification MUST NOT automatically revoke an active lease. The attempt manifest pins its exact target, context, tools, and workspace/snapshot. The definition’s freshness policy controls the next required checkpoint:

```text
historical enrichment:   continue on the examined exact version
current planner:         re-evaluate before context/materialization; stop if superseded
snapshot code review:    finish against the pinned commit; attach output to that commit
implementation work:     require an explicit rebase/new target for a changed base
```

Core MAY stop a session when another independent safety rule requires it, including lease expiry, heartbeat loss, policy violation, workspace violation, or hard resource limit. Supersession alone does not create that generic rule.

#### Result materialization

Materialization is the final freshness fence. An agent that reviewed `requirement@v4` MAY create a finding explicitly attached to `requirement@v4`; it MUST NOT silently update, finalize, or enrich `requirement@v5` as if it had examined that version.

For `must-be-current` materialization policy, core and the materializer MUST revalidate currentness before any mutation. For exact-only policy, mutations MUST remain attached to the exact version/snapshot declared in the proposal provenance. A rebase is a new explicit target/attempt, never an implicit retarget.

### 10.4 Recommended policy presets

| Preset | Typical roles | Required behavior |
| --- | --- | --- |
| `historical-enrichment` | entity extraction, historical summary, fixed-version classification | Exact source remains processable after successor creation; result is historical. |
| `current-only-decision` | requirement authoring, current readiness, architecture selection support | Currentness required at queue/claim/context/materialization; superseded work does not silently proceed. |
| `snapshot-bound-review` | code review, dependency inventory, reproducibility analysis | Pinned commit is authoritative; result may persist only with explicit snapshot provenance. |
| `rebase-required-candidate` | implementation candidate production | Candidate may be recorded against old base, but must not be represented as valid for a new base without an explicit rebase. |

### 10.5 Current reference result

Core SHOULD extend the narrow reader with an explicit, fail-closed result rather than just a boolean:

```ts
export interface WorkflowCurrentRefResult {
  readonly status: 'current' | 'superseded' | 'missing' | 'unavailable';
  readonly requested: QualifiedRecordVersionRef;
  readonly current?: QualifiedRecordVersionRef;
}
```

This lets definition code distinguish a known successor from missing state or an authorization/backend inability to determine currentness.

## 11. Execution binding: profile, model chain, capability, and tools

The profile remains the authoritative source of stable role policy: system prompt, ordered model chain, capability IDs, admitted operation IDs, runner constraints, filesystem/network posture, output contract identity, and denied authority.

```ts
export interface AgentWorkExecutionBinding {
  readonly profile: {
    readonly profileId: string;
    readonly declarationVersion: number;
    readonly roleId: string;
    readonly requiredCapabilityIds: readonly string[];
  };

  /** A subset of the profile's allowed tool operations. */
  readonly allowedToolOperationIds: readonly string[];

  readonly modelSelection: {
    readonly mode: 'profile-primary' | 'profile-ordered-fallback';
    readonly allowedModelIndexes: readonly number[];
  };
}
```

At activation, core MUST reject definitions where:

- the exact profile declaration is missing, disabled, or superseded for the requested role;
- definition capabilities are not a subset of profile capabilities;
- definition tools are not a subset of profile tool allow-list;
- a referenced tool is not declared by the same verified module/profile/version or fails its capability binding;
- a selected model index does not exist in the profile model chain;
- identity/digest ownership is ambiguous or inconsistent.

The definition MAY narrow a profile’s model fallback behavior but MUST NOT inject arbitrary provider/model pairs, API keys, or credentials. The runner receives only the selected exact runtime configuration through existing profile-runtime resolution.

## 12. Prompt and context compilation

The final prompt consists of three ownership-separated parts:

1. **Profile-owned system instructions** — stable role policy and denied authority.
2. **Core-owned safety/session instructions** — lease, tool, workspace, output, and secret-handling boundaries.
3. **Definition-owned work context** — selected exact domain facts, task constraints, readiness explanation when appropriate, workspace summary, and output request.

The definition returns a semantic compilation, not a complete privileged session:

```ts
export interface AgentPromptContextCompilation {
  readonly status: 'compiled' | 'blocked' | 'stale' | 'unverifiable';
  readonly target: WorkflowTarget;
  readonly inputRefs: readonly QualifiedRecordVersionRef[];
  readonly inputDigest: `sha256:${string}`;
  readonly selectionWatermark: string;
  readonly compiler: { readonly id: string; readonly version: string };
  readonly sections: readonly AgentPromptContextSection[];
  readonly omissions: readonly AgentPromptContextOmission[];
  readonly inference: readonly WorkflowReadinessInference[];
}

export interface AgentPromptContextSection {
  readonly sectionId: string;
  readonly order: number;
  readonly required: boolean;
  readonly purpose:
    | 'task'
    | 'constraints'
    | 'readiness-explanation'
    | 'source-material'
    | 'workspace'
    | 'output-contract';
  readonly content: string;
  readonly sourceRefs: readonly QualifiedRecordVersionRef[];
}
```

Core MUST retain the responsibilities already embodied by `WorkflowContextService`: stable section ordering, required-section validation, safe redaction, bounded rendering, omission receipt, prompt digest, and lease revalidation before persistence. A missing/stale/unverifiable required context MUST prevent dispatch according to the definition stop/freshness policy; it MUST NOT cause a model call with silently degraded input.

## 13. Workspace and repository lifecycle

### 13.1 Definition requirement

```ts
export interface AgentWorkspaceRequirement {
  readonly mode:
    | 'none'
    | 'repository-read-only'
    | 'repository-write-candidate';
  readonly scope: 'target-repository' | 'workspace-snapshot';
  readonly snapshotPolicy: 'exact-commit-required' | 'current-branch-read-only';
  readonly maxRepositories: number;
  readonly networkPolicy: 'none' | 'declared-remote-fetch-only';
  readonly cleanupPolicy: 'dispose-on-session-end';
}
```

The initial supported subset SHOULD be:

```text
none | repository-read-only
target-repository
exact-commit-required
one repository maximum
no network
dispose-on-session-end
```

### 13.2 Core-owned layout and isolation

The proposed `WorkflowWorkspaceService` MUST derive a host path from opaque core identifiers, never a raw remote/repository name:

```text
/tmp/vector/workflows/
  workers/<worker-instance>/
    attempts/<attempt-id>/
      repositories/<repository-scope-digest>/
        checkout/
```

The repository-scope digest SHOULD cover repository exact reference, branch/scope, immutable commit OID, and workspace mode. Human-readable repository names MAY exist only as sanitized diagnostics. They MUST NOT determine path identity.

The service MUST:

- validate the repository binding and required immutable commit before checkout;
- create per-attempt isolated directories with restrictive permissions;
- prevent traversal and symlink escape;
- bind workspace ownership to the active attempt/lease/session;
- provide a safe workspace receipt/digest to the manifest;
- clean up on normal completion and reap abandoned/expired attempt directories;
- never expose repository credentials or arbitrary host roots to the agent.

Writable worktrees, Git observation/ingestion, and candidate promotion need their own design and tests before `repository-write-candidate` is enabled.

## 14. Stop, retry, escalation, and session boundaries

Prompt text is not a control boundary. The host/runner MUST enforce bounded execution policy.

```ts
export interface AgentStopPolicy {
  readonly maxWallClockMs: number;
  readonly maxModelTurns: number;
  readonly maxToolCalls: number;
  readonly maxToolFailures: number;
  readonly maxOutputBytes: number;
  readonly maxWorkspaceBytes?: number;
  readonly stopOn: readonly (
    | 'output-contract-satisfied'
    | 'required-context-missing'
    | 'required-context-stale'
    | 'human-authority-required'
    | 'policy-blocked'
    | 'lease-expiring'
    | 'workspace-policy-violation'
    | 'tool-contract-violation'
  )[];
  readonly retry: {
    readonly maxAttempts: number;
    readonly retryableFailureClasses: readonly string[];
    readonly backoffPolicyId: string;
  };
}
```

Core MUST terminate or prevent execution when hard limits, lease validity, admitted-tool boundaries, or workspace policy are violated. A provider/session failure is operationally distinct from a domain block, a required human authority decision, and a rejected proposal. Retry policy MUST never turn a finalization/approval/human-answer need into automatic agent authority.

If external effects may have occurred but durable recording is uncertain, the existing `executed-not-recorded` posture remains required; core MUST reconcile rather than blindly repeat work.

## 15. Output, proposal validation, and materialization

### 15.1 Closed result contract

An agent returns a schema-bounded proposal, not raw graph mutations:

```ts
export interface AgentOutputContract {
  readonly outputContractId: string;
  readonly resultSchema: Readonly<Record<string, unknown>>;
  readonly allowedOutcomeKinds: readonly (
    | 'proposal'
    | 'question'
    | 'finding'
    | 'recommendation'
    | 'candidate-change'
    | 'blocked'
    | 'no-op'
  )[];
  readonly authority: {
    readonly mayCreateProposal: boolean;
    readonly mayCreateHumanQuestion: boolean;
    readonly mayCreateCandidate: boolean;
    readonly mayFinalize: false;
    readonly mayApprove: false;
    readonly mayAcceptRisk: false;
    readonly mayQueueArbitraryWork: false;
    readonly mayClaimEvidence: false;
    readonly mayMutateWorkflow: false;
  };
}

export interface AgentMutationProposal {
  readonly proposalId: string;
  readonly workDefinitionId: string;
  readonly workDefinitionVersion: string;
  readonly target: QualifiedRecordVersionRef;
  readonly manifestDigest: `sha256:${string}`;
  readonly contextInputDigest: `sha256:${string}`;
  readonly resultDigest: `sha256:${string}`;
  readonly outputContractId: string;
  readonly proposal: Readonly<Record<string, unknown>>;
  readonly sourceIdempotencyKey: string;
}
```

### 15.2 Trusted materializer

Only trusted module code may convert a validated proposal to the existing generic `MutationPlan` operations (`create-record`, `update-record`, `create-relationship`, and where separately authorized `create-assertion`). The materializer MUST:

1. validate manifest, lease/session, definition, profile, target, context, and output-contract provenance;
2. validate the closed JSON schema and domain semantics;
3. apply currentness/rebase checks required by the freshness policy;
4. enforce duplicate and source-idempotency behavior;
5. map only permitted domain objects/relationships to a bounded mutation plan;
6. execute via `MutationPlanService`, never a module-owned transaction;
7. return exact created/updated references and relationship IDs;
8. emit graph-change input for later invalidation/discovery.

The agent MUST NOT receive the generic mutation-plan grammar, a mutation executor, a transaction, or a broad command accepting arbitrary mutation JSON.

### 15.3 Materialization receipt

```ts
export interface AgentProposalMaterializationReceipt {
  readonly status: 'created' | 'unchanged';
  readonly proposalRef?: QualifiedRecordVersionRef;
  readonly createdRefs: readonly QualifiedRecordVersionRef[];
  readonly updatedRefs: readonly QualifiedRecordVersionRef[];
  readonly relationshipIds: readonly string[];
  readonly changedRefs: readonly QualifiedRecordVersionRef[];
  readonly mutationPlanReceipt: MutationPlanReceipt;
}
```

This receipt creates the auditable bridge from untrusted output to governed graph state. It is not evidence that a human accepted or approved the proposal.

## 16. Graph-change-driven rediscovery and invalidation

Graph changes are the only generic trigger for progressive discovery. This replaces direct agent authority such as `deriveSuccessors()` or `enqueue(nextTask)`.

```text
validated proposal
  -> trusted materializer
  -> atomic record/relationship changes
  -> exact changed refs
  -> mark affected existing targets dirty
  -> reconcile existing registrations
  -> bounded discovery across selected definitions
  -> register/reconcile newly discovered exact targets
```

The current `acceptConditionSatisfied` seam is specific to a durable condition notification and MUST NOT be overloaded to pretend every record mutation is condition satisfaction. Introduce a separate core-owned graph-change facade:

```ts
export interface WorkflowGraphChangedRequest {
  readonly changedRefs: readonly QualifiedRecordVersionRef[];
  readonly reasonCode: string;
  readonly sourceAuthority: string;
  readonly sourceIdempotencyKey: string;
  readonly correlationId: string;
}
```

The proposed service MUST persist/replay this request idempotently, ask registered providers/definitions which registrations are affected, mark only valid existing registrations dirty, reconcile under a bounded budget, then invoke bounded discovery using the changed exact refs. It MUST NOT make all targets dirty or allow a module to queue a target directly.

Discovery and invalidation are different effects of the same graph change:

- invalidation/reconciliation revisits **existing registrations**;
- discovery identifies **potentially new registrations**.

## 17. Idempotency, CAS, loops, provenance, and audit

### 17.1 Idempotency and CAS

Every durable request MUST have a stable source idempotency key under a declared source authority. Retries with the same key and semantically identical request MUST return an unchanged/previous receipt; mismatched replays MUST fail visibly rather than overwrite history.

Readiness, context, materialization, and graph-change handling MUST bind to exact source versions/digests. Any compare-and-swap conflict or freshness mismatch MUST result in a clear stale/rebase/retry disposition, never a silent retarget.

### 17.2 Loop control

```ts
export interface AgentWorkLoopPolicy {
  readonly maxDepth: number;
  readonly maxActiveCandidatesPerRoot: number;
  readonly requiresMaterialInputChangeForRepeat: boolean;
  readonly prohibitedAncestorDefinitionIds?: readonly string[];
  readonly maxDiscoveryAttemptsPerSourceDigest: number;
}
```

Core MUST enforce:

- uniqueness of active work by definition ID/version, source digest, and applicable repository scope;
- no rediscovery of terminal identical input unless explicit retry policy permits it;
- root correlation/depth limits;
- ancestor cycle prevention;
- global/per-definition candidate, registration, reconciliation, and queue budgets;
- deterministic ordering where a bounded batch exceeds capacity;
- complete lineage from target to manifest to proposal to materialized refs to later discovery.

An agent proposal MUST NOT name arbitrary definitions to invoke. Core selects trusted active definitions according to configured discovery routing and resource policy.

### 17.3 Required provenance

An accepted result and every derived target SHOULD be reconstructable through:

```text
definition ID/version/digest
  -> candidate source refs/digest
  -> exact target/version digest
  -> readiness decision/input digest
  -> projection/queue entry
  -> worker registration/grant and lease/attempt
  -> profile/model/tool/context/workspace manifest data
  -> proposal/result digest
  -> materialization receipt and exact changed refs
  -> graph-change receipt and subsequent candidates/targets
```

Secrets, claim tokens, raw credentials, and unrestricted host paths MUST NOT be included in durable visible provenance.

## 18. Attempt-manifest additions

The existing attempt manifest safely binds target, profile, worker/grant, context, tools, and lease metadata. This proposal SHOULD extend it with safe, digest-covered fields:

```text
workDefinition:
  id, version, moduleId, moduleVersion, descriptorDigest
executionPolicy:
  selectedModelIndex, modelSelectionMode, stopPolicyDigest,
  outputContractId, freshnessPolicyDigest
workspace:
  mode, repositoryScopeDigest, snapshotDigest, workspaceReceiptId
```

The manifest MAY include selected model/provider identifiers where current profile/runtime policy already allows this, but MUST NOT serialize API keys, credentials, claim tokens, raw workspace paths, or executable tool closures. The host capability remains non-enumerable and excluded from the digest as in the existing manifest design.

## 19. Role catalog and examples

The following catalog illustrates role semantics. Names are examples, not core-recognized vocabulary.

| Role | Typical freshness | Workspace | Permitted output | Downstream graph effect |
| --- | --- | --- | --- | --- |
| Ambiguity detector | Exact/historical or current-only by policy | None | ambiguity/issue proposal | New issue can make clarification work discoverable. |
| Requirements author | Current-only | None or read-only repo context | requirement proposal/question | New requirement versions cause targeted reevaluation. |
| Consistency reviewer | Exact/historical review | None | contradiction finding | Finding/issue can trigger human clarification, not automatic answer. |
| Architecture analyst | Current-only drivers | None/read-only repo | analysis/driver proposal | May expose option-generation candidates. |
| Architecture option proposer | Current-only | None/read-only repo | options and trade-offs | Human/policy authority selects decisions where required. |
| Technology selector | Current-only with human/policy gate | Read-only repo | recommendation/risk | Never self-accepts risk or finalizes selection. |
| Planned-commit generator | Current-only | Read-only exact repository commit | planned-commit proposal | P6 readiness later decides execution eligibility. |
| Implementation candidate producer | Rebase-required | Later writable isolated worktree | candidate change plus observed receipts | Candidate attaches to exact base; independent review remains required. |
| Test generator/executor | Snapshot-bound or rebase-required | Read-only first; later isolated write/test | test proposal/observed candidate | Host observation and ingestion remain distinct from agent claims. |
| Independent code reviewer | Snapshot-bound | Read-only exact candidate/base | review findings/disposition proposal | Cannot self-approve producer output. |

## 20. Example: requirement consistency review

An SDLC definition could be shaped as follows:

```ts
export const requirementConsistencyReview: AgentWorkDefinition = Object.freeze({
  definitionApiVersion: 1,
  id: 'sdlc.requirement-consistency-review@1',
  version: '1.0.0',
  moduleId: 'sdlc',
  moduleVersion: '1.0.0',
  descriptorDigest: 'sha256:<canonical-definition-digest>',

  execution: {
    profile: {
      profileId: 'sdlc.requirement-consistency-reviewer@1',
      declarationVersion: 1,
      roleId: 'sdlc.requirement-consistency-reviewer',
      requiredCapabilityIds: ['cap.requirement.read', 'cap.requirement.finding-propose'],
    },
    allowedToolOperationIds: [
      'sdlc.requirements.read-bounded-context@1',
      'sdlc.requirements.propose-consistency-finding@1',
    ],
    modelSelection: { mode: 'profile-primary', allowedModelIndexes: [0] },
  },

  workspace: {
    mode: 'none', scope: 'target-repository', snapshotPolicy: 'exact-commit-required',
    maxRepositories: 0, networkPolicy: 'none', cleanupPolicy: 'dispose-on-session-end',
  },

  freshness: {
    requiredAt: {
      discovery: 'exact-only', queueAdmission: 'exact-only', claim: 'exact-only',
      contextCompilation: 'exact-only', materialization: 'exact-only',
    },
    supersessionBehavior: 'continue-on-exact-version',
    invalidatingInputs: [{ logicalTypes: ['requirement'], effect: 'historical-only' }],
  },

  // stopPolicy, output, loopPolicy, and callbacks omitted for brevity.
});
```

If a reviewer analyzed `requirement@v4` and `requirement@v5` later exists, its accepted finding can be recorded against `v4`. It cannot silently modify or declare a property of `v5`. A later discovery pass may choose to review `v5` under a new exact target.

## 21. New core components

| Component | Responsibility |
| --- | --- |
| `AgentWorkDefinition` contract | Trusted declarative/executable description of generic work composition. |
| `AgentWorkDefinitionRegistry` | Validate and deterministically resolve exactly one active definition. |
| `AgentWorkGraphReader` | Bounded, authorized, exact-ref graph reads for discovery/currentness. |
| `AgentWorkDiscoveryService` | Discover, validate, deduplicate, resolve/register, and reconcile candidates. |
| `WorkflowGraphChangeService` | Idempotently handle changed refs, targeted dirtying, reconciliation, and discovery. |
| `AgentWorkExecutionPlanner` | Bind claim to definition/profile/model/tools/context/workspace/stop policy. |
| `WorkflowWorkspaceService` | Host-only provision, checkout, isolation, cleanup, and reaping. |
| Proposal materialization facade | Validate attempt-scoped output and invoke trusted materializers safely. |
| Definition/workspace manifest fields | Persist safe execution provenance and digest it. |
| Portability fixture | Prove a synthetic non-SDLC module can use the abstraction without core domain branches. |

## 22. Delivery sequence

### A. Definition contract and activation validation

1. Add definition types and module contribution array.
2. Implement registry/activation validation for module/profile/tool/model/digest compatibility.
3. Add contract/unit tests and a synthetic non-SDLC module fixture.
4. Do not add worker, queue, or workspace behavior in this slice.

### B. Bounded discovery and graph changes

1. Add bounded graph reader and current-reference result.
2. Add candidate validation, deduplication, target registration, and receipts.
3. Add graph-change notification distinct from condition satisfaction.
4. Prove dirty/ready/stale/historical/cycle/budget/idempotency negative paths.

### C. Execution planner and manifest provenance

1. Resolve definition/profile/model/tool/context policy after a valid claim.
2. Extend attempt manifests with safe work-definition and policy digests.
3. Refactor worker wiring to consume one core-created execution plan rather than ad hoc callbacks.
4. Preserve claim-time readiness and session/lease fencing.

### D. Read-only workspace

1. Implement exact-commit, single-repository, read-only workspace provisioning.
2. Bind workspace receipt to manifest/session/lease.
3. Test cleanup, stale/expired lease reaping, traversal resistance, and cross-worker isolation.
4. Keep writable workspaces disabled.

### E. First SDLC adopters

Adopt a non-mutating role first, preferably ambiguity detection or consistency review. Then adopt requirements, architecture, planning, and test-strategy roles. Implementation and test-execution candidate production remain separate after writable workspace and host-observation contracts are proven.

## 23. Required validation matrix

Any implementation must include focused executable/static evidence for at least the following.

| Area | Required proof |
| --- | --- |
| Portability | A non-SDLC module registers and executes a definition without core domain branches. |
| Activation | Wrong module/profile/tool/model/digest/version ownership fails closed. |
| Discovery | Exact source refs, deterministic order, cursors/budgets, duplicate handling, unauthorized/unavailable reads. |
| Readiness | Candidate is not queue state; only auto-dispatch projects; stale/current/historical outcomes follow definition policy. |
| Dirtying | Graph change re-evaluates targeted registrations but does not cancel valid active historical leases. |
| Claim | Claim revalidates current readiness/input digest and rejects stale queued work. |
| Context | Required omission/redaction/budget/lease-loss behaviors prevent unsafe dispatch. |
| Tools | Only profile/definition-admitted attempt-bound operations run; schema and lease expiry reject. |
| Materialization | Raw agent output cannot issue arbitrary mutation plans; exact provenance/currentness/CAS/idempotency enforce. |
| Loops | Same digest does not create unbounded work; depth/fan-out/ancestor limits reject cycles. |
| Workspace | Exact immutable checkout, unique path, no cross-worker clobber, cleanup/reaping, no exposed credentials. |
| Audit | Manifest/attempt/proposal/materialization/rediscovery lineage is queryable without exposing secrets. |

## 24. Phase 09 boundary

This is a new core Workflow architecture item. It SHOULD NOT be silently folded into remaining Phase 09 rows merely because SDLC is the first expected adopter.

P9-43's existing progressive requirement discovery should retain its established module semantics and must not be reinterpreted as proving this generalized runtime. P9-44 remains an evidence-only promotion gate and cannot absorb missing lifecycle capability. A future workstream should explicitly adopt this design, sequence its core prerequisites, and then migrate SDLC roles incrementally.

## 25. Final invariant

> **Modules define domain candidate patterns, target/readiness/freshness semantics, prompt-context selection, and bounded proposal materialization. Core validates, discovers, registers, projects, queues, leases, renders, isolates, dispatches, and audits. Agents work only through a pinned profile, manifest, lease, workspace, and restricted tool surface. A graph change triggers reconsideration, not automatic cancellation; an old result can remain historically useful but can never silently claim authority over newer state.**