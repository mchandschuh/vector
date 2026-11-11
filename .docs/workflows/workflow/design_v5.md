> **Historical review artifact — superseded.** The adopted stable normative AgentWorkDefinition design is [`agent_work_definition_detailed_design.md`](./agent_work_definition_detailed_design.md). This artifact remains preserved for review history and does not define the active Phase 09 schedule.

AgentWorkDefinition — Detailed Design v5

Status: Proposed architecture and Phase 09 amendment for implementation review. This document is not authoritative until adopted through the Phase 09 amendment step described below.

Review artifact: design_v5.md

Proposed stable normative location after approval:
.docs/workflows/workflow/agent_work_definition_detailed_design.md

Supersession policy after approval: design.md, design_v2.md, design_v3.md, design_v4.md, and this versioned review artifact remain historical design records and receive a short header pointing to the stable normative document. Phase steps cite the stable normative path, not a moving design_vN.md filename.

Phase 09 status rule: this document does not retroactively change the status or completion contract of P9-43. At adoption time the implementation must inspect the current dossier and long-lived Phase 09 ledger. If P9-43 is not yet proven, complete it under its original contract first. If it has since become proven, record its exact commit/evidence and proceed. In either case, P9-01 through P9-43 are not rewritten by this amendment.

Primary goal: make model-backed work a generic descriptor-driven agent-work capability with trusted module handlers, while preserving Workflow as the owner of durable generic coordination.

1. Review basis and v5 disposition

This revision incorporates the implementation-agent review of design_v4.md and rechecks the affected contracts against the supplied Phase 09 planning package. The review's overall verdict is accepted: the architecture is directionally sound, but the first-slice integration must make existing Workflow authority unambiguous and must define the atomic persistence seam rather than assuming existing public services can be composed transactionally.

The central invariant remains:

Modules supply trusted domain semantics; Workflow owns durable, generic mechanics.

v5 narrows that further for the first slice:

AgentWorkDefinition discovers which exact Workflow targets should be registered or reevaluated. The existing WorkflowReadinessProvider remains the sole authority that decides whether those targets are auto-dispatch / queue eligible.

1.1 Disposition of every v4 implementation-review point

ID

Review finding

v5 disposition

Rationale

R4-1

P9-43 → P9-44 transition remains temporally ambiguous

Adopted; blocking schedule clarification

P9-43's historical successor identifier remains P9-44. After P9-43 is proven/committed, an explicitly authorized schedule-adoption transaction replaces the still-unexecuted old P9-44 contract with the amendment contract and records the old gate's Git provenance/mapping to P9-54. P9-43 itself is never rewritten.

R4-2

AgentWork and existing Workflow both appear to make readiness/queue decisions

Adopted; architectural correction

First-slice AgentWork handlers no longer return enqueue/not-ready. They return change-to-target discovery actions. Existing Workflow readiness/reconciliation is the only dispatch authority. This removes competing decisions.

R4-3

Atomic cursor/outcome/target/queue commit has no existing transaction seam

Adopted; explicit core seam required

P9-49 must introduce/refactor an internal generic core transactional coordinator backed by one unit of work. Sequential calls to public target/reconciliation services are insufficient and explicitly prohibited as proof of atomicity.

R4-4

resident-until-drained is incomplete across process restart

Adopted with restart-safe failure rule

In-process removal remains drain-protected. On restart, core attempts exact release rebind by (moduleId,moduleVersion,sourceIntegrity); if unavailable, the old attempt is durably failed/released before context/tool/materialization and may only be reconsidered through fresh Workflow reconciliation. No newer module code may resume it.

R4-5

Context adapter remains prose-level

Adopted; concrete mapping contract added

v5 fixes how target/provider identity, package/policy refs, selection watermark, rendered sections, definition provenance, and lease checks map into the existing WorkflowContextCompilation.

R4-6

Structured final output needs adapter-specific extraction/lifecycle rules

Adopted

v5 defines a raw adapter completion boundary and a separate provider-neutral normalizer. First slice accepts native bound JSON or exactly one strict JSON document; semantic blocked is an output kind, not a transport status. Provider-free normalization is proved before materialization.

R4-7

Markdown structure requires correction

No architectural change; formatting requirement retained

The supplied design_v4.md artifact already contains Markdown headings, fenced blocks, and tables, so the factual premise does not apply to that artifact. The risk is low and documentation-only. v5 nevertheless makes valid Markdown structure and stable local links a normative adoption check.

Schedule addition

Name scripts/check_phase9_step_protocol.js explicitly

Adopted

P9-44 must update and execute this checker as a named acceptance criterion because it currently encodes the 70-step/P9-43/P9-44 assumptions.

1.2 v4 choices retained

The following v4 corrections remain unchanged unless this document explicitly narrows them:

descriptor + trusted-handler + generic Workflow composition;

exact existing WorkflowTargetProvider reuse;

existing WorkflowContextService as the sole durable context lifecycle;

profile-primary/model-index-0 only;

no new execution-policy registry;

only from-current-head and from-sequence bootstrap modes;

selected-tool-only model-facing prompt fragments;

normalized final output before trusted materialization;

final-output-only first-slice materialization;

L0–L2 as the Milestone D capability boundary;

generic typed human-question routes;

no generic graph mutation tool;

graph-change/materialization feedback;

writable P8 implementation migration is not a Milestone D requirement;

synthetic non-SDLC portability proof;

exact conditional exemption for audit.phase8-final-gate.

1.3 Additional Phase 09 package correction retained

The Phase 8 aggregate exemption rule remains:

audit.phase8-real-agent-javascript may remain BLOCKED;

audit.phase8-real-agent-python may remain BLOCKED;

audit.phase8-final-gate may remain BLOCKED if and only if every blocker reported by that gate is exclusively one or both of those two permitted IDs.

Any additional final-gate blocker is non-exempt.

2. Executive summary

Vector needs one reusable abstraction for model-backed work without creating a second scheduler or second semantic readiness system.

A domain module contributes an immutable descriptor that states:

which graph changes are potentially relevant;

what exact domain records may become affected Workflow targets;

which exact existing WorkflowTargetProvider resolves those refs;

which existing WorkflowReadinessProvider / reconciliation path remains authoritative for dispatch eligibility;

which exact role/profile is permitted;

which bounded tool subset may be selected;

what graph-reading scope trusted handlers may use;

which trusted change handler maps journal changes to target registration/dirtying actions;

which trusted context handler and task renderer construct bounded prompt material after claim;

what final structured output schema is allowed;

which trusted validator/materializer may interpret that output;

whether and how human questions may be materialized;

what freshness and first-slice scheduling constraints apply.

The descriptor itself is canonical data. Complex domain semantics remain trusted executable module code referenced by stable handler IDs.

The architecture is therefore:

AgentWorkDefinitionDescriptor
        +
trusted module-owned handlers
        +
existing Workflow target/readiness/context/queue/lease/session machinery

not a universal declarative DSL.

The first-slice control flow is deliberately split into discovery and dispatch readiness:

domain graph mutation
        ↓
core graph-change journal
        ↓
coarse descriptor trigger match
        ↓
trusted AgentWork change handler
        ↓
register/refresh/dirty exact target action + source provenance
        ↓
exact existing WorkflowTargetProvider resolution
        ↓
existing Workflow target registration
        ↓
existing WorkflowReadinessProvider evaluation
        ↓
existing Workflow reconciliation/projection
        ↓
existing queue admission/withdrawal
        ↓
worker claim + fenced lease
        ↓
trusted bounded AgentWork context adapter
        ↓
existing WorkflowContextService bundle lifecycle
        ↓
profile + selected tools + primary model
        ↓
restricted agent session
        ↓
raw adapter completion
        ↓
provider-neutral strict structured-output normalization
        ↓
trusted validation/materialization
        ↓
domain graph mutation + causation receipt
        ↓
journal
        ↓
subsequent target discovery / Workflow reevaluation

Only existing Workflow readiness/reconciliation decides dispatch. An AgentWork change handler cannot enqueue, auto-dispatch, or override a Workflow not-ready decision.

No model or module writes queue rows directly.

No model receives a generic graph mutation operation.

No new scheduler, queue, lease system, worker protocol, or context persistence service is introduced.

3. Terminology

The words MUST, MUST NOT, SHOULD, SHOULD NOT, and MAY are normative.

Term

Meaning

Definition descriptor

Immutable canonical data describing one class of agent work.

Trusted handler

Verified module executable code named by the descriptor and invoked only through bounded core facades.

Descriptor-driven agent work

Definition descriptor + trusted handlers + generic Workflow mechanics.

Profile

Existing immutable versioned Workflow role/model/capability policy.

Target provider

Existing exact WorkflowTargetProvider used to resolve a domain ref into a valid Workflow target.

Workflow readiness provider

Existing authoritative domain readiness provider that decides whether a registered target is dispatchable / auto-dispatch. AgentWork does not replace this in the first slice.

Change handler

Trusted AgentWork handler that maps journal changes to bounded target registration/refresh/dirtying actions. It is not a dispatch readiness provider.

Change outcome

Auditable result of one change-handler evaluation: target action or irrelevant classification, with source-change/input provenance. It never directly admits queue work.

Change omission

Auditable statement that a source change could not be fully evaluated under required bounds/policy.

Tool descriptor

Existing trusted schema-bound host operation declaration, extended with bounded selected-tool instruction text.

Change journal

Core-owned ordered durable feed of committed record/relationship semantic changes.

Activation

Namespace-scoped operational enabling of one exact definition release.

Cursor

Last contiguous graph-change sequence durably processed by one activation.

Prompt context

Transient bounded semantic facts selected after claim and represented durably through existing Workflow context provenance.

Raw session completion

Adapter-owned terminal provider/session payload before AgentWork output normalization.

Final output

Normalized schema-validated attempt result; untrusted until trusted validator/materializer accepts it.

Materializer

Trusted domain code that maps one validated output into bounded generic mutations.

Question route

Trusted typed mapping from a question output into a domain-specific human-wait artifact and response path.

Module release binding

Exact module version + source integrity that pins handler provenance.

4. Goals

The design MUST support:

adding a new class of agent work without adding role-specific scheduler branches to Workflow core;

immutable/versioned definition behavior;

exact target/input provenance;

journal-driven asynchronous discovery;

reuse of existing Workflow target, readiness, queue, claim, lease, context and session machinery;

bounded trusted domain semantics;

tool-accurate prompts;

normalized structured final output;

trusted materialization only;

human-question suspension/resume without keeping a model session alive;

non-SDLC portability proof;

deterministic restart/replay of AgentWork discovery/cursor state within the guarantees actually implemented;

later compatibility with a long-running vector-server / replaceable worker topology without making that topology a Phase 09 requirement.

5. First-slice non-goals and explicit deferrals

The first AgentWorkDefinition slice does not provide:

model-chain fallback;

a new execution-policy registry;

race-safe scan-current bootstrap;

historical module executable recovery after a release is physically removed;

general semantic/vector context retrieval;

writable-worktree migration as a Milestone D requirement;

arbitrary external side effects;

generic MCP admission;

arbitrary shell authority;

active-active Workflow servers;

repo-less Workflow targets if the current WorkflowTarget contract cannot represent them without a separate core migration.

These are explicit deferrals, not accidental omissions.

6. Ownership model

Concern

Owner

Trusted module verification and registry

Core

Definition descriptor validation/digest

Core

Handler implementation

Trusted module

Handler registration/identity

Core + trusted module release

Mapping graph changes to affected target actions

Trusted AgentWork change handler

Graph change ordering and journal persistence

Core

Definition activation/cursor

Core

Existing target resolution

Existing WorkflowTargetProvider

Dispatch readiness decision

Existing WorkflowReadinessProvider

Existing target registration/reconciliation/projection

Workflow core

Atomic AgentWork batch commit

New/refactored internal generic core transaction coordinator using one unit of work; not sequential public façades

Queue, claims, leases, attempts

Workflow core

Profile/model/capability ceiling

Existing Workflow profile

Selected tool subset

Definition + core intersection

Tool schemas/executor authority

Existing AgentToolDefinition / core runner

Tool instruction fragment

Trusted tool descriptor, only when selected

Context domain selection

Trusted AgentWork context handler

Context bundle persistence/lease lifecycle

Existing WorkflowContextService

Prompt composition

Core planner + trusted task renderer

Provider/model invocation

Existing runner/adapter

Raw final-content capture

Selected runner/SDK adapter

Structured-output normalization/schema validation

Generic AgentWork normalizer

Domain validation/materialization

Trusted validator/materializer + generic core mutation facade

Human authority

Existing domain/human mechanisms

Audit/provenance

Core + focused audit owners

7. Core definition descriptor v5

The first-slice descriptor is intentionally bounded and composes with existing Workflow providers rather than replacing them.

interface AgentWorkDefinitionDescriptorV5 {
  readonly definitionApiVersion: 5;

  readonly definitionId: string;
  readonly definitionVersion: string;

  readonly moduleRelease: AgentWorkModuleReleaseBinding;
  readonly descriptorDigest: `sha256:${string}`;

  readonly profile: {
    readonly profileId: string;
    readonly declarationVersion: number;
  };

  /** First slice only: exact profile primary model. */
  readonly modelSelection: {
    readonly mode: 'profile-primary';
    readonly modelIndex: 0;
  };

  /** Existing target-provider bridge; no replacement target system. */
  readonly workflowTargetProvider: {
    readonly providerId: string;
    readonly providerVersion: string;
  };

  /** Existing Workflow readiness remains sole queue-eligibility authority. */
  readonly workflowReadinessProvider: {
    readonly providerId: string;
    readonly providerVersion: string;
  };

  readonly triggers: AgentWorkTriggerPolicy;
  readonly targets: AgentWorkTargetPolicy;
  readonly graphAccess: AgentWorkGraphAccessPolicy;
  readonly bounds: AgentWorkBounds;

  readonly toolOperationIds: readonly string[];
  readonly workspace: AgentWorkspaceRequirement;
  readonly freshness: AgentWorkFreshnessPolicy;

  /** Maps only to existing bounded queue ordering semantics. */
  readonly scheduling: {
    readonly priorityClass: 'background' | 'normal' | 'expedite';
  };

  readonly instructions: {
    readonly systemInstructions: string;
    readonly taskPromptRendererId: string;
  };

  readonly handlers: {
    /** Discovers/registers/marks dirty targets. Does not decide dispatch. */
    readonly changeHandlerId: string;
    readonly contextHandlerId: string;
    readonly proposalValidatorId?: string;
    readonly materializerId?: string;
  };

  readonly output: AgentWorkOutputContractV5;
  readonly questionRoute?: AgentWorkQuestionRouteV5;

  readonly loopControl: {
    readonly requireMaterialDiscoveryChangeForSelfReevaluation: true;
  };
}

7.1 Definition identity convention

definitionId MUST NOT encode a semantic version.

Use:

definitionId      = sdlc.requirement-author
definitionVersion = 1.0.0

not:

definitionId      = sdlc.requirement-author@1
definitionVersion = 1.0.0

definitionApiVersion versions the core descriptor contract.

7.2 Descriptor digest

The descriptor digest covers canonical static descriptor data including:

definition identity/version;

exact module release binding;

exact profile binding;

model selection mode/index;

exact target-provider identity;

exact Workflow readiness-provider identity;

trigger/target/graph-access declarations;

bounds;

tool operation IDs;

workspace/freshness/scheduling fields;

static work instructions;

handler IDs;

output contract identity/schema digest;

question-route binding;

loop-control fields.

It does not hash executable closure bytes directly. Executable semantics are pinned by exact verified module release identity and handler ID.

7.3 First-slice target-provider uniqueness

Because current Workflow target identity is provider-oriented, two active AgentWork definitions MUST NOT share one exact target-provider identity in the first slice unless existing Workflow contracts can prove their queue/attempt identities remain distinct.

The default first-slice rule is therefore:

one AgentWorkDefinition work class
→ one exact WorkflowTargetProvider identity
→ one exact WorkflowReadinessProvider identity

Two definitions may target the same underlying domain record only through distinct provider identities. This prevents work-class identity from collapsing in existing queue/target semantics.

8. Trusted handler registry

A verified module release MAY contribute:

interface AgentWorkHandlersV5 {
  readonly changeHandlers:
    Readonly<Record<string, AgentWorkChangeHandler>>;

  readonly contextHandlers:
    Readonly<Record<string, AgentWorkContextHandler>>;

  readonly taskPromptRenderers:
    Readonly<Record<string, AgentTaskPromptRenderer>>;

  readonly proposalValidators:
    Readonly<Record<string, AgentProposalValidator>>;

  readonly materializers:
    Readonly<Record<string, AgentProposalMaterializer>>;

  readonly questionRoutes?:
    Readonly<Record<string, AgentQuestionRouteHandler>>;
}

Handler IDs are module-release-local trusted identities but MUST be globally canonical strings for auditing, for example:

sdlc.requirement-author.change.v1
sdlc.requirement-author.context.v1
sdlc.requirement-author.prompt.v1
sdlc.requirement-author.validate.v1
sdlc.requirement-author.materialize.v1

Admission fails closed on:

missing handler;

duplicate handler ID;

foreign module handler reference;

descriptor/module release mismatch;

incompatible output/materializer binding;

unsupported handler API version.

No handler receives raw queue, lease, transaction, storage-provider, credential, or VdbCommandContext authority.

The change handler receives only the bounded journal batch plus declared graph reader and returns target-discovery actions/omissions. It cannot call Workflow target registration or queue services directly.

9. Module release availability and restart behavior

9.1 Exact release binding

interface AgentWorkModuleReleaseBinding {
  readonly moduleId: string;
  readonly moduleVersion: string;
  readonly sourceIntegrity: `sha256:${string}`;
  readonly releaseAvailability: 'resident-until-drained';
}

The first implementation supports only resident-until-drained during a running process.

A future design may add:

resolvable-from-verified-artifact-store

only after Vector has a verified immutable module artifact repository capable of reconstructing historical executable handlers after restart/removal.

9.2 In-process lifecycle rule

A module release that owns definitions/handlers with active attempts MUST remain executable until those attempts reach a durable terminal disposition.

A definition/module release cannot be removed or hot-replaced while active attempts depend on it unless an authorized operator explicitly selects a disable mode that durably fails/releases those attempts.

Persisted identity proves provenance; it does not by itself promise historical code recovery.

9.3 Restart rebind rule

resident-until-drained does not mean process memory survives restart.

On startup, core MUST reconcile every nonterminal AgentWork attempt against its pinned:

moduleId
moduleVersion
sourceIntegrity
definitionId/version/digest
handler identities

Core first attempts to verify/reload the exact currently installed module release. If the exact release and integrity are available, normal existing attempt/lease recovery rules MAY continue.

If the exact release is unavailable:

the old attempt MUST NOT compile new context;

the old attempt MUST NOT execute tools;

the old attempt MUST NOT accept/materialize a result;

any surviving lease/materialization authority is revoked/retired according to existing Workflow fencing semantics;

the attempt receives a durable bounded terminal/retry disposition such as AGENT_WORK_MODULE_RELEASE_UNAVAILABLE_AFTER_RESTART;

any future work is produced only by a fresh target reevaluation under an active current definition/release.

A newer module release MUST NOT impersonate or resume an older pinned attempt merely because handler IDs or definition IDs match.

This is the first-slice restart contract. Historical executable recovery is explicitly unproven.

10. Module contribution and admission

Conceptually:

interface VdbDomainModule {
  // Existing contributions...

  readonly workflowProfileDefinitions?: readonly WorkflowProfileDefinition[];
  readonly agentToolDefinitions?: readonly AgentToolDefinition[];

  readonly agentWorkDefinitions?:
    readonly AgentWorkDefinitionDescriptorV5[];

  readonly agentWorkHandlers?: AgentWorkHandlersV5;
}

Admission is atomic with respect to the published registry generation.

Before publication, core verifies at least:

canonical identity/version format;

source-integrity binding;

descriptor digest;

exact profile existence/lifecycle;

supported model selection (profile-primary, index 0 only);

exact target-provider existence/version;

exact Workflow readiness-provider existence/version and target-provider compatibility;

requested tool subset is allowed by the bound profile;

handler existence/ownership;

output schema/contract validity;

validator/materializer/question-route compatibility;

graph-access policy validity;

static bounds;

prompt size and secret-free static policy;

scheduling class validity;

workspace posture compatibility.

Unsupported future features fail closed rather than silently degrading.

11. Trigger and change-to-target discovery provenance

11.1 Coarse trigger policy

interface AgentWorkTriggerPolicy {
  readonly recordEvents: readonly (
    | 'record-created'
    | 'record-version-created'
  )[];

  readonly logicalTypes: readonly string[];

  readonly relationshipEvents: readonly (
    | 'relationship-created'
    | 'relationship-retired'
  )[];

  readonly predicates: readonly string[];
}

This is a cheap core filter, not semantic dispatch readiness.

11.2 Target policy

interface AgentWorkTargetPolicy {
  readonly logicalTypes: readonly string[];
  readonly requireExactVersion: true;
  readonly maxTargetsPerSourceChange: number;
}

11.3 Change outcome

The first slice intentionally does not use an AgentWork enqueue decision.

type AgentWorkTargetAction =
  | 'register-or-refresh-target'
  | 'mark-existing-target-dirty'
  | 'irrelevant';

interface AgentWorkChangeOutcome {
  readonly target?: QualifiedRecordVersionRef;

  /** Journal sequences that caused this outcome. */
  readonly sourceChanges: readonly bigint[];

  /** Exact semantic inputs used to discover/relate the target. */
  readonly inputRefs: readonly QualifiedRecordVersionRef[];

  readonly action: AgentWorkTargetAction;

  /** Canonical identity of the discovery result, not a dispatch-readiness digest. */
  readonly changeDigest: `sha256:${string}`;

  readonly reasonCode?: string;
}

Rules:

register-or-refresh-target requires target;

mark-existing-target-dirty requires an already registered exact target or a target ref that resolves to that registration;

irrelevant MUST NOT register or dirty work;

none of these actions admits a queue entry;

existing Workflow readiness evaluation occurs only after target registration/dirtying.

Every non-bootstrap outcome MUST cite at least one source sequence from the evaluated journal batch.

11.4 Bounded omission

interface AgentWorkChangeOmission {
  readonly sourceSequence: bigint;
  readonly reasonCode:
    | 'TARGET_LIMIT_EXCEEDED'
    | 'READ_BUDGET_EXCEEDED'
    | 'RELATIONSHIP_LIMIT_EXCEEDED'
    | 'UNRESOLVABLE_SOURCE'
    | 'POLICY_EXCLUDED';
}

A handler cannot silently drop potentially relevant work because a budget is exceeded.

Whether an omission permits cursor advancement is explicit:

POLICY_EXCLUDED MAY be terminal for that source;

budget/unresolvable omissions MUST normally block advancement of the affected interval or place the activation in durable paused/failed state.

11.5 Fan-out validation

Core enforces:

max outcomes per batch;

max distinct targets per source change;

canonical deduplication of (target, action, changeDigest) within a batch;

target logical-type allow-list;

namespace consistency;

provenance source sequences belong to the current batch;

target/input refs are reachable under declared graph-access rules or are the changed ref/endpoints themselves;

a change handler cannot manufacture a target unrelated to its declared trigger/graph scope.

12. Graph-access policy

interface AgentWorkGraphAccessPolicy {
  readonly exactLogicalTypes: readonly string[];
  readonly incomingPredicates: readonly string[];
  readonly outgoingPredicates: readonly string[];
  readonly currentQueryLogicalTypes: readonly string[];
  readonly maxTraversalDepth: 0 | 1;
}

First slice permits:

exact reads;

one-hop incoming/outgoing relationship reads;

narrowly typed current-record queries;

no arbitrary SQL;

no arbitrary graph search;

no semantic/vector retrieval.

The bounded reader enforces both static descriptor scope and per-attempt/per-batch budgets.

13. Bounds

interface AgentWorkBounds {
  readonly maxBatchSize: number;
  readonly maxOutcomesPerBatch: number;
  readonly maxTargetsPerSourceChange: number;

  readonly maxRecordReads: number;
  readonly maxRelationshipReads: number;

  readonly maxContextRefs: number;
  readonly maxContextBytes: number;
  readonly maxRenderedPromptBytes: number;

  readonly maxToolCount: number;
}

Core enforcement is mandatory even though handlers are trusted.

14. Durable graph-change journal

The journal is generic core infrastructure.

Each committed semantic record/relationship change receives a monotonic sequence within its namespace.

interface AgentGraphChange {
  readonly sequence: bigint;
  readonly namespace: string;
  readonly transactionId: string;
  readonly committedAt: string;

  readonly kind:
    | 'record-created'
    | 'record-version-created'
    | 'relationship-created'
    | 'relationship-retired';

  readonly recordRef?: QualifiedRecordVersionRef;

  readonly relationship?: {
    readonly relationshipId: string;
    readonly predicate: string;
    readonly from: QualifiedRecordVersionRef;
    readonly to: QualifiedRecordVersionRef;
  };

  /** Present for trusted materializations/derived work where available. */
  readonly causation?: {
    readonly kind: 'agent-materialization' | 'human-action' | 'core-operation';
    readonly attemptId?: string;
    readonly definitionId?: string;
    readonly materializationReceiptId?: string;
    readonly parentSequences?: readonly bigint[];
  };
}

Payloads are not copied into the broad journal.

14.1 Atomic emission

Record/version/relationship mutation and journal emission MUST commit atomically.

The journal implementation must cover generic mutation paths actually used by module services, including MutationPlan-backed record/relationship changes.

No module-private DDL is permitted.

14.2 Reader

Core provides bounded contiguous reads:

readContiguous({ namespace, afterSequence, limit })

with:

authoritative sequence ordering;

explicit throughSequence;

no timestamp ordering;

operator-visible head/lag inspection.

Journal persistence/emission + bounded reader are one Phase 09 delivery concern. Definition activation/cursor is separate.

14.3 Retention

Initial implementation MAY retain journal history indefinitely.

Compaction is future work and cannot silently invalidate an activation cursor.

15. Activation, cursor, bootstrap, and disable

15.1 Activation

interface AgentWorkDefinitionActivation {
  readonly definitionId: string;
  readonly definitionVersion: string;
  readonly descriptorDigest: `sha256:${string}`;
  readonly moduleRelease: AgentWorkModuleReleaseBinding;

  readonly namespace: string;
  readonly activationGeneration: number;

  readonly bootstrapPolicy:
    | { readonly mode: 'from-current-head' }
    | { readonly mode: 'from-sequence'; readonly sequence: bigint };

  readonly state:
    | 'active'
    | 'paused'
    | 'failed'
    | 'disabled';
}

scan-current is not a valid v5 first-slice activation value.

15.2 Why scan-current is deferred

A race-free implementation requires a graph snapshot aligned to journal head H:

capture H
→ read graph snapshot no newer than H
→ build bootstrap outcomes against H
→ commit cursor H
→ process journal > H

Until core can prove that consistency boundary, allowing scan-current would risk missed or duplicated semantic work.

15.3 Cursor

interface AgentWorkCursor {
  readonly definitionId: string;
  readonly definitionVersion: string;
  readonly descriptorDigest: `sha256:${string}`;
  readonly namespace: string;
  readonly activationGeneration: number;
  readonly committedHighWaterMark: bigint;
  readonly state: 'active' | 'paused' | 'failed';
  readonly updatedAt: string;
}

CAS or equivalent scoped locking prevents overlapping committed intervals for one activation.

15.4 Disable modes

type AgentWorkDisableMode =
  | 'stop-new-work-drain-active'
  | 'cancel-unclaimed-fail-active'
  | 'pause-preserve-queue';

Semantics:

stop-new-work-drain-active

stop readiness processing for the activation;

durably cancel/remove unclaimed queue entries for this activation with reason DEFINITION_DRAINING;

allow currently leased attempts to finish while the exact module release remains resident;

after active attempts drain, activation may become disabled/releasable.

cancel-unclaimed-fail-active

durably cancel unclaimed entries;

terminally fail active attempts under operator authority;

revoke future materialization authority for those attempts;

permit release removal after terminal dispositions persist.

pause-preserve-queue

stop cursor/readiness advancement;

preserve queue/projection state;

prevent new claims for the paused activation;

resume only with the same exact release/activation generation or an explicit successor activation policy.

A removed definition must never leave anonymous unclaimable work that repeatedly fails handler/profile lookup.

16. AgentWork discovery/reconciliation batch transaction

The implementation review correctly identified that the required atomicity cannot be proven by sequentially invoking existing public Workflow services.

The first slice therefore introduces or refactors an internal generic core transaction seam. The exact class name is implementation-owned, but its semantics are normative.

Conceptually:

interface AgentWorkBatchCommitCoordinator {
  commitBatch(
    plan: AgentWorkBatchCommitPlan,
  ): Promise<AgentWorkBatchCommitReceipt>;
}

The coordinator executes under one core unit-of-work / PostgreSQL transaction and MAY use transaction-scoped internal variants of existing target/projection repositories. It MUST NOT expose a transaction object to modules.

16.1 Two-phase processing model

Phase A — plan without durable side effects

Core:

reads one bounded contiguous journal interval;

applies coarse trigger filtering;

invokes the trusted change handler through bounded graph access;

validates outcomes/omissions/fan-out;

resolves exact targets through the bound WorkflowTargetProvider without registering them yet where current contracts permit;

resolves/evaluates the bound existing WorkflowReadinessProvider or prepares the exact reconciliation inputs required for evaluation;

creates an immutable AgentWorkBatchCommitPlan containing exact expected cursor state, target operations, discovery receipts, and existing Workflow reconciliation inputs/decisions.

No queue/cursor/registration mutation occurs in Phase A.

Phase B — one atomic commit

Inside one unit of work, core:

CAS-validates the activation generation and prior cursor high-water mark;

revalidates any currentness/digest preconditions required by the resolved targets/readiness decisions;

applies target registration/refresh or dirtying;

persists AgentWork change outcomes/omissions and batch receipt;

applies existing Workflow readiness projection and queue admission/withdrawal using transaction-scoped core operations;

advances the activation cursor to the exact interval end;

commits once.

If any operation fails, all writes roll back and the cursor remains before the interval.

16.2 Required internal seam

If existing WorkflowTargetService / WorkflowReconciliationService cannot participate in one unit of work, P9-49 MUST refactor/expose internal transaction-scoped repository/coordinator operations. It MUST NOT claim atomicity by calling those public façades sequentially.

Modules still never receive transaction authority.

16.3 Failure-injection acceptance

P9-49 must inject failure at every relevant write boundary and prove:

no cursor advancement survives;

no partial target registration survives when created only by the failed batch;

no partial readiness projection survives;

no partial queue admission/withdrawal survives;

batch outcome/receipt writes roll back together;

retry of the same interval is idempotent;

a successful retry produces exactly one authoritative target/projection/queue state.

17. Exact bridge to existing Workflow targets and sole readiness authority

AgentWorkDefinition does not replace either WorkflowTargetProvider or WorkflowReadinessProvider in the first slice.

Every definition binds exact identities for both.

The AgentWork change handler identifies affected work targets; it does not decide whether they should run.

Core performs:

journal change
→ AgentWork change outcome
→ exact existing WorkflowTargetProvider resolution
→ register/refresh or mark dirty
→ exact existing WorkflowReadinessProvider evaluation
→ existing Workflow reconciliation/projection
→ existing queue admission/withdrawal

If the AgentWork change handler identifies a target but existing Workflow readiness returns not-ready/blocked/stale/manual-required according to that provider's contract, Workflow wins and no queue admission occurs.

There is no legal state in which an AgentWork handler's classification can override the existing readiness decision.

17.1 Provider compatibility rules

Admission verifies, as far as statically possible, that:

target logical types are compatible with the selected target provider;

the readiness provider is the expected authority for targets produced by that target provider;

selected profile/capabilities do not contradict provider execution requirements;

workspace mode is compatible with provider repository scope;

both provider identities belong to trusted loaded contributions;

first-slice provider uniqueness prevents two definitions from collapsing into one existing target/queue identity.

Runtime fails closed if exact target resolution changes identity or cannot provide required Workflow metadata.

17.2 Existing readiness digest remains authoritative

AgentWork persists a changeDigest for graph-change-to-target discovery provenance.

The existing Workflow readiness provider continues to produce its own exact readiness/input digest used by Workflow projections/queue semantics.

These digests MUST NOT be conflated:

changeDigest
  = why this graph interval caused this target to be registered/reevaluated

Workflow readiness/input digest
  = why Workflow currently considers the registered target dispatchable or not

17.3 Repo-less portability limitation

Current Workflow targets are repository-scoped according to the implementation review.

Therefore v5 distinguishes:

Domain-neutral core proof is required in Phase 09. A synthetic non-SDLC module must use the same generic AgentWorkDefinition machinery with no SDLC-specific branch.

Repo-less Workflow target support is not falsely claimed unless the existing target contract is separately generalized.

If current Workflow requires repository scope, the Phase 09 synthetic fixture MAY use a generated inert repository target provider solely to exercise existing target mechanics. The fixture still must contain no SDLC domain types/handlers.

A future core design may generalize execution scope to repository | none; that is not required for this first migration.

18. Existing Workflow context service remains authoritative

AgentWork does not create a second durable context lifecycle.

18.1 Trusted semantic context handler

Conceptually:

type AgentWorkSemanticContextResult =
  | {
      readonly status: 'ready';
      readonly target: QualifiedRecordVersionRef;
      readonly inputRefs: readonly QualifiedRecordVersionRef[];
      readonly inputDigest: `sha256:${string}`;
      readonly selectionSequence: bigint;
      readonly facts: Readonly<Record<string, unknown>>;
    }
  | {
      readonly status: 'blocked' | 'stale' | 'unverifiable';
      readonly reasonCode: string;
      readonly inputRefs: readonly QualifiedRecordVersionRef[];
    };

The context handler receives the exact attempted definition/target plus the bounded graph reader. It does not persist a context bundle itself.

18.2 Concrete AgentWork → Workflow context adapter

The first slice requires an explicit adapter contract rather than prose-only mapping:

interface AgentWorkContextAdapter {
  compileContext(request: {
    readonly definition: AgentWorkDefinitionDescriptorV5;
    readonly workflowTarget: WorkflowTarget;
    readonly attemptId: string;
    readonly leaseCapability: OpaqueWorkflowLeaseCapability;
  }): Promise<WorkflowContextCompilation>;
}

The adapter executes inside the existing WorkflowContextService lifecycle and MUST preserve that service's existing lease-before and lease-after checks.

Mapping rules

Existing WorkflowContextCompilation concern

v5 first-slice source

target

Exact registered WorkflowTarget resolved by the definition's bound target provider.

packageRef

Existing exact package/context prerequisite supplied by the registered target/provider path. AgentWork handlers may not invent it. Synthetic fixtures create a generated valid inert package when the existing contract requires one.

policyRef

Existing exact policy/profile/execution-policy prerequisite already required by the Workflow target/context path. AgentWork handlers may not invent it.

inputRefs

Exact refs returned by the AgentWork context handler plus mandatory existing target/package/policy refs required by the context contract.

inputDigest

Canonical digest over the exact mapped input refs and relevant definition/context-handler identity.

selectionWatermark

Canonical string agent-work-journal:<namespace>:<selectionSequence> for AgentWork-compiled context.

compiler identity

Stable identity containing definition ID/version/digest + context-handler ID/API version.

ordered sections

Produced by the trusted definition task/context renderer from semantic facts, then represented as existing WorkflowContextSection[].

omissions/redactions

Existing WorkflowContextService structures remain authoritative.

rendered prompt/context digest

Existing Workflow receipt mechanism remains authoritative.

If the existing package/policy fields cannot be sourced from the target/provider context, the target is unverifiable for the first slice; v5 does not introduce fake placeholder authority into production paths.

18.3 Context-provider resolution identity

Current Workflow context lookup is target-provider-oriented. To avoid ambiguous definition selection, first-slice admission requires the target-provider uniqueness rule from §7.3.

The AgentWork adapter is resolved for the exact bound target-provider identity and then verifies that the target registration/attempt provenance identifies the same exact AgentWork definition/version/digest.

A mismatch fails closed.

If future work permits multiple AgentWork definitions to share one target provider, WorkflowContextService must first gain an explicit definition/context-binding key. That generalization is deferred rather than inferred.

18.4 Definition provenance

Definition identity is retained in:

target-registration AgentWork provenance/receipt;

attempt manifest;

compiler identity;

context input digest/receipt metadata where existing extension fields permit it.

The underlying WorkflowTarget need not be redefined solely to carry the definition ID.

18.5 Transient facts

facts are transient model-input material.

Core persists exact refs/digests/watermarks and existing safe rendered context receipts. Full private facts are not persisted unless the governing data policy explicitly allows it.

19. Profiles and model selection

Profiles remain existing reusable role policies.

A profile owns:

role identity;

capability IDs;

allowed tool operation IDs;

model chain;

role-wide tool-agnostic instructions;

runner constraints;

filesystem/network posture;

output-family compatibility.

19.1 First-slice model rule

AgentWorkDefinition supports only:

mode       = profile-primary
modelIndex = 0

If a descriptor requests ordered fallback, admission/activation returns a stable unsupported-policy error.

19.2 Why fallback is deferred

Fallback requires separate decisions for:

eligible provider/model failures;

retry vs new attempt/session identity;

partial output/tool-call retention;

per-model provenance;

idempotency;

token/cost accounting;

whether model change modifies semantic attempt identity.

None is required to prove generalized work discovery/execution.

20. No new execution-policy registry in the first slice

v3 proposed a named executionPolicy registry.

v5 retains the v4 decision to remove it from the first-slice descriptor.

Existing contracts remain authoritative for:

profile runnerConstraints;

profile capability ceiling;

worker capability/grant matching;

queue priority/order;

attempt/lease retry behavior;

runner/session limits.

The definition may request only:

priorityClass
freshness mode
workspace posture

mapped into existing bounded Workflow semantics.

A generalized execution-policy registry can be introduced later if multiple definitions demonstrate a stable vocabulary not already represented by those contracts.

21. Tool descriptor compatibility evolution

The review correctly identified this as a real contract migration.

AgentToolDefinition gains:

readonly systemPromptFragment: string;

The field MUST be:

literal static module data;

bounded in bytes;

secret-free;

non-templated;

free of runtime graph/workspace/user/credential interpolation;

included in the descriptor digest.

Definitions/profile prompts MUST NOT hard-code optional tool operation IDs.

This is initially enforced as an audited design rule and fixture requirement, not by brittle arbitrary prompt-text scanning.

21.1 Manifest evolution

A selected tool manifest entry should include enough exact model-facing information to reproduce what the attempt received:

interface WorkflowToolManifestEntryVNext {
  readonly operationId: string;
  readonly descriptorDigest: `sha256:${string}`;
  readonly description: string;
  readonly systemPromptFragment: string;
  readonly mutability: 'read-only' | 'mutating';
  readonly requestSchemaDigest: `sha256:${string}`;
  readonly resultSchemaDigest: `sha256:${string}`;
}

Because description/fragments are required to be static, bounded, secret-free descriptor material, retaining them in the attempt manifest is acceptable and improves historical auditability.

Host executor closures/tokens are never serialized.

21.2 Selected-only invariant

An unselected descriptor contributes neither:

SDK-callable tool surface;

model-facing description;

system-prompt fragment;

manifest tool entry.

This invariant gets its own focused audit before the general AgentWork prompt planner relies on it.

22. Deterministic prompt composition

Logical order:

SYSTEM
  1. exact profile role-wide instructions
  2. core non-bypassable lease/authority/safety instructions
  3. definition static work-specific instructions
  4. selected tool fragments in canonical operation-ID order

TASK
  5. trusted task renderer over bounded semantic context
  6. core-rendered final-output contract/schema instructions

The task renderer does not receive database/storage/queue authority.

Prompt/model/tool digests are pinned into attempt provenance through existing/evolved manifest fields.

23. Structured final-output transport

Structured output is an independent runtime seam and is proven before materialization.

The first slice separates SDK/provider capture from generic normalization.

23.1 Raw adapter completion

Every admitted agent SDK adapter must normalize its own SDK-specific terminal result into:

interface AgentSessionRawCompletion {
  readonly status:
    | 'completed'
    | 'provider-failed'
    | 'cancelled';

  readonly sessionId: string;
  readonly finishReason?: string;

  readonly finalContent?:
    | {
        readonly kind: 'native-json';
        readonly value: Readonly<Record<string, unknown>>;
        readonly schemaBindingDigest: `sha256:${string}`;
      }
    | {
        readonly kind: 'text';
        readonly text: string;
      };

  readonly toolReceipts: readonly SafeAgentToolReceipt[];
}

This contract is provider/SDK-adapter-owned. For example, the Cline adapter must explicitly capture the terminal model content made available by the Cline SDK rather than inferring success from finishReason alone.

No graph mutation is performed by this capture step.

23.2 Generic normalized result

Core then produces:

interface AgentSessionFinalOutput {
  readonly transportStatus:
    | 'completed'
    | 'invalid-output'
    | 'provider-failed'
    | 'cancelled';

  readonly rawOutputDigest?: `sha256:${string}`;

  readonly structuredOutput?: Readonly<Record<string, unknown>>;

  readonly parser?: {
    readonly format: 'json-schema';
    readonly transport: 'native-schema' | 'strict-json-text';
    readonly schemaDigest: `sha256:${string}`;
  };

  readonly selectedModel: {
    readonly provider: string;
    readonly model: string;
    readonly profileModelIndex: 0;
  };
}

A semantic AgentWork result such as blocked is contained inside the schema-validated structuredOutput as an allowed outcome kind. It is not a provider transport status.

23.3 First-slice extraction rules

Native schema

native-schema is allowed only when the selected adapter/provider can prove that the exact descriptor schema (or its canonical supported equivalent) was bound to the provider request. Core still validates the returned object locally against the canonical AgentWork schema.

rawOutputDigest is computed over canonical JSON bytes of the returned native object unless the SDK also exposes an exact raw payload that the adapter contract designates as authoritative.

Strict JSON text

If native schema binding is unavailable, strict-json-text permits only:

final assistant content encoded as UTF-8;

optional leading/trailing whitespace;

exactly one JSON document of the expected top-level object type;

no Markdown fences;

no explanatory prose before/after;

no substring searching or repair;

local canonical schema validation.

Malformed/nonconforming content becomes invalid-output.

The raw digest is SHA-256 over the exact UTF-8 final-content bytes supplied by the adapter before parsing.

23.4 Tool-call interaction in the first slice

Milestone D AgentWork definitions using final-output-only materialization MUST NOT depend on an authoritative mutating tool side effect before final output.

For the migrated requirement-author path, each existing P9-39 tool is classified during P9-53 as one of:

selected read-only/context operation;

retained legacy proposal-submission operation but not selected by the new AgentWork final-output path;

forbidden/incompatible.

If an admitted mutating tool would create semantic state before final output, that definition is outside the v5 first-slice materialization contract.

This guarantees that invalid/missing final JSON cannot leave a partially materialized primary AgentWork result.

23.5 Persistence/privacy

Persist at least:

transport status;

raw output digest when final content existed;

parser/transport identity;

schema digest;

normalized structured output in the durable result boundary required for restart-safe materialization, subject to schema/redaction policy;

selected model/provider identity;

safe tool receipts/digests.

Raw provider text need not be persisted and is policy-controlled.

23.6 P9-51 proof order

P9-51 first proves:

provider-free fake raw completion
→ digest
→ strict/native normalization
→ schema validation
→ completed / invalid-output / provider-failed / cancelled
→ durable normalized result
→ zero graph mutation

Only after that passes does the real Cline/OpenRouter adapter prove exact final-content capture behavior.

P9-52 owns trusted materialization.

24. Output contract, validation, and materialization

interface AgentWorkOutputContractV5 {
  readonly outputContractId: string;
  readonly resultSchema: Readonly<Record<string, unknown>>;
  readonly allowedOutcomeKinds: readonly (
    | 'proposal'
    | 'finding'
    | 'recommendation'
    | 'question'
    | 'blocked'
    | 'no-op'
  )[];

  readonly materializationMode: 'final-output-only';
}

Agent output never becomes a generic mutation plan.

24.1 Validator

A trusted validator MAY reject a schema-valid proposal for domain reasons such as:

unsupported cited ref;

stale context;

authority violation;

forbidden inferred fact;

duplicate semantic proposal;

output/target mismatch.

24.2 Materializer

The descriptor binds the exact materializer ID.

The materializer:

verifies definition/profile/attempt provenance;

verifies exact target/currentness;

verifies output contract/schema;

verifies input/citation refs;

verifies source idempotency;

maps only declared domain effects into the existing generic mutation facade;

returns a materialization receipt and changed exact refs;

attaches causation metadata to resulting graph changes when supported.

The materializer receives a bounded generic mutation facade, not raw SQL or an unrestricted transaction object.

25. Generic question routes

question is allowed only if the descriptor binds a trusted route:

interface AgentWorkQuestionRouteV5 {
  readonly routeId: string;
  readonly materializerId: string;
  readonly outputSchema: Readonly<Record<string, unknown>>;
  readonly resumePolicy: 'journal-reevaluate';
  readonly requiresHumanAuthority: true;
}

Admission verifies:

route/materializer belongs to the exact trusted release;

route output is limited to the declared human-wait/question artifact;

route cannot create a human answer/approval;

route cannot directly enqueue arbitrary work;

the domain has a defined authorized answer path that produces graph change/reconciliation.

The SDLC module may bind this generic route to its existing clarification-request mechanisms.

Other modules can bind different human-question artifacts without core depending on sdlc.clarification-request.

Human answer lifecycle:

question final output
→ trusted route materialization
→ attempt/session ends
→ human wait persists
→ authorized human answer later
→ exact successor/domain change
→ journal
→ AgentWork target discovery/dirtying
→ authoritative Workflow readiness reevaluation
→ fresh attempt if dispatchable

No lease/model session remains open for the human wait.

26. Freshness

interface AgentWorkFreshnessPolicy {
  readonly mode:
    | 'historical-exact-version'
    | 'current-target-required'
    | 'snapshot-bound'
    | 'rebase-required';

  readonly recheckAt: readonly (
    | 'queue-admission'
    | 'claim'
    | 'context'
    | 'materialization'
  )[];
}

Core reuses existing target/readiness/context machinery where applicable.

A historical exact-version summary may validly complete after a successor exists if the descriptor permits it.

A current planning/implementation proposal may fail stale at claim/context/materialization.

27. Feedback-loop controls and causation

Queue idempotency alone is insufficient if materialization continually creates new versions.

The first slice therefore requires:

materialized graph changes preserve causation when they originate from an AgentWork attempt;

changeDigest canonically covers at least definition digest, target action, exact declared input refs and relevant source sequences/policy;

the same definition/target MUST NOT repeatedly register/dirty from an unchanged AgentWork discovery identity; existing Workflow queue idempotency independently governs queue admission;

self-triggered materialization may cause renewed target dirtying/reconciliation only when at least one declared material input ref/version or relevant source sequence materially differs; any eventual queue admission still requires existing Workflow readiness;

no-op materialization must not create a synthetic new version solely to trigger itself again;

audit output must expose causation chain sufficiently to diagnose a loop.

A richer generic root/depth loop-policy interface is deferred because the conservative identity rule is sufficient for the first slice and avoids premature policy vocabulary.

28. Queue identity

AgentWorkDefinition does not introduce a second queue key space independent of Workflow.

The AgentWork bridge/idempotency receipt that feeds existing Workflow must incorporate at least:

definition ID
+ definition version/digest
+ activation generation
+ exact resolved Workflow target identity/version digest
+ AgentWork change digest
+ existing Workflow readiness/projection identity

Technical retry of the same semantic work uses existing attempt/retry semantics rather than manufacturing a new AgentWork discovery identity or Workflow readiness identity.

29. Capability levels

To avoid making the first genericity gate depend on the hardest P8 execution behavior, v5 defines staged capability levels.

Level

Capability

Phase 09 stance

L0

no tools, no workspace

required for genericity fixture

L1

bounded read-only graph/host tools

required for Milestone D where useful

L2

typed local proposal/question operations with no external side effect

required for Milestone D where needed

L3

read-only repository workspace

later Phase 09 compatibility/adoption work, not D blocker

L4

isolated writable worktree + host observation

existing P8 behavior remains authoritative; AgentWorkDefinition migration is follow-on, not D blocker

L5

external side effects

outside Phase 09

29.1 Important distinction

Deferring L4 migration does not mean Vector abandons existing P8 implementation automation.

It means:

P8 implementation remains the proven execution path;

AgentWorkDefinition first proves generic discovery/planning/question materialization;

later composition may cause existing P7/P6/P8 execution work to become ready without requiring P8's whole implementation runtime to be rewritten as an AgentWorkDefinition during Milestone D.

30. Synthetic genericity fixture

A synthetic non-SDLC module is mandatory.

Example logical definition:

knowledge.topic-brief

Requirements:

no SDLC logical types;

no SDLC handler code;

its own profile;

L0 tool/workspace posture;

independent trigger/change/context/prompt/materializer;

closed final-output schema;

same generic AgentWorkDefinition registry/journal/readiness/target/context/session/materialization path.

If current Workflow target contracts require repository scope, the fixture may use a generated inert repository target provider for Phase 09, but the audit must explicitly state that repo-less target portability remains unproven.

The fixture proves domain neutrality, not every future execution-scope shape.

31. Requirement-author migration

The first production SDLC adopter is the completed/proven requirement-author baseline from P9-37 through P9-43.

The migration MUST preserve the semantic and authority behavior of those steps.

The migrated definition conceptually binds:

definition: sdlc.requirement-author
profile: exact P9-38 requirement-author profile
workflowTargetProvider: exact P9-37 provider/version
workflowReadinessProvider: exact existing provider/version governing that target
selected tools: subset of P9-39 descriptors
context: adapter over existing P9-40/P8 context lifecycle
model: profile primary only
output: final-output-only closed requirement proposal/question
materializer: trusted requirement proposal/question materializer
question route: existing SDLC clarification mechanism through generic route binding

Critical provider-free path:

graph change
→ AgentWorkDefinition trigger/change discovery
→ existing P9-37 target provider
→ existing Workflow readiness provider/reconciliation
→ existing Workflow queue
→ existing capability claim/lease
→ existing context bundle lifecycle
→ restricted fake session
→ normalized structured final output
→ trusted requirement proposal/question materialization
→ graph change
→ human answer where needed
→ graph change
→ automatic target dirtying + authoritative Workflow readiness reevaluation

No operator/manual target registration or queue insertion is allowed between those stages.

P9-53 must also classify every P9-39 operation as selected read-only, legacy submission operation not selected by the v5 final-output path, or forbidden/incompatible. No legacy mutating submission tool may be silently selected merely to preserve the old fixture shape.

P9-41/P9-42 authority-negative behavior remains regression evidence.

P9-43 progressive discovery behavior becomes the semantic compatibility acceptance case once P9-43 itself is proven under its original contract.

32. Relationship to completed/proven P9-37–P9-43 work

P9-37 — target provider

Retained and reused directly through exact workflowTargetProvider binding.

It is not replaced by a new AgentWork target resolver in the first migration.

P9-38 — profile

Retained unchanged as role/model/capability ceiling.

P9-39 — tools

Retained as existing trusted descriptors. The generic substrate evolves descriptor prompt-fragment/manifest compatibility, but does not grant broader authority.

The migrated requirement-author definition selects only the subset it actually needs.

P9-40 — trust-path session composition

Retained. AgentWorkDefinition resolves inputs to this existing trust path rather than creating another runner/session stack.

P9-41 — fake provider requirement proposal

Retained as compatibility evidence. The new generic path must reproduce the bounded proposal behavior using normalized final structured output.

P9-42 — authority negatives

Retained as mandatory regression evidence.

P9-43 — progressive discovery loop

Status is not assumed by this design.

Once it is proven, its semantic flow is the migration acceptance case:

proposal
→ graph disposition
→ question when required
→ human answer
→ exact successor/re-evaluation
→ current finalized requirement

The generic migration must not weaken that behavior.

33. Phase 09 ownership decision

AgentWorkDefinition is a generic Workflow-core composition feature.

Phase 09 is its first production adopter and may deliver the bounded generic core migrations needed for that adoption because:

the future Phase 09 model-backed roles would otherwise continue creating bespoke orchestration;

the work is independently proven with a non-SDLC fixture;

no module-private persistence is introduced;

the scope is deliberately constrained to the first-slice features in this document.

If implementation discovers that the required core substrate materially exceeds the bounded rows below, the owning criterion reopens and the work may be split into a separate Workflow program rather than silently expanding Phase 09.

34. Phase 09 amendment precondition and historical-successor transition

The amendment becomes actionable only after P9-43 is proven under its existing step contract and its final current-task dossier is committed.

If P9-43 is still incomplete when this design is considered:

complete P9-43 under old contract
→ preserve its exact evidence/status
→ commit final P9-43 dossier
→ do not execute the old P9-44 gate
→ perform the explicitly authorized future-plan adoption transaction
→ open the new P9-44 amendment step

34.1 P9-43 is historical evidence and is not rewritten

P9-43 retains the successor identifier P9-44 in its historical step file and committed dossier.

The amendment does not edit P9-43 to pretend it anticipated the new architecture.

34.2 Why the successor identifier can remain stable

The pre-amendment P9-44 promotion gate is still unexecuted future planning. After P9-43 closes, an explicitly human-authorized Phase 09 plan amendment may change that future contract while preserving its identifier.

The schedule-adoption transaction must record:

the Git commit containing the last pre-amendment P9-44 gate contract;

old P9-44 title/path;

new P9-44 title/path;

mapping of the former promotion gate to P9-54;

the approval/design source authorizing the change;

confirmation that old P9-44 was never executed/promoted.

Git history is the historical archive; do not create a second active step file that could be counted by the protocol checker.

34.3 No semantic ambiguity after adoption

After the schedule-adoption commit:

P9-44

means only:

Phase 09 AgentWorkDefinition amendment and atomic schedule migration

The old Milestone D gate is referred to only through the explicit migration mapping as new P9-54.

The historical P9-43 successor ID therefore still resolves to P9-44, but the future plan has lawfully changed what the unexecuted P9-44 contract is.

35. Atomic document/process migration at P9-44

P9-44 is a Phase 09 amendment gate, not normal runtime feature implementation.

The approved schedule-adoption transaction described in §34 installs the new P9-44 contract. P9-44 then proves that the entire future plan is internally coherent before P9-45 opens.

P9-44:

adopts/rejects this detailed design;

records AgentWorkDefinition as generic Workflow-core capability with Phase 09 as first adopter;

records the first-slice deferrals;

records the historical-successor migration provenance from old P9-44 to new P9-44 / former gate P9-54;

creates the compatibility matrix against P9-37–P9-43;

installs the stable normative design document path;

marks older design versions historical/superseded;

atomically renumbers all not-yet-completed Phase 09 future steps;

updates every predecessor/successor reference;

updates steps/README.md, execution protocol, planning, todo, audit matrix, test plan, use cases, decision registry and runtime-reuse registry;

updates central audit/manifest/package/process-checker references outside the phase directory;

explicitly updates scripts/check_phase9_step_protocol.js from the old 70-step/P9-43/P9-44 assumptions to the new 80-step schedule and transition wording;

corrects the Phase 8 aggregate exemption wording to the exact conditional-final-gate rule;

validates no obsolete active future step references remain except explicit historical mapping tables/Git provenance;

validates the stable normative Markdown document renders with one H1, navigable H2/H3 headings, fenced code, tables, and local repository links.

P9-44 makes no AgentWork runtime change.

It proves the schedule/document/process migration before P9-45 begins.

36. Revised Phase 09 AgentWorkDefinition tranche

v5 inserts ten rows before the existing Milestone D gate.

The implementation review's illustrative table had nine inserted rows, but it separately required structured-output transport to be proven before materializer routing. v5 honors that requirement by keeping those as separate rows.

P9-44 — Phase 09 AgentWorkDefinition amendment and atomic schedule migration

No runtime change.

Deliver:

design adoption decision;

stable design path;

compatibility matrix;

deferral register;

exact future-step renumber migration;

aggregate-exemption correction;

step-chain/process validation.

P9-45 — Definition descriptor/handler registry and module admission

Deliver:

v5 descriptor DTO/schema;

handler registry;

canonical digests;

module release binding;

exact profile/target-provider/readiness-provider/tool/handler validation;

first-slice feature rejection for fallback/scan-current/etc.;

synthetic non-SDLC module fixture at contract/admission level;

no journal/queue/session behavior yet.

Cadence: because P9-36 through P9-45 are ten completed rows after the P9-35 milestone full audit, P9-45 is the planned cadence full-audit checkpoint unless an intervening qualifying aggregate has already reset the count.

P9-46 — Tool descriptor prompt-fragment and manifest compatibility

Deliver:

systemPromptFragment descriptor field;

bounded/static/secret-free validation;

descriptor digest inclusion;

manifest model-facing tool metadata;

adapter uses exact selected description/schema;

selected-only prompt/tool exposure proof;

no optional tool IDs hard-coded in definition/profile fixture prompts.

P9-47 — Generic graph-change journal persistence/emission and bounded reader

Deliver:

generic core journal migration/repository;

monotonic namespace sequence;

atomic record/version/relationship emission from generic mutation paths;

bounded contiguous reader;

journal head/operator inspection;

causation fields;

rollback/non-emission proof.

No activation/readiness processor yet.

P9-48 — Definition activation, cursor, disable and replay/head bootstrap

Deliver:

namespace activation generation;

from-current-head;

from-sequence;

persistent cursor;

CAS/scoped concurrency;

pause/failure receipts;

disable modes;

resident-until-drained enforcement;

operator inspection.

scan-current must be rejected.

P9-49 — Change-to-target batch processor, sole Workflow readiness bridge, and atomic commit coordinator

Deliver:

trigger filtering;

bounded change-handler invocation;

source-change/input provenance;

omission handling;

fan-out limits/deduplication;

changeDigest;

conservative self-loop prevention;

exact target-provider resolution;

exact existing Workflow readiness-provider binding;

existing target registration/dirtying;

existing readiness/reconciliation as sole dispatch authority;

idempotent queue admission/withdrawal through existing projections;

new/refactored internal core batch transaction coordinator;

failure injection at registration/projection/queue/cursor/receipt boundaries;

atomic rollback and idempotent replay proof.

No second readiness authority, queue, target system, or module transaction handle.

P9-50 — Bounded graph facade and concrete existing Workflow context adapter

Deliver:

descriptor-enforced graph reader;

exact/one-hop/current-query bounds;

post-claim context handler;

semantic input refs/digest/selection sequence;

explicit AgentWorkContextAdapter contract;

canonical selectionWatermark = agent-work-journal:<namespace>:<sequence> mapping;

target/package/policy provenance mapped from the existing registered target/provider path;

trusted semantic facts → ordered existing Workflow context sections;

exact definition/handler compiler provenance;

adapter into existing WorkflowContextService bundle lifecycle;

lease-before/after checks;

stale/blocked/unverifiable prevents model call;

no fake package/policy authority and no second durable context service.

P9-51 — SDK final-content capture and normalized structured final-output transport

Deliver:

AgentSessionRawCompletion adapter boundary;

Cline/fake-adapter exact terminal-content capture semantics;

AgentSessionFinalOutput normalization contract;

native-schema or strict-json-text transport;

strict single-document JSON extraction rules;

schema validation;

raw/output/schema digests;

model identity provenance;

completed/invalid-output/provider-failed/cancelled transport states;

semantic blocked represented inside structured output, not transport status;

provider-free normalizer fixture before real-adapter proof;

durable normalized result sufficient for restart-safe later materialization;

no domain graph materialization in this row.

P9-52 — Trusted validator/materializer, generic question route and graph feedback

Deliver:

exact validator/materializer routing;

final-output-only materialization;

source idempotency;

freshness recheck;

generic question-route binding;

SDLC clarification route adapter;

materialization receipt;

causation/journal feedback;

duplicate output no-op/conflict behavior;

no generic agent mutation API.

P9-53 — Requirement-author migration and compatibility loop

Deliver:

sdlc.requirement-author definition;

exact P9-37 target provider binding;

exact P9-38 profile;

selected P9-39 tools;

P9-40 trust/session path reuse;

P9-41 fake-provider proposal compatibility;

P9-42 negative compatibility;

P9-43 progressive semantic compatibility;

human answer → journal → automatic reevaluation;

no manual target/queue insertion.

Only L0–L2 AgentWorkDefinition capabilities are required.

P9-54 — Revised Milestone D promotion gate

Milestone D now proves:

P9-36–P9-43 baseline remains valid;

descriptor/handler genericity;

synthetic non-SDLC fixture;

tool-accurate prompt/manifest;

journal atomicity;

activation/cursor correctness;

readiness provenance/fan-out/loop controls;

exact existing target-provider queue bridge;

context adapter freshness;

normalized final output;

trusted materialization/question routing;

migrated requirement-author loop;

authority negatives;

automatic human-answer reevaluation.

Writable implementation/review migration is not required for D.

Milestone D remains LIVE REQUIRED under the existing Phase 09 policy. Required Phase 09 live evidence must actually run and pass. Provider unavailability is a real D blocker unless the human changes the gate policy; it is not silently converted into a non-live promotion.

37. Exact future-step renumbering

Because ten rows are inserted before the existing P9-44 gate, every original unimplemented P9-44–P9-70 step shifts by +10.

Original future step

Revised step

P9-44

P9-54

P9-45

P9-55

P9-46

P9-56

P9-47

P9-57

P9-48

P9-58

P9-49

P9-59

P9-50

P9-60

P9-51

P9-61

P9-52

P9-62

P9-53

P9-63

P9-54

P9-64

P9-55

P9-65

P9-56

P9-66

P9-57

P9-67

P9-58

P9-68

P9-59

P9-69

P9-60

P9-70

P9-61

P9-71

P9-62

P9-72

P9-63

P9-73

P9-64

P9-74

P9-65

P9-75

P9-66

P9-76

P9-67

P9-77

P9-68

P9-78

P9-69

P9-79

P9-70

P9-80

Historical references to completed P9-01–P9-43 do not change.

The mapping table may remain as historical migration documentation after P9-44; other obsolete references must be eliminated.

38. Revised milestone ranges

Milestone

Revised range

Meaning

D

P9-36–P9-54

repository binding + proven requirement-agent baseline + generic AgentWorkDefinition first slice + migrated requirement author

E

P9-55–P9-67

architecture and product/system design using the generic substrate for new model-backed work

F

P9-68–P9-76

test strategy and P7-compatible scoped-work handoff

G

P9-77–P9-80

P7/P6/P8 downstream composition and Phase 09 closure

Promotion gates become:

P9-11
P9-24
P9-35
P9-54  LIVE REQUIRED
P9-67  LIVE REQUIRED
P9-76  LIVE REQUIRED
P9-80  LIVE REQUIRED

The existing planned cadence checkpoint P9-54 shifts to P9-64.

P9-45 is added as the first post-amendment cadence checkpoint because it is the tenth completed row after P9-35 if no intervening full audit has reset the count.

39. Full-audit and Phase 8 exemption rules after amendment

Every promotion gate still executes a fresh:

npm run audit:log-all

D/E/F/G additionally execute the required live aggregate under the current Phase 09 contract.

Exact permitted Phase 8 blocked conditions:

audit.phase8-real-agent-javascript = BLOCKED   permitted
audit.phase8-real-agent-python     = BLOCKED   permitted

audit.phase8-final-gate = BLOCKED is permitted only if its complete blocker set is a subset of:

{
  audit.phase8-real-agent-javascript,
  audit.phase8-real-agent-python
}

If audit.phase8-final-gate has any other blocker, it remains non-exempt and prevents Phase 09 continuation/promotion.

The exemption never supplies required Phase 09 live evidence.

40. Changes to future architecture work

Original P9-45–P9-57 become P9-55–P9-67.

New rule:

Every new model-backed Phase 09 architecture/design role after the amendment uses AgentWorkDefinition unless P9-44 explicitly records a compatibility exception.

The architecture proposer therefore becomes a definition/adopter rather than another bespoke Workflow orchestration path.

It may add domain-specific:

profile;

tool descriptors;

target provider if needed;

readiness/context/prompt handlers;

output schema;

validator/materializer.

It reuses:

journal;

activation/cursor;

target bridge;

Workflow context;

queue/lease/session;

normalized output transport.

Architecture finalization authority remains deterministic/human according to existing Phase 09 decisions.

41. Changes to test-planner work

Original P9-59 becomes P9-69.

Its model-backed planning path should register an AgentWorkDefinition such as:

sdlc.test-planner

It reuses the generic substrate.

The model may propose test cases/steps but cannot claim test execution or passing evidence.

Milestone F live proof uses the generic definition path for the required test-planner agent behavior.

42. P7/P6/P8 downstream composition

The amendment does not require rewriting all existing downstream execution machinery as AgentWorkDefinitions.

The Phase 09 objective is:

generic graph-driven planning work
→ current deterministic readiness
→ existing P7/P6/P8 machinery

not:

replace every P7/P6/P8 service

42.1 Decomposer

If a P7 decomposer is model-backed and migration is small, it MAY be exposed through AgentWorkDefinition later in Phase 09.

It is not a Milestone D requirement.

42.2 Planned-commit / repository read work

L3 read-only repository definitions are valuable follow-on adopters and may be proven in Milestone G if they fit existing target/workspace contracts without broad new authority.

42.3 Writable implementation

Existing P8 isolated writable execution remains authoritative.

Phase 09 final closure must prove that graph-driven upstream work can compose into P8 execution readiness, but it does not have to rewrite the P8 implementation agent itself into an L4 AgentWorkDefinition unless a dedicated compatibility row is explicitly added and proven.

This keeps the abstraction proof bounded while preserving the long-term migration path.

43. Runtime-discovered prerequisite work

The generic feedback model should support future prerequisite discovery, but the primary authority remains domain materialization policy.

Conceptual loop:

implementation/planning work A
→ bounded finding: prerequisite B
→ trusted domain materializer validates B is legitimate distinct work
→ B exact work artifact is created
→ A becomes non-ready/stale according to existing domain policy
→ graph journal
→ B planning/execution progresses
→ B completion changes graph
→ A successor/current state reevaluates
→ A may become ready again

The agent itself does not create arbitrary work or queue entries.

If Phase 09 current domain contracts do not yet provide a safe prerequisite materializer, this specific runtime loop remains a follow-on acceptance case rather than being improvised through a generic mutation tool.

44. Definition upgrade/removal policy

Changing semantic behavior produces a new immutable definition version/module release.

Operational flow:

new module release
→ verify descriptor/handlers
→ publish registry generation
→ explicit activation generation
→ choose from-current-head or from-sequence
→ old activation drain/disable under explicit mode

No definition is silently replaced in place.

No queued/running work is silently rebound to another definition version.

45. Process topology neutrality

The AgentWorkDefinition contracts must not depend on whether the runtime is currently:

a process-per-command CLI;

one long-running Vector daemon;

a future authoritative vector-server plus separate workers.

Semantically important state is durable.

The descriptor/manifest contains all exact identities needed for an attempt.

Future process-topology work may move module/readiness/materialization authority into a long-running server and model execution into worker processes without changing domain definition semantics.

Phase 09 does not need to implement that service topology to adopt AgentWorkDefinition.

46. Security invariants

The implementation MUST preserve:

definitions/handlers originate only from verified trusted modules;

descriptors are immutable/digest-covered;

exact module release identity is pinned;

no module receives module-private DDL authority;

AgentWork discovery cannot write the queue directly or override Workflow readiness;

target refs resolve through exact existing target provider;

graph access is declaratively bounded;

context is post-claim and lease-aware;

only selected tools are model-visible/callable;

profile model selection cannot be widened by a definition;

final structured output is untrusted until validator/materializer accepts it;

no generic graph mutation tool exists;

question routes cannot answer themselves;

human authority remains human;

host observation remains evidence authority for execution;

stale exact refs fail closed according to freshness policy;

disabled/removed definitions cannot strand executable queue entries without disposition;

module source removal cannot silently change active-attempt semantics;

self-trigger loops cannot repeatedly re-register/dirty unchanged discovery identity.

47. Persistence requirements

Generic core persistence is required for:

graph-change journal + sequence;

definition activation generation/state;

cursor high-water mark;

AgentWork change outcomes/omissions/batch receipts;

causation lineage;

bridge/idempotency identity required by existing Workflow queue projections;

any generic definition registration metadata needed for restart/operator inspection;

existing queue/attempt/lease/context/manifest state;

normalized final-output receipt/digest;

trusted materialization receipt/changed refs.

No domain module contributes SQL/migrations.

48. Validation matrix

Area

Required proof

Descriptor admission

malformed/foreign/duplicate/unsupported descriptors fail before registry publication

Handler binding

missing/foreign/duplicate handlers fail closed

Module release

active attempts prevent unsafe live removal; restart exact-release rebind or durable fail/release; newer release cannot resume old attempt

Tool fragments

selected-only text/tools; digest/manifests deterministic; unselected tool contributes nothing

Journal

record/relationship mutation and journal emission atomic; rollback emits nothing

Journal reader

monotonic namespace order and bounded contiguous reads

Activation

head/sequence bootstrap; unsupported scan-current rejected

Cursor

CAS/concurrency prevents overlapping commits; failure does not skip interval

Change-discovery provenance

source sequences/input refs exact; fan-out caps; omissions auditable

Loop control

unchanged AgentWork discovery identity cannot repeatedly dirty/re-register the same target

Target/readiness bridge

AgentWork only registers/marks dirty; exact target provider resolves; existing Workflow readiness provider solely decides queue eligibility

Atomic batch coordinator

failure injection proves target/discovery/projection/queue/cursor/receipt writes roll back together and replay is idempotent

Queue

idempotent admission/withdrawal; no second queue

Graph access

undeclared types/predicates/depth denied

Context

concrete AgentWorkContextAdapter maps package/policy/watermark/sections/provenance into existing WorkflowContextService; stale/blocked prevents model call

Model

primary model only; fallback request rejected

Prompt

deterministic profile/core/definition/selected-tool ordering

Final output

SDK raw-completion capture + strict normalized JSON-schema result; provider-free normalization first; no graph mutation in transport row

Materializer

invalid/stale/duplicate result causes no unauthorized mutation

Question route

only declared human-wait artifact; no agent answer/approval/queue write

Genericity

synthetic non-SDLC module uses same core path; no SDLC branch

Requirement migration

P9-37–43 behavior preserved through new path

Human resume

answer creates graph change and automatic reevaluation without manual queue registration

Authority negatives

P9-42 and applicable P8 controls remain passing

Teardown

generated Postgres/filesystem state removed and absence freshly proven

49. Planning/audit documents that P9-44 must update

At minimum:

.docs/workflows/workflow/agent_work_definition_detailed_design.md
.docs/workflows/workflow/design.md
.docs/workflows/workflow/design_v2.md
.docs/workflows/workflow/design_v3.md
.docs/workflows/sdlc/phases/09/README.md
.docs/workflows/sdlc/phases/09/planning.md
.docs/workflows/sdlc/phases/09/decisions.md
.docs/workflows/sdlc/phases/09/decision-adoption.json
.docs/workflows/sdlc/phases/09/runtime-reuse-registry.json
.docs/workflows/sdlc/phases/09/domain-model.md
.docs/workflows/sdlc/phases/09/readiness-and-invalidation.md
.docs/workflows/sdlc/phases/09/decomposition-model.md
.docs/workflows/sdlc/phases/09/use-case-catalog.md
.docs/workflows/sdlc/phases/09/test-plan.md
.docs/workflows/sdlc/phases/09/audit-matrix.md
.docs/workflows/sdlc/phases/09/todo.md
.docs/workflows/sdlc/phases/09/steps/README.md
.docs/workflows/sdlc/phases/09/steps/execution-protocol.md

Plus any repository-central audit manifest, package script, process checker, or contract test that encodes future P9 step IDs/counts.

P9-44 specifically MUST update and execute scripts/check_phase9_step_protocol.js; generic mention of a process checker is not sufficient.

50. Atomic renumber validation

P9-44 cannot be proven until checks establish:

future step count is now 80 total;

P9-01–P9-43 historical filenames/IDs are unchanged;

new P9-44–P9-53 files exist;

old future P9-44–P9-70 files are renamed to P9-54–P9-80;

every predecessor reference resolves;

every successor reference resolves;

every step contains required execution/transition protocol markers;

promotion ranges are updated;

cadence checkpoints are updated;

audit matrix owners are updated;

central manifest owners are updated;

package/process tests expecting 70 rows are updated intentionally;

scripts/check_phase9_step_protocol.js explicitly expects 80 steps and the new P9-43→P9-44 transition semantics, and passes;

no obsolete future IDs remain outside explicit historical mapping tables;

aggregate exemption wording matches the conditional Phase 8 final-gate rule.

The migration is one scoped documentation/process commit or tightly ordered commit group whose final state is internally consistent before P9-45 opens.

51. New/updated Phase 09 decisions

The amendment should record decisions equivalent to:

P9-D20 — Descriptor-driven generic agent work

All new Phase 09 model-backed orchestration after the amendment uses AgentWorkDefinition unless a documented compatibility exception is approved.

P9-D21 — Descriptor/handler/core split

Static policy is canonical descriptor data; domain semantics are trusted module handlers; durable coordination remains generic Workflow mechanics.

P9-D22 — Graph-change-driven target discovery

Normal target discovery is journal-driven. AgentWork handlers may register/refresh/dirty targets but do not decide dispatch and do not enqueue themselves. Existing Workflow readiness remains authoritative.

P9-D23 — Existing target/readiness-provider reuse

First migration binds exact existing WorkflowTargetProvider and WorkflowReadinessProvider identities. AgentWork discovers affected targets; existing Workflow readiness/reconciliation is the sole dispatch authority.

P9-D24 — Existing context-service reuse

WorkflowContextService remains the only durable context lifecycle; the concrete AgentWork adapter maps exact target/package/policy refs, canonical journal watermark, rendered sections, and definition-aware compiler provenance into it.

P9-D25 — Primary model only

First-slice definitions use profile model index 0 only. Fallback is unsupported until separately designed.

P9-D26 — Restricted bootstrap

Only from-current-head and from-sequence are supported. scan-current is deferred.

P9-D27 — Final-output-only primary materialization

Primary AgentWork result uses normalized closed structured final output followed by trusted validation/materialization.

P9-D28 — Module releases drain safely and restart fails closed

Exact handler release remains resident during a running process until active attempts drain or an operator durably fails/releases them. After restart, an attempt resumes only if the exact module release/integrity can be rebound; otherwise it is durably failed/released before context/tool/materialization. Historical artifact-store recovery is not claimed.

P9-D29 — Generic question routes

Definitions may return questions only through an exact trusted typed route with human-only response authority and journal reevaluation.

P9-D30 — No first-slice execution-policy registry

Existing profile/worker/queue/lease constraints remain authoritative.

P9-D31 — Milestone D capability boundary

L0–L2 are required for D; L3/L4 migration is follow-on compatibility work; L5 is outside Phase 09.

P9-D32 — Single dispatch-readiness authority

AgentWork change handlers discover/register/dirty exact targets only. Existing WorkflowReadinessProvider + Workflow reconciliation/projection is the sole authority for auto-dispatch / queue eligibility.

P9-D33 — Atomic AgentWork batch coordinator

Cursor advancement, AgentWork discovery receipts, target registration/dirtying, existing Workflow projection/queue mutation, and batch receipt must commit through one generic core unit of work. Sequential public façade calls do not satisfy the contract.

P9-D34 — Restart release rebind

Nonterminal attempts after process restart may continue only after exact (moduleId,moduleVersion,sourceIntegrity) rebind. Unavailable exact releases fail/release the old attempt before context/tool/materialization; newer code never resumes it.

P9-D35 — Concrete context mapping

The first slice maps AgentWork context through the existing WorkflowContextService using exact target/package/policy provenance, canonical journal selection watermark, definition-aware compiler identity, and existing section/redaction/receipt semantics.

P9-D36 — Structured-output capture and normalization

SDK adapters expose one raw terminal-content contract. Core accepts only provider-native bound JSON or exact strict JSON text, validates against the canonical schema, persists a normalized result, and performs no graph materialization until the subsequent trusted materializer step.

52. Explicit deferred-work register

The following are intentionally deferred and must not be treated as accidental missing implementation:

Deferred item

Why it is deferred

What would reopen it

profile-ordered-fallback

retry/model provenance semantics absent; high audit risk

dedicated model fallback design/audit

scan-current

cannot guarantee journal-aligned snapshot today

snapshot/watermark contract

verified historical module artifact store

first slice drains live releases and fails/rebinds safely on restart

need guaranteed resume after source/release replacement

generic execution-policy registry

duplicates current policy areas without demonstrated vocabulary

multiple definitions require reusable missing policy

rich loop-root/depth policy

conservative readiness-identity rule sufficient initially

real workloads show legitimate multi-definition cycle complexity

repo-less Workflow targets

current target bridge is repository-scoped; broad contract change

personal/knowledge production use requires executionScope:none

multiple AgentWork definitions sharing one target-provider identity

current target/context identity risks work-class ambiguity

Workflow gains explicit definition/context binding in target/context identity

L4 AgentWork implementation migration

P8 path already exists and is high-authority

dedicated compatibility phase/row

external side effects

consent/idempotency/reconciliation not part of Phase 09

separately authorized integration design

These deferrals are low priority relative to proving the core abstraction, but several are not low risk. They are deferred precisely because implementing them prematurely would increase correctness/security risk without being necessary for the first vertical slice.

53. Milestone D acceptance contract

P9-54 promotion requires a fresh complete aggregate and the dedicated focused owners for the new rows.

Provider-free proof must establish:

verified module definition
→ journal change
→ AgentWork change-to-target discovery
→ existing target-provider resolution/registration
→ existing Workflow readiness evaluation/reconciliation
→ existing queue
→ claim/lease
→ existing context lifecycle
→ selected profile/tools/primary model plan
→ fake session
→ SDK raw final-content capture
→ normalized final structured output
→ trusted proposal/question materialization
→ graph change
→ human answer where needed
→ automatic target discovery/dirtying + Workflow readiness reevaluation

The synthetic non-SDLC definition must exercise the same generic substrate.

No manual target or queue insertion is permitted in the reference path.

Live proof must invoke the migrated requirement-author AgentWorkDefinition through the real provider/session boundary while preserving all human/finalization authority boundaries.

54. Later milestone expectations

Milestone E

At least one architecture/design model-backed role must use AgentWorkDefinition rather than bespoke Workflow orchestration.

Milestone F

The restricted test planner must use AgentWorkDefinition for its model-backed path.

Milestone G

The phase must prove graph-driven planning composes into existing P7/P6/P8 downstream readiness/execution boundaries.

Milestone G does not need to prove that every P8 implementation/reviewer runner has itself been rewritten as an AgentWorkDefinition.

The final gate should distinguish:

generic AgentWork substrate proven;

new Phase 09 planning roles using it;

existing downstream execution composed correctly;

future L4 migration deferred if still unimplemented.

No document may claim L4 generic migration is complete merely because existing P8 execution still works.

55. Addition/modification/removal ergonomics

Add

A new work class ordinarily contributes:

profile only if a new role policy is needed
target provider only if no compatible provider exists
tool descriptors only for new operations
AgentWorkDefinitionDescriptor
change handler
context handler
task renderer
validator/materializer
question route if needed
focused audits

Workflow scheduler code should not change.

Modify

new immutable module/definition version
→ verify
→ publish registry generation
→ explicit activation generation
→ explicit bootstrap
→ old activation drains/disables

Remove

explicit disable mode
→ durable queue/attempt dispositions
→ drain/fail active work
→ remove future activation eligibility

No silent replacement or orphan queue state.

56. Success criteria for the abstraction

The architecture succeeds when two semantically unrelated definitions can use the same core path:

sdlc.requirement-author
knowledge.topic-brief

Core should understand only:

definition identity
module release
source graph changes
exact target provider
target discovery + Workflow readiness
queue/attempt/lease
context
profile/model/tools
normalized output
materialization receipt

Core must not understand what a “requirement,” “architecture proposal,” or “knowledge brief” means.

57. Final architectural invariant

Vector advances agent work from durable state changes, not from model-directed scheduling.

The definition descriptor is inspectable/versioned policy.

Trusted module handlers supply domain interpretation.

Existing Workflow owns target resolution, registration, readiness reconciliation, queueing, leasing, context lifecycle and attempts.

The runner supplies bounded model execution.

The model returns one closed structured final result for the primary outcome.

Trusted materializers alone create bounded authoritative domain changes.

Those changes re-enter the journal and may make more work ready.

Humans answer only through explicit human-authority paths.

For the first Phase 09 slice:

primary model only
from-current-head/from-sequence only
final-output-only primary materialization
resident-until-drained live releases with exact restart rebind/fail-closed behavior
existing target + readiness providers
one atomic AgentWork/Workflow batch coordinator
existing context service
L0–L2 capability requirement

These deliberate constraints make the first generic AgentWorkDefinition migration small enough to prove rigorously while preserving a clear path toward broader autonomous, asynchronous Vector work later.