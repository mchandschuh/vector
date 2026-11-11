> **Historical review artifact — superseded.** The adopted stable normative AgentWorkDefinition design is [`agent_work_definition_detailed_design.md`](./agent_work_definition_detailed_design.md). This artifact remains preserved for review history and does not define the active Phase 09 schedule.

AgentWorkDefinition — Detailed Design v4

Status: Proposed architecture and Phase 09 amendment for implementation review. This document is not authoritative until adopted through the Phase 09 amendment step described below.

Review artifact: design_v4.md

Proposed stable normative location after approval:
.docs/workflows/workflow/agent_work_definition_detailed_design.md

Supersession policy after approval: design.md, design_v2.md, design_v3.md, and this versioned review artifact remain historical design records and receive a short header pointing to the stable normative document. Phase steps cite the stable normative path, not a moving design_vN.md filename.

Phase 09 status rule: this document does not retroactively change the status or completion contract of P9-43. At adoption time the implementation must inspect the current dossier and long-lived Phase 09 ledger. If P9-43 is not yet proven, complete it under its original contract first. If it has since become proven, record its exact commit/evidence and proceed. In either case, P9-01 through P9-43 are not rewritten by this amendment.

Primary goal: make model-backed work a generic descriptor-driven agent-work capability with trusted module handlers, while preserving Workflow as the owner of durable generic coordination.

1. Review basis and v4 disposition

This revision incorporates the implementation-agent review of design_v3.md, the current Phase 09 step package, and the existing Phase 06/07/08 reuse constraints.

The review's central endorsement is retained:

Modules supply trusted domain semantics; Workflow owns durable, generic mechanics.

The review also identified several places where v3 either overreached, left an integration seam implicit, or grouped too much work into one Phase 09 row. v4 resolves those issues explicitly.

1.1 Disposition of every implementation-review point

#

Review point

v4 disposition

Rationale

1

v3 incorrectly treats P9-43 as completed

Adopted

v4 makes P9-43 status an adoption-time precondition and never rewrites its original contract.

2

target document path inconsistent

Adopted

v4 defines a stable normative path and treats design_v4.md only as the review artifact.

3

“declarative” wording overstates behavior

Adopted

normative phrase is descriptor-driven agent work with trusted module handlers.

4

handler identity does not guarantee historical executability

Adopted with bounded first-slice policy

first implementation uses resident-until-drained; a verified historical module artifact store is explicitly deferred. Safe drain/fail semantics are sufficient for the first migration and avoid falsely claiming restart-safe historical execution after source removal.

5

target/queue bridge underspecified

Adopted — Option B

every definition binds an exact existing WorkflowTargetProvider; core resolves the exact ref through that provider before registration/reconciliation/queueing. No replacement target system is introduced.

6

v3 journal/activation step too large

Adopted

journal persistence/emission, activation/cursor, and readiness/queue bridge are separate implementation rows.

7

scan-current bootstrap race

Adopted by deferral

first slice supports only from-current-head and from-sequence. scan-current is not activation-valid until a journal-aligned snapshot contract exists. This is high correctness risk but low first-slice necessity.

8

new context shape risks parallel context service

Adopted — adapter strategy

WorkflowContextService remains the only persistent context-bundle lifecycle. AgentWork semantic context is adapted into existing Workflow context compilation/receipt contracts.

9

tool prompt fragments require contract migration

Adopted

dedicated Phase 09 step evolves tool descriptor, digest, manifest and adapter behavior before generic prompt planning is relied upon.

10

model fallback lacks runtime semantics

Deferred intentionally

first slice permits only profile primary model/index 0. Ordered fallback is rejected during admission/activation. Fallback is lower product priority and high semantic/audit risk until retry/provenance/cost contracts exist.

11

structured final output lacks runner contract

Adopted and split

one row proves normalized structured-output transport with no graph mutation; the next row proves validation/materialization/question routing.

12

execution policy overlaps profile/worker/queue policy

Deferred intentionally

no new execution-policy registry in the first slice. Existing runner/profile/worker/queue policy remains authoritative; definitions may request only bounded scheduling priority plus freshness. This avoids a second scheduler policy engine.

13

trigger fan-out/provenance incomplete

Adopted

outcomes cite source journal sequences; bounded omissions are first-class; per-source/per-batch caps and canonical deduplication are required.

14

graph feedback loops need controls

Adopted in conservative first-slice form

journal records causation and same definition/target readiness identity cannot re-enqueue without material declared-input/source change. Richer root/depth loop policies are deferred until needed.

15

definition disable/removal disposition incomplete

Adopted

explicit disable modes govern unclaimed queue entries and active attempts; module release cannot disappear while drainable attempts remain.

16

question route too Workflow-clarification-specific

Adopted

route binding is generic and module-owned; core validates route/materializer authority and journal-reevaluate resume semantics.

17

writable implementation should not block first abstraction proof

Adopted

Milestone D requires capability levels L0–L2 only. L3/L4 are later compatibility work; L5 external side effects remain outside Phase 09.

18

renumbering is a large process migration

Adopted

P9-44 is a dedicated amendment/process-migration row; future step renumbering is atomic and audited.

19

preserve active P9-43

Adopted

amendment cannot become active until P9-43 is proven under its original contract.

20

first new step should be an amendment decision

Adopted

P9-44 decides ownership, retained adapters, first-slice deferrals, renumbering and compatibility before runtime changes.

21

suggested revised schedule shape

Adopted with one additional split

v4 uses ten inserted rows because structured-output transport and materialization are separate, as the same review requested. Old P9-44 moves to P9-54; final P9-70 moves to P9-80.

22

Milestone D should not require implementation/review migration

Adopted

D proves generic substrate + synthetic portability + migrated requirement-author loop. P7/P8 writable implementation migration is not a D requirement.

1.2 Strong review findings preserved unchanged

The following review endorsements remain core design premises:

domain semantics remain module-owned;

durable generic coordination remains core/Workflow-owned;

a monotonic durable graph-change journal is preferable to arbitrary agent queue writes;

profile prompts remain tool-agnostic;

selected tool instructions appear only for selected tools;

prompt context is constructed after claim/lease resolution;

no generic graph mutation tool exists;

model output is not authority/evidence;

human questions retire the active agent attempt rather than pinning a session;

a synthetic non-SDLC definition is required to prove absence of SDLC-specific core branches.

1.3 Additional Phase 09 package correction discovered during review

The current Phase 09 package contains wording that treats these three rows as directly permitted BLOCKED aggregate rows:

audit.phase8-real-agent-javascript

audit.phase8-real-agent-python

audit.phase8-final-gate

The established rule is narrower and MUST be restored during P9-44 amendment migration:

audit.phase8-real-agent-javascript may remain BLOCKED;

audit.phase8-real-agent-python may remain BLOCKED;

audit.phase8-final-gate may remain BLOCKED iff every blocker reported by that gate is exclusively one or both of those two permitted audit IDs.

Any other audit.phase8-final-gate cause remains a non-exempt blocker.

2. Executive summary

Vector needs one reusable abstraction for model-backed work.

A domain module should be able to contribute an immutable descriptor that states:

which graph changes are potentially relevant;

what exact domain records may become targets;

which existing Workflow target provider resolves those refs into executable Workflow targets;

which exact role/profile is permitted;

which bounded tool subset may be selected;

what graph-reading scope the trusted handlers may use;

which trusted handlers interpret readiness and context;

what work-specific static instructions apply;

which trusted task renderer formats bounded context;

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
existing Workflow target/context/queue/lease/session machinery

not a universal declarative DSL.

The generic long-term loop is:

domain graph mutation
        ↓
core graph-change journal
        ↓
coarse descriptor trigger match
        ↓
trusted readiness handler
        ↓
exact target ref + source provenance
        ↓
existing WorkflowTargetProvider resolution
        ↓
existing Workflow registration/reconciliation/queue
        ↓
worker claim + fenced lease
        ↓
trusted bounded context handler
        ↓
existing WorkflowContextService bundle lifecycle
        ↓
profile + selected tools + primary model
        ↓
restricted agent session
        ↓
normalized closed structured final output
        ↓
trusted validation/materialization
        ↓
domain graph mutation + causation receipt
        ↓
journal
        ↓
other work becomes ready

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

Tool descriptor

Existing trusted schema-bound host operation declaration, extended by v4 with bounded selected-tool instruction text.

Change journal

Core-owned ordered durable feed of committed record/relationship semantic changes.

Activation

Namespace-scoped operational enabling of one exact definition release.

Cursor

Last contiguous graph-change sequence durably processed by one activation.

Readiness outcome

Trusted handler classification of one exact target candidate; not itself a queue write.

Readiness omission

Auditable statement that a source change could not be fully evaluated under required bounds/policy.

Prompt context

Transient bounded semantic facts selected after claim and represented durably through existing Workflow context provenance.

Final output

Normalized schema-validated attempt result; untrusted until trusted validator/materializer accepts it.

Materializer

Trusted domain code that maps one validated output into bounded generic mutations.

Question route

Trusted typed mapping from a question output into a domain-specific human-wait artifact and response path.

Module release binding

Exact module version + source integrity that makes handler provenance concrete.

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

deterministic restart/replay of readiness state within the guarantees actually implemented;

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

Domain interpretation of graph changes

Trusted readiness handler

Graph change ordering and journal persistence

Core

Definition activation/cursor

Core

Existing target resolution

Existing WorkflowTargetProvider

Existing target registration/readiness/reconciliation

Workflow core

Queue, claims, leases, attempts

Workflow core

Profile/model/capability ceiling

Existing Workflow profile

Selected tool subset

Definition + core intersection

Tool schemas/executor authority

Existing AgentToolDefinition/core runner

Tool instruction fragment

Trusted tool descriptor, only when selected

Context domain selection

Trusted context handler

Context bundle persistence/lease lifecycle

Existing WorkflowContextService

Prompt composition

Core planner + trusted task renderer

Provider/model invocation

Existing runner/adapter

Structured-output normalization

Runner/adapter boundary

Domain validation/materialization

Trusted validator/materializer + generic core mutation facade

Human authority

Existing domain/human mechanisms

Audit/provenance

Core + focused audit owners

7. Core definition descriptor v4

The first-slice descriptor is intentionally smaller than v3.

interface AgentWorkDefinitionDescriptorV4 {
  readonly definitionApiVersion: 4;

  readonly definitionId: string;
  readonly definitionVersion: string;

  readonly moduleRelease: AgentWorkModuleReleaseBinding;
  readonly descriptorDigest: `sha256:${string}`;

  readonly profile: {
    readonly profileId: string;
    readonly declarationVersion: number;
  };

  /** First slice only: profile primary model. */
  readonly modelSelection: {
    readonly mode: 'profile-primary';
    readonly modelIndex: 0;
  };

  /** Existing target-provider bridge; no replacement target system. */
  readonly workflowTargetProvider: {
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

  /** Maps to existing bounded queue scheduling semantics; not a new policy registry. */
  readonly scheduling: {
    readonly priorityClass: 'background' | 'normal' | 'expedite';
  };

  readonly instructions: {
    readonly systemInstructions: string;
    readonly taskPromptRendererId: string;
  };

  readonly handlers: {
    readonly readinessHandlerId: string;
    readonly contextHandlerId: string;
    readonly proposalValidatorId?: string;
    readonly materializerId?: string;
  };

  readonly output: AgentWorkOutputContractV4;
  readonly questionRoute?: AgentWorkQuestionRouteV4;

  readonly loopControl: {
    readonly requireMaterialReadinessChangeForSelfReenqueue: true;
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

target-provider identity;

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

8. Trusted handler registry

A verified module release MAY contribute:

interface AgentWorkHandlersV4 {
  readonly readinessHandlers:
    Readonly<Record<string, AgentWorkReadinessHandler>>;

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

Handler IDs are module-release local trusted identities but MUST be globally canonical strings for auditing, for example:

sdlc.requirement-author.readiness.v1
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

9. Module release availability

9.1 Exact release binding

interface AgentWorkModuleReleaseBinding {
  readonly moduleId: string;
  readonly moduleVersion: string;
  readonly sourceIntegrity: `sha256:${string}`;
  readonly releaseAvailability: 'resident-until-drained';
}

The first implementation supports only resident-until-drained.

A future design may add:

resolvable-from-verified-artifact-store

only after Vector has a verified immutable module artifact repository capable of reconstructing historical executable handlers after restart/removal.

9.2 First-slice lifecycle rule

A module release that owns definitions/handlers with active attempts MUST remain executable until those attempts reach a durable terminal disposition.

A definition/module release cannot be removed while active attempts exist unless an authorized operator explicitly selects a disable mode that durably fails/releases those attempts.

Persisted identity proves provenance; it does not by itself promise historical code recovery.

This is intentionally more conservative than v3.

10. Module contribution and admission

Conceptually:

interface VdbDomainModule {
  // Existing contributions...

  readonly workflowProfileDefinitions?: readonly WorkflowProfileDefinition[];
  readonly agentToolDefinitions?: readonly AgentToolDefinition[];

  readonly agentWorkDefinitions?:
    readonly AgentWorkDefinitionDescriptorV4[];

  readonly agentWorkHandlers?: AgentWorkHandlersV4;
}

Admission is atomic with respect to the published registry generation.

Before publication, core verifies at least:

canonical identity/version format;

source-integrity binding;

descriptor digest;

exact profile existence/lifecycle;

supported model selection (profile-primary, index 0 only);

exact target-provider existence/version;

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

11. Trigger and readiness provenance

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

This is a cheap core filter, not semantic readiness.

11.2 Target policy

interface AgentWorkTargetPolicy {
  readonly logicalTypes: readonly string[];
  readonly requireExactVersion: true;
  readonly maxTargetsPerSourceChange: number;
}

11.3 Readiness outcome

interface AgentWorkReadinessOutcome {
  readonly target: QualifiedRecordVersionRef;

  /** Journal sequences that caused this target to be considered. */
  readonly sourceChanges: readonly bigint[];

  /** Exact semantic inputs used for the classification. */
  readonly inputRefs: readonly QualifiedRecordVersionRef[];

  readonly disposition:
    | 'enqueue'
    | 'not-ready'
    | 'irrelevant'
    | 'blocked'
    | 'stale';

  readonly readinessDigest: `sha256:${string}`;
  readonly reasonCode?: string;
  readonly priority?: number;
}

Every outcome MUST cite at least one source change from the batch unless it is part of an explicitly identified bootstrap evaluation.

11.4 Bounded omission

interface AgentWorkReadinessOmission {
  readonly sourceSequence: bigint;
  readonly reasonCode:
    | 'TARGET_LIMIT_EXCEEDED'
    | 'READ_BUDGET_EXCEEDED'
    | 'RELATIONSHIP_LIMIT_EXCEEDED'
    | 'UNRESOLVABLE_SOURCE'
    | 'POLICY_EXCLUDED';
}

A handler cannot silently drop relevant work because a budget is exceeded.

Whether a particular omission permits cursor advancement is explicit policy:

POLICY_EXCLUDED MAY be terminal for that source;

budget/unresolvable omissions MUST normally block advancement of the affected interval or enter a durable failed/paused state.

11.5 Fan-out validation

Core enforces:

max outcomes per batch;

max distinct targets per source change;

canonical deduplication of (target, disposition, readinessDigest) within a batch;

target logical type allow-list;

namespace consistency;

provenance source sequences belong to the current batch;

target/input refs are reachable under declared graph-access rules or are the changed ref/endpoints themselves.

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

scan-current is not a valid v4 first-slice activation value.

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

16. Readiness batch transaction

For one contiguous evaluated interval, core atomically persists:

readiness outcome/omission projection
+
existing target-provider resolution/registration refresh
+
existing readiness/reconciliation/queue admission or withdrawal
+
activation cursor advancement
+
batch receipt

If evaluation, validation, target resolution, queue bridge, or transaction commit fails, the cursor remains before the interval unless every source in the interval has an explicit terminal omission disposition allowed by policy.

A durable failure receipt records the reason.

Persistent failure may pause/fail the activation.

17. Exact bridge to existing Workflow targets

This is a major v4 clarification.

AgentWorkDefinition does not replace WorkflowTargetProvider.

Every definition binds:

workflowTargetProvider: {
  providerId: string;
  providerVersion: string;
}

Readiness handlers return exact domain target refs only.

Core then:

readiness target ref
→ resolve through exact existing WorkflowTargetProvider
→ validate provider returned the same exact semantic target identity
→ validate repository/execution/profile requirements required by existing contract
→ register/refresh existing WorkflowTarget
→ use existing readiness/reconciliation/queue path

This preserves P9-37 as a first-class reusable bridge.

17.1 Compatibility rules

Admission verifies, as far as statically possible, that:

target logical types are compatible with the selected provider;

selected profile/capabilities do not contradict provider execution requirements;

workspace mode is compatible with provider repository scope;

target provider belongs to a trusted loaded module/core contribution.

Runtime fails closed if exact target resolution changes identity or cannot provide required Workflow metadata.

17.2 Repo-less portability limitation

Current Workflow targets are repository-scoped according to the implementation review.

Therefore v4 distinguishes two claims:

Domain-neutral core proof is required in Phase 09. A synthetic non-SDLC module must use the same generic AgentWorkDefinition machinery with no SDLC-specific branch.

Repo-less Workflow target support is not falsely claimed unless the existing target contract is separately generalized.

If current Workflow requires repository scope, the Phase 09 synthetic fixture MAY use a generated inert repository scope solely to exercise existing target mechanics. The fixture still must contain no SDLC domain types/handlers.

A future core design may replace required repositoryScope with a typed execution scope such as:

repository | none

but that is a separate compatibility migration and is not required to prove the first descriptor/handler abstraction.

This is a deliberate partial deferral of the review's “no repository” synthetic example. The no-SDLC requirement is essential; repo-less target semantics are important long-term but cross-cutting and not necessary for the first migration.

18. Existing Workflow context service remains authoritative

AgentWorkDefinition MUST NOT create a second durable context-bundle lifecycle.

18.1 Trusted semantic context handler

The definition's contextHandlerId resolves bounded semantic context after claim.

Conceptually it returns:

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

18.2 Adapter into WorkflowContextService

First implementation uses the lowest-risk compatibility strategy:

existing WorkflowContextService remains the only service that persists/receipts context compilation;

an AgentWork adapter/provider invokes the trusted context handler under existing lease checks;

semantic inputRefs, digest and selection sequence are mapped into existing context provenance fields;

existing package/policy/target fields required by Workflow are retained from the resolved target/provider context;

omissions/redactions remain represented through the existing context contract;

prompt/context receipt digests remain existing Workflow evidence.

The adapter must preserve the existing before/after lease validation semantics.

No second context table or competing context manifest format is introduced.

18.3 Transient facts

facts are transient model-input material.

Core may persist exact refs/digests/watermarks and existing safe rendered context receipts without persisting all private facts.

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

v4 removes it from the first-slice descriptor.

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

This is an independent runtime seam and is proven before materialization.

23.1 Normalized result

interface AgentSessionFinalOutput {
  readonly status:
    | 'completed'
    | 'blocked'
    | 'invalid-output'
    | 'provider-failed';

  readonly rawOutputDigest: `sha256:${string}`;

  readonly structuredOutput?: Readonly<Record<string, unknown>>;

  readonly parser: {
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

23.2 First-slice parsing rule

If the adapter supports provider-native schema output, it MAY use native-schema.

Otherwise strict-json-text means:

the final assistant content must parse as exactly one JSON value/object expected by the contract;

no fuzzy Markdown/code-fence extraction;

no “best effort” JSON substring search;

schema validation occurs before status becomes completed;

malformed/non-conforming output becomes invalid-output.

23.3 Persistence/privacy

Persist at least:

raw output digest;

parser/transport identity;

schema digest;

normalized structured output when allowed by data policy, otherwise a protected/redacted representation plus digest;

model/provider identity;

final status.

Provider raw text retention is policy-controlled and not required for correctness.

23.4 First-slice materialization mode

For the generalized migration, the primary domain result MUST use:

final-output-only

typed-tool-and-final-output as a primary materialization mode is deferred until duplicate/partial-effect reconciliation semantics are separately designed.

Existing typed tools remain usable for bounded read operations and independently defined proposal operations, but the migrated AgentWorkDefinition primary output cannot depend on an already-materialized tool side effect plus a second final materializer in the first slice.

This removes the ambiguous “successful tool call but invalid final output” primary-result case from Milestone D.

24. Output contract, validation, and materialization

interface AgentWorkOutputContractV4 {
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

interface AgentWorkQuestionRouteV4 {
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
→ readiness reevaluation
→ fresh attempt if ready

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

readiness digest canonically covers at least definition digest, target, disposition, exact declared input refs and relevant source sequences/policy;

the same definition/target MUST NOT create a new queue admission when the accepted readiness identity is unchanged;

self-triggered materialization may re-enqueue only when at least one declared material input ref/version or relevant source sequence materially differs;

no-op materialization must not create a synthetic new version solely to trigger itself again;

audit output must expose causation chain sufficiently to diagnose a loop.

A richer generic root/depth loop-policy interface is deferred because the conservative identity rule is sufficient for the first slice and avoids premature policy vocabulary.

28. Queue identity

AgentWorkDefinition does not introduce a second queue key space independent of Workflow.

The bridge/idempotency identity must incorporate at least:

definition ID
+ definition version/digest
+ activation generation
+ exact resolved Workflow target identity/version digest
+ readiness digest

Technical retry of the same semantic work uses existing attempt/retry semantics rather than manufacturing a new semantic readiness identity.

29. Capability levels

To avoid making the first genericity gate depend on the hardest P8 execution behavior, v4 defines staged capability levels.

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

independent trigger/readiness/context/prompt/materializer;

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
selected tools: subset of P9-39 descriptors
context: adapter over existing P9-40/P8 context lifecycle
model: profile primary only
output: final-output-only closed requirement proposal/question
materializer: trusted requirement proposal/question materializer
question route: existing SDLC clarification mechanism through generic route binding

Critical provider-free path:

graph change
→ AgentWorkDefinition trigger/readiness
→ existing P9-37 target provider
→ existing Workflow queue
→ existing capability claim/lease
→ existing context bundle lifecycle
→ restricted fake session
→ normalized structured final output
→ trusted requirement proposal/question materialization
→ graph change
→ human answer where needed
→ graph change
→ automatic readiness reevaluation

No operator/manual target registration or queue insertion is allowed between those stages.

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

34. Phase 09 amendment precondition

The amendment becomes actionable only after P9-43 is proven under its existing step contract and final current-task dossier is committed.

If the current repository already shows that state when v4 is adopted, P9-44 may open immediately.

If not:

complete P9-43
→ preserve original evidence/status
→ commit final dossier
→ then open P9-44 amendment

Do not modify P9-43's objective, successor criteria, or proof obligations to make the amendment easier.

35. Atomic document/process migration at P9-44

P9-44 is not normal feature implementation.

It is an amendment gate that:

adopts/rejects this detailed design;

records AgentWorkDefinition as generic Workflow-core capability with Phase 09 as first adopter;

records the first-slice deferrals;

creates the compatibility matrix against P9-37–P9-43;

installs the stable normative design document path;

marks older design versions historical/superseded;

atomically renumbers all not-yet-completed Phase 09 future steps;

updates every predecessor/successor reference;

updates steps/README.md, execution protocol, planning, todo, audit matrix, test plan, use cases, decision registry and runtime-reuse registry;

updates central audit/manifest/process-checker references outside the phase directory where required;

corrects the Phase 8 aggregate exemption wording to the exact conditional-final-gate rule;

validates no obsolete active future step references remain except explicit historical mapping tables.

P9-44 makes no AgentWork runtime change.

It proves the schedule is internally consistent before P9-45 begins.

36. Revised Phase 09 AgentWorkDefinition tranche

v4 inserts ten rows before the existing Milestone D gate.

The implementation review's illustrative table had nine inserted rows, but it separately required structured-output transport to be proven before materializer routing. v4 honors that requirement by keeping those as separate rows.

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

v4 descriptor DTO/schema;

handler registry;

canonical digests;

module release binding;

exact profile/target-provider/tool/handler validation;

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

P9-49 — Readiness batch processor and exact existing target-provider/queue bridge

Deliver:

trigger filtering;

bounded readiness handler invocation;

source-change provenance;

omission handling;

fan-out limits/deduplication;

readiness digest;

conservative self-loop prevention;

exact target-provider resolution;

existing target registration/reconciliation;

idempotent queue admission/withdrawal;

atomic cursor/outcome/queue transaction.

No second queue or target system.

P9-50 — Bounded graph facade and existing Workflow context adapter

Deliver:

descriptor-enforced graph reader;

exact/one-hop/current-query bounds;

post-claim context handler;

semantic input refs/digest/selection sequence;

adapter into existing WorkflowContextService bundle lifecycle;

lease-before/after checks;

stale/blocked/unverifiable prevents model call;

no second durable context service.

P9-51 — Normalized structured final-output transport

Deliver:

AgentSessionFinalOutput contract;

native-schema or strict-json-text transport;

schema validation;

raw/output/schema digests;

model identity provenance;

invalid-output/provider-failed states;

fake provider proof;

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

readiness cannot write the queue directly;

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

self-trigger loops cannot progress on unchanged semantic readiness identity.

47. Persistence requirements

Generic core persistence is required for:

graph-change journal + sequence;

definition activation generation/state;

cursor high-water mark;

readiness outcomes/omissions/batch receipts;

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

active attempts prevent unsafe release removal; explicit disable modes produce durable disposition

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

Readiness provenance

source sequences/input refs exact; fan-out caps; omissions auditable

Loop control

unchanged semantic readiness identity cannot self-reenqueue

Target bridge

exact existing provider resolution; mismatch/stale/repository failure prevents queue admission

Queue

idempotent admission/withdrawal; no second queue

Graph access

undeclared types/predicates/depth denied

Context

existing WorkflowContextService retained; stale/blocked context prevents model call

Model

primary model only; fallback request rejected

Prompt

deterministic profile/core/definition/selected-tool ordering

Final output

normalized JSON-schema result; strict invalid-output behavior; no graph mutation in transport row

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

no obsolete future IDs remain outside explicit historical mapping tables;

aggregate exemption wording matches the conditional Phase 8 final-gate rule.

The migration is one scoped documentation/process commit or tightly ordered commit group whose final state is internally consistent before P9-45 opens.

51. New/updated Phase 09 decisions

The amendment should record decisions equivalent to:

P9-D20 — Descriptor-driven generic agent work

All new Phase 09 model-backed orchestration after the amendment uses AgentWorkDefinition unless a documented compatibility exception is approved.

P9-D21 — Descriptor/handler/core split

Static policy is canonical descriptor data; domain semantics are trusted module handlers; durable coordination remains generic Workflow mechanics.

P9-D22 — Graph-change-driven discovery

Normal work discovery is journal-driven. Agents do not enqueue themselves.

P9-D23 — Existing target-provider reuse

First migration binds exact existing WorkflowTargetProvider identities rather than replacing target resolution.

P9-D24 — Existing context-service reuse

WorkflowContextService remains the only durable context lifecycle; AgentWork semantic context is adapted into it.

P9-D25 — Primary model only

First-slice definitions use profile model index 0 only. Fallback is unsupported until separately designed.

P9-D26 — Restricted bootstrap

Only from-current-head and from-sequence are supported. scan-current is deferred.

P9-D27 — Final-output-only primary materialization

Primary AgentWork result uses normalized closed structured final output followed by trusted validation/materialization.

P9-D28 — Module releases drain safely

Exact handler release remains resident until active attempts drain or an operator durably fails/releases them. Historical artifact-store recovery is not claimed.

P9-D29 — Generic question routes

Definitions may return questions only through an exact trusted typed route with human-only response authority and journal reevaluation.

P9-D30 — No first-slice execution-policy registry

Existing profile/worker/queue/lease constraints remain authoritative.

P9-D31 — Milestone D capability boundary

L0–L2 are required for D; L3/L4 migration is follow-on compatibility work; L5 is outside Phase 09.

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

first slice can safely require resident-until-drained

need restart/resume after release removal

generic execution-policy registry

duplicates current policy areas without demonstrated vocabulary

multiple definitions require reusable missing policy

rich loop-root/depth policy

conservative readiness-identity rule sufficient initially

real workloads show legitimate multi-definition cycle complexity

repo-less Workflow targets

current target bridge is repository-scoped; broad contract change

personal/knowledge production use requires executionScope:none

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
→ readiness classification
→ existing target-provider resolution
→ existing queue
→ claim/lease
→ existing context lifecycle
→ selected profile/tools/primary model plan
→ fake session
→ normalized final structured output
→ trusted proposal/question materialization
→ graph change
→ human answer where needed
→ automatic reevaluation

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
readiness handler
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
target/readiness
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
resident-until-drained module releases
existing target provider
existing context service
L0–L2 capability requirement

These deliberate constraints make the first generic AgentWorkDefinition migration small enough to prove rigorously while preserving a clear path toward broader autonomous, asynchronous Vector work later.