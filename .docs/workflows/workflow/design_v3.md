> **Historical review artifact — superseded.** The adopted stable normative AgentWorkDefinition design is [`agent_work_definition_detailed_design.md`](./agent_work_definition_detailed_design.md). This artifact remains preserved for review history and does not define the active Phase 09 schedule.

# AgentWorkDefinition — Detailed Design

**Status:** Proposed Phase 09 architecture amendment
**Target location:** `.docs/workflows/workflow/agent_work_definition_detailed_design.md`
**Supersedes for normative AgentWorkDefinition design:** `.docs/workflows/workflow/design_v2.md`
**Phase 09 baseline:** P9-01 through P9-43 are treated as completed predecessor capability.
**Primary goal:** Make agentic work a generic, declarative, module-provided capability rather than a sequence of role-specific Workflow integrations.

---

## 1. Executive summary

Vector needs a common abstraction for agent work.

A domain module should be able to declare:

* what graph changes may make a class of work relevant;
* what exact domain record becomes the target;
* how readiness is evaluated;
* which role/profile governs the agent;
* which model-selection policy is permitted;
* which tools may be exposed;
* what repository/workspace posture is required;
* what bounded graph context may be retrieved;
* how the task prompt is rendered;
* what structured output is allowed;
* which trusted validator/materializer interprets that output;
* how questions are routed to humans;
* what freshness rules apply;
* what execution/retry/concurrency policy is requested.

Core Workflow should remain responsible for:

* durable change ordering;
* definition registration;
* activation state;
* readiness cursors;
* queue projection;
* deduplication;
* claims;
* leases;
* retries;
* attempts;
* worker capability matching;
* manifest construction;
* provider/model invocation;
* host tool binding;
* provenance;
* audit;
* persistence.

The abstraction is named `AgentWorkDefinition`.

The long-term execution loop becomes:

```text
domain graph mutation
        ↓
core graph-change journal
        ↓
declarative trigger filtering
        ↓
AgentWorkDefinition readiness handler
        ↓
exact work target becomes ready
        ↓
existing Workflow queue
        ↓
claim + lease
        ↓
bounded post-claim context
        ↓
profile + model policy + admitted tools
        ↓
agent attempt
        ↓
bounded structured result / typed tool calls
        ↓
trusted validation + materialization
        ↓
domain graph mutation
        ↓
journal
        ↓
other AgentWorkDefinitions become ready
```

Human questions use the same loop:

```text
agent result: question
        ↓
trusted clarification materializer
        ↓
human inbox
        ↓
human answer
        ↓
exact graph successor/change
        ↓
journal
        ↓
readiness reevaluation
        ↓
work resumes
```

No scheduler needs to understand what a requirement author, architect, tester, implementor, researcher, calendar assistant, or reviewer means.

Those concepts belong to modules.

---

# 2. Goals

The design MUST support the following.

### 2.1 Declarative work classes

A module can add, replace, improve, disable, or remove a class of agent work without adding role-specific branches to Workflow core.

### 2.2 Versioned behavior

A definition is immutable once admitted.

Changing readiness, context policy, prompting, tools, output shape, materialization, or other semantic behavior produces a new definition version and/or module release.

Existing queue entries and attempts remain pinned to the old identity.

### 2.3 Generic asynchronous progression

Graph changes, rather than imperative agent-directed scheduling, drive work discovery.

Newly materialized records can make additional work ready without a human manually registering targets.

### 2.4 Safe agent authority

Agents receive only:

* the exact target;
* bounded context;
* an exact role profile;
* an exact model selected from that profile;
* a selected subset of trusted tools;
* a closed output contract.

They do not receive:

* database connections;
* Workflow transactions;
* queue mutation APIs;
* lease mutation APIs;
* generic record creation;
* generic relationship creation;
* arbitrary `MutationPlan`;
* credentials;
* unrestricted shell authority;
* ambient host authority.

### 2.5 Reuse existing Workflow machinery

`AgentWorkDefinition` MUST NOT create:

* a second scheduler;
* a second queue;
* a second lease model;
* a second attempt model;
* a second worker protocol;
* a second agent runner.

It is an integration layer over existing Workflow execution machinery.

### 2.6 Domain neutrality

The same core mechanism must support at least:

* SDLC requirement authoring;
* architecture proposal;
* test planning;
* decomposition;
* implementation;
* review;
* a synthetic non-SDLC fixture.

Future modules may use it for research, knowledge maintenance, personal automation, or other bounded work.

---

# 3. Non-goals

Phase 09 does not need to solve:

* arbitrary external MCP admission;
* unrestricted shell execution;
* generic third-party side effects;
* payment/purchase/booking authority;
* a universal workflow DSL;
* semantic/vector retrieval as an implicit context source;
* exactly-once external effects;
* cross-repository implementation;
* autonomous acceptance of human-policy decisions;
* general cloud deployment;
* dynamic code downloaded from untrusted module sources.

The first implementation should remain narrow enough to audit thoroughly.

---

# 4. Architectural principle

An `AgentWorkDefinition` is **trusted declarative policy plus references to trusted handlers**.

It is not an arbitrary object containing runtime closures.

This distinction is important.

The earlier proposal allows fields such as:

```ts
readiness.evaluate(...)
findContext(...)
systemPrompt(...)
prompt(...)
validateProposal(...)
```

directly on the definition.

That is usable as a trusted module API, but it weakens the goal of making definitions inspectable, canonical, independently versionable policy.

The revised design separates:

```text
AgentWorkDefinitionDescriptor
        +
AgentWorkHandlerRegistry
```

The descriptor is canonical data.

Handlers are trusted module code addressed by stable IDs.

---

# 5. Core definition contract

Conceptually:

```ts
interface AgentWorkDefinitionDescriptor {
  readonly definitionApiVersion: 2;

  readonly definitionId: string;
  readonly definitionVersion: string;

  readonly moduleId: string;
  readonly moduleVersion: string;

  readonly descriptorDigest: `sha256:${string}`;

  readonly profile: {
    readonly profileId: string;
    readonly declarationVersion: number;
  };

  readonly executionPolicy: {
    readonly policyId: string;
    readonly policyVersion: number;
  };

  readonly modelSelection: {
    readonly mode:
      | 'profile-primary'
      | 'profile-ordered-fallback';

    readonly allowedModelIndexes: readonly number[];
  };

  readonly triggers: AgentWorkTriggerPolicy;

  readonly targets: AgentWorkTargetPolicy;

  readonly graphAccess: AgentWorkGraphAccessPolicy;

  readonly toolOperationIds: readonly string[];

  readonly workspace: AgentWorkspaceRequirement;

  readonly freshness: AgentWorkFreshnessPolicy;

  readonly bounds: AgentWorkBounds;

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

  readonly output: AgentWorkOutputContract;

  readonly questionRoute?: AgentWorkQuestionRoute;
}
```

`definitionId` should not encode the version.

Prefer:

```text
definitionId = sdlc.requirement-author
definitionVersion = 1.0.0
```

rather than simultaneously encoding `@1` in the ID and also carrying a semantic version.

`definitionApiVersion` versions the core contract itself.

---

# 6. Trusted handler registry

A verified module may contribute handlers:

```ts
interface AgentWorkHandlers {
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
}
```

The definition references these handlers by ID.

Example:

```text
definition:
  sdlc.requirement-author

readinessHandler:
  sdlc.requirement-author.readiness.v1

contextHandler:
  sdlc.requirement-author.context.v1

taskPromptRenderer:
  sdlc.requirement-author.prompt.v1

proposalValidator:
  sdlc.requirement-author.validate.v1

materializer:
  sdlc.requirement-author.materialize.v1
```

Core verifies that referenced handlers exist in an admitted trusted module release.

The descriptor digest covers the handler IDs.

The exact module version/release identity pins the actual handler implementation.

A later module release cannot silently change behavior for already queued/running work.

---

# 7. Module contribution contract

`VdbDomainModule` gains generic contributions approximately equivalent to:

```ts
interface VdbDomainModule {
  // existing contributions ...

  readonly workflowProfileDefinitions?:
    readonly WorkflowProfileDefinition[];

  readonly agentToolDefinitions?:
    readonly AgentToolDefinition[];

  readonly agentWorkDefinitions?:
    readonly AgentWorkDefinitionDescriptor[];

  readonly agentWorkHandlers?:
    AgentWorkHandlers;
}
```

Admission is atomic.

If one definition is malformed, references missing handlers, violates bounds, requests unauthorized tools, references an incompatible profile, or has an invalid digest, the applicable module contribution must fail closed before registry publication.

Modules never receive queue/storage transaction handles through this interface.

---

# 8. Declarative trigger policy

Definitions should not receive every graph change indiscriminately.

They declare a coarse trigger policy that core can apply cheaply before semantic readiness evaluation.

Example:

```ts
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
```

A requirement author might declare interest in:

```text
feature
requirement
planning-issue
clarification-request
repository-binding
```

and applicable relationships.

An implementation definition might declare interest in:

```text
planned-commit
execution-package
design-brief
review
execution-result
```

Trigger matching is only a first-stage filter.

It does not determine readiness.

The trusted readiness handler still interprets domain semantics.

---

# 9. Target declaration

The definition declares what it may target:

```ts
interface AgentWorkTargetPolicy {
  readonly logicalTypes: readonly string[];
  readonly requireExactVersion: true;
  readonly maxTargetsPerChange: number;
}
```

A handler may not return targets outside the declaration.

Every work target is an exact qualified record-version reference.

The same domain target may independently be targeted by several definitions.

For example:

```text
requirement@v4
 ├── requirement-summary
 ├── consistency-review
 └── requirement-author
```

Those are distinct work classes and therefore distinct queue identities.

---

# 10. Graph-access declaration

The bounded graph reader needs declarative authority.

A definition therefore declares:

```ts
interface AgentWorkGraphAccessPolicy {
  readonly exactLogicalTypes: readonly string[];

  readonly incomingPredicates: readonly string[];

  readonly outgoingPredicates: readonly string[];

  readonly currentQueryLogicalTypes: readonly string[];

  readonly maxTraversalDepth: number;
}
```

The graph reader enforces this declaration in addition to runtime budgets.

A handler cannot expand its graph-reading authority simply by calling another method.

The first implementation should permit:

* exact record reads;
* one-hop incoming relationships;
* one-hop outgoing relationships;
* narrowly typed current-record queries.

Broad semantic retrieval remains separately governed future work.

---

# 11. Bounds

Every definition carries static resource bounds.

Example:

```ts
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
```

Core enforces these limits independently of trusted handler intent.

This prevents accidental fan-out explosions.

One graph change must not be able to produce unbounded queue work.

---

# 12. Durable graph-change journal

Agent work discovery is driven by a core-owned durable graph-change journal.

Each committed semantic graph change receives a monotonic sequence within its namespace.

Conceptually:

```ts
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
}
```

Payloads should not be duplicated into the journal.

The journal carries references.

Definitions retrieve permitted payloads through the graph facade.

## 12.1 Atomicity

A graph mutation and its journal entries MUST commit atomically.

There must never be a state where:

```text
domain mutation committed
journal entry lost
```

or:

```text
journal says mutation exists
domain mutation rolled back
```

The implementation must cover record creation/version creation and relationship create/retire paths, including generic mutation plans.

This is a generic core persistence capability.

Modules must not ship private journal tables or migrations.

---

# 13. Journal retention

Phase 09 may retain journal history indefinitely.

Future compaction is allowed only when core can prove no active activation/cursor/audit requirement needs older sequences.

A cursor cannot be advanced merely to permit compaction.

Paused or failed definitions require explicit retention treatment.

Silent event loss is prohibited.

---

# 14. Definition activation

Being loaded and being active are different states.

A verified definition can exist in the registry without consuming work.

Activation is namespace-scoped operational state.

Conceptually:

```ts
interface AgentWorkDefinitionActivation {
  readonly definitionId: string;
  readonly definitionVersion: string;
  readonly descriptorDigest: string;

  readonly moduleId: string;
  readonly moduleVersion: string;

  readonly namespace: string;

  readonly activationGeneration: number;

  readonly bootstrapPolicy:
    | 'from-current-head'
    | 'from-sequence'
    | 'scan-current';

  readonly state:
    | 'active'
    | 'paused'
    | 'failed'
    | 'disabled';
}
```

The cursor identity includes the activation generation.

This avoids ambiguous behavior when a definition is:

```text
enabled
disabled
graph changes
re-enabled
```

A new activation can intentionally:

* ignore historical changes and begin at current head;
* replay from an explicit sequence;
* perform a bounded current-state bootstrap.

It must never silently choose.

---

# 15. Definition upgrades and rollback

A definition version is immutable.

Changing semantics means introducing a new version.

Activation does not silently migrate from:

```text
definition 1.0.0
```

to:

```text
definition 2.0.0
```

A new activation generation is created.

The activation explicitly chooses bootstrap/replay behavior.

Rolling back to an older definition is also a new activation generation.

Historical attempts remain pinned to their original:

* definition ID/version/digest;
* module release;
* profile version;
* selected model;
* selected tools;
* context digest.

---

# 16. Definition removal

Removing a definition from a later module version does not delete historical identity.

Core retains enough immutable descriptor identity/provenance to interpret historical attempts.

A removed definition:

* cannot create new activations;
* cannot receive new queue work;
* cannot silently retarget queued work to another definition.

Existing attempts may complete only while their exact trusted module/handler implementation remains available and their lease/manifest remains valid.

If the exact implementation disappears before materialization, the attempt fails safely.

---

# 17. Cursor

Each activation has a durable high-water mark:

```ts
interface AgentWorkCursor {
  readonly definitionId: string;
  readonly definitionVersion: string;
  readonly descriptorDigest: string;

  readonly namespace: string;
  readonly activationGeneration: number;

  readonly committedHighWaterMark: bigint;

  readonly state:
    | 'active'
    | 'paused'
    | 'failed';

  readonly updatedAt: string;
}
```

A timestamp is not an ordering mechanism.

The sequence is authoritative.

Concurrent processors must use CAS or equivalent scoped locking so overlapping journal ranges cannot both commit.

---

# 18. Readiness processing

Core reads a bounded contiguous journal interval.

It first applies declarative trigger filtering.

If nothing in the interval matches, it may advance the cursor with a receipt showing zero relevant changes.

If changes match, core invokes the trusted readiness handler.

Conceptually:

```ts
interface AgentWorkReadinessOutcome {
  readonly target: QualifiedRecordVersionRef;

  readonly disposition:
    | 'enqueue'
    | 'not-ready'
    | 'irrelevant'
    | 'blocked'
    | 'stale';

  readonly inputRefs:
    readonly QualifiedRecordVersionRef[];

  readonly readinessDigest:
    `sha256:${string}`;

  readonly reasonCode?: string;

  readonly priority?: number;
}
```

The handler cannot write the queue.

Core validates outcomes.

---

# 19. Readiness transaction

For one contiguous batch, core commits atomically:

```text
readiness projection changes
+
target registration/refresh
+
eligible queue admission/removal
+
definition cursor advancement
+
batch receipt
```

A failure before commit leaves the cursor before that interval.

No change is silently skipped.

Retry is bounded and auditable.

Persistent processing failure can place the activation into `failed` or `paused`, but that transition itself is durable and operator-visible.

---

# 20. Workflow target and queue bridge

`AgentWorkDefinition` does not create another queue.

Core adapts an `enqueue` result into the existing Workflow target/queue machinery.

The domain record remains the target.

No duplicate semantic “agent work record” is required merely for scheduling.

A queue identity includes at least:

```text
definition ID
definition version
definition digest
activation generation
exact target
readiness digest
```

Changing:

* target version;
* definition version;
* relevant inputs;
* readiness policy;

produces a different traceable readiness identity.

Repeated processing of the same semantic state is idempotent.

---

# 21. Currentness and stale queue work

A definition declares freshness policy:

```ts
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
```

Core applies these checks.

A new graph version does not automatically mean every historical job must die.

Example:

A summary of `requirement@v4` may validly finish as a historical summary after `v5` exists.

An implementation attempt against a planned commit may instead require current/rebased state.

The definition declares that distinction.

---

# 22. Claim and context lifecycle

Context is constructed only after:

* queue admission;
* worker claim;
* valid lease;
* exact definition/profile resolution.

The context handler receives:

* exact target;
* bounded graph reader.

It does not receive:

* raw SQL;
* DB handles;
* queue API;
* lease mutation authority;
* credentials.

Result:

```ts
type AgentWorkContextResult =
  | {
      status: 'ready';
      context: AgentWorkPromptContext;
    }
  | {
      status: 'blocked' | 'stale' | 'unverifiable';
      reasonCode: string;
      inputRefs: readonly QualifiedRecordVersionRef[];
    };
```

No model call occurs for blocked/stale/unverifiable context.

---

# 23. Context provenance

Prompt context contains:

```ts
interface AgentWorkPromptContext {
  readonly target: QualifiedRecordVersionRef;

  readonly inputRefs:
    readonly QualifiedRecordVersionRef[];

  readonly inputDigest:
    `sha256:${string}`;

  readonly selectionSequence: bigint;

  readonly facts:
    Readonly<Record<string, unknown>>;
}
```

`selectionSequence` records the graph-journal head against which context selection occurred.

It does not replace exact refs.

The attempt persists:

* input refs;
* input digest;
* selection sequence;
* context policy/handler identity;
* safe prompt digests.

Full private context need not be persisted unless privacy policy permits it.

---

# 24. Profiles

A Workflow profile remains a reusable role-wide execution policy.

It owns:

* role identity;
* capability ceiling;
* allowed tool operation IDs;
* model chain;
* generic role instructions;
* filesystem posture;
* network posture;
* output-family compatibility;
* runner constraints.

A definition binds an exact profile/version.

The profile does not mention optional tool names in its static prompt.

It says, conceptually:

```text
Use only tools admitted to this attempt.
Do not claim authority or effects not confirmed by host results.
```

This lets many work definitions share one role profile safely.

---

# 25. Model selection

The profile owns the model chain.

A definition cannot name a provider/model outside it.

The definition may narrow the profile using:

```text
profile-primary
profile-ordered-fallback
```

plus allowed model indexes.

Core selects the actual model.

The attempt manifest pins:

* provider;
* model;
* profile version;
* selection policy.

A model fallback never broadens authority.

---

# 26. Execution policy

Operational behavior should be referenced through a named core policy rather than embedded as arbitrary scheduler logic.

A definition binds:

```text
executionPolicy:
  agent.background-standard@1
```

or similar.

The referenced policy may govern:

* retry class;
* backoff;
* timeout;
* concurrency class;
* maximum attempts;
* priority bounds;
* cost/token ceilings;
* worker capability requirements.

Definitions may request only admitted policies.

Core remains the scheduling authority.

---

# 27. Tool admission

A definition declares a static set of operation IDs it may need.

Actual attempt tools are the intersection of:

```text
definition requests tool
AND
exact profile permits tool
AND
trusted descriptor exists
AND
descriptor binds exact profile/version
AND
worker capabilities satisfy descriptor
AND
workspace posture permits it
AND
network posture permits it
AND
attempt/target/context/session/lease scope can be bound
```

Only that selected set is shown to the model.

No hidden/built-in tool should appear merely because the provider supports it.

---

# 28. Prompt composition

Prompt composition is deterministic.

## System prompt

Order:

```text
1. exact profile static role instructions
2. core non-bypassable attempt/safety/authority instructions
3. definition static work-specific system instructions
4. selected tool instruction fragments, canonical operation-ID order
```

## Task prompt

Order:

```text
5. trusted taskPromptRenderer(context)
6. core-rendered structured output contract
```

The task prompt renderer receives already-selected prompt context.

It does not receive graph/storage access.

Tool-specific instructions are never placed in the profile or definition static text unless the tool is guaranteed for every valid attempt.

---

# 29. Workspace policy

Definitions declare:

```ts
interface AgentWorkspaceRequirement {
  readonly mode:
    | 'none'
    | 'read-only-repository'
    | 'isolated-writable-worktree';

  readonly networkPolicy:
    | 'none'
    | 'allowlisted';

  readonly maxRepositories: number;
}
```

Phase 09 SHOULD support `isolated-writable-worktree`.

That is necessary to generalize existing P8 implementation-agent behavior.

Writable workspaces do not imply authoritative graph mutation.

File modifications remain host-observed candidate changes.

Tests/results/evidence remain host-owned observations.

---

# 30. Output contract

Final output is closed and schema-bound.

Conceptually:

```ts
interface AgentWorkOutputContract {
  readonly outputContractId: string;

  readonly resultSchema:
    Readonly<Record<string, unknown>>;

  readonly allowedOutcomeKinds: readonly (
    | 'proposal'
    | 'finding'
    | 'recommendation'
    | 'question'
    | 'candidate-change'
    | 'blocked'
    | 'no-op'
  )[];

  readonly materializationMode:
    | 'final-output-only'
    | 'typed-tool-and-final-output';
}
```

Agent output is not a mutation plan.

It is untrusted structured input to trusted code.

---

# 31. Materializer binding

Materialization must be explicit.

A definition binds a trusted `materializerId`.

There must be no hidden routing such as:

```text
if outputContractId == X:
    call some implicitly-known service
```

The materializer:

* verifies exact attempt provenance;
* verifies output schema;
* verifies definition/profile identity;
* verifies target/currentness;
* verifies cited source refs;
* applies domain validation;
* maps allowed effects to generic mutation services;
* uses CAS where required;
* returns changed exact refs and a materialization receipt.

It receives no unrestricted transaction/database API.

---

# 32. Generic graph mutation is forbidden

There is no generic agent tool equivalent to:

```text
createRecord(anyJson)
createRelationship(anyJson)
executeMutationPlan(anyJson)
```

A trusted materializer may use the generic mutation facade internally because trusted domain code translates one specific validated result into bounded semantic operations.

Interactive mutating tools must be narrow and typed.

Examples:

```text
submitClarificationQuestion
saveDraftCalendarEvent
proposeRequirementFinding
```

not:

```text
mutateGraph
```

---

# 33. Question routing

A definition may return `question` only if it declares a question route.

Example:

```ts
interface AgentWorkQuestionRoute {
  readonly materializerId:
    'workflow.clarification-request.v1';

  readonly resumePolicy:
    'journal-reevaluate';

  readonly requiresHumanAuthority: true;
}
```

The route materializes the approved clarification record.

The agent attempt ends.

It does not hold a worker or lease open while waiting for a human.

The target becomes non-ready/waiting according to domain semantics.

Human answer:

```text
creates exact successor/change
        ↓
journal
        ↓
definition readiness executes again
        ↓
work may become ready
```

This is the preferred asynchronous human-in-the-loop model.

---

# 34. Technical retry versus semantic revision

These remain distinct.

Technical retry:

```text
provider timeout
worker crash
lease expiration
tool transport failure
```

Semantic revision:

```text
valid model response
        ↓
trusted validator rejects proposal
        ↓
new revision/finding workflow
```

A rejected proposal is not disguised as a provider failure.

A provider retry is not a new semantic revision.

---

# 35. Human authority

Definitions cannot manufacture authority.

A definition may:

* propose;
* analyze;
* draft;
* identify questions;
* identify blockers;
* edit an isolated workspace when explicitly allowed.

A definition does not automatically gain authority to:

* answer human questions;
* accept risk;
* approve architecture;
* finalize requirements;
* mark tests as passed;
* accept implementation;
* merge;
* deploy;
* create external commitments.

Those authorities remain governed by domain policy.

---

# 36. Review roles

Review is another AgentWorkDefinition.

A reviewer definition can target:

* a proposal;
* candidate change;
* execution result;
* review packet.

Policy can require:

* different attempt;
* different worker;
* different profile;
* different model family.

Self-review prohibitions should be validated from persisted attempt provenance.

The reviewer produces findings/proposals.

It does not silently become acceptance authority.

---

# 37. Implementation roles

An implementation AgentWorkDefinition should reuse existing P8 machinery.

Example conceptual definition:

```text
definition:
  sdlc.planned-commit-implementation

trigger:
  current planned commit/readiness changes

target:
  exact planned-commit version

profile:
  restricted implementor

workspace:
  isolated-writable-worktree

tools:
  bounded workspace/code/test operations

freshness:
  rebase/currentness checks at claim/context/materialization

output:
  candidate-change | blocked

evidence:
  host-observed only
```

The model edits the isolated workspace.

The host observes:

* actual filesystem changes;
* actual commands;
* actual tests;
* actual Git state.

The model's statement that something passed is not evidence.

---

# 38. Materialization feedback

Every successful materialization produces domain graph changes.

Those changes enter the journal.

This is the critical closed-loop property.

Example:

```text
requirement author
  ↓
new requirement version
  ↓
journal
  ↓
architecture definition ready

architecture materializer
  ↓
architecture decision proposal/finalization
  ↓
journal
  ↓
design definition ready

test planner
  ↓
test cases
  ↓
journal
  ↓
scoped work ready

decomposer
  ↓
planned commits
  ↓
journal
  ↓
implementation ready

implementation
  ↓
execution results/candidate
  ↓
journal
  ↓
review ready

review/accepted result
  ↓
graph changes
  ↓
journal
  ↓
next dependent work ready
```

No agent calls “schedule next job.”

The graph state causes next work to become ready.

---

# 39. Unexpected prerequisite discovery

The generalized loop must support real implementation discoveries.

Example:

```text
planned commit A
  ↓
implementation discovers missing prerequisite B
  ↓
bounded finding/proposal
  ↓
trusted materializer creates required work
  ↓
A becomes blocked/stale/not-ready
  ↓
journal
  ↓
planning/design/test definitions process B
  ↓
B planned/implemented/tested
  ↓
journal
  ↓
successor/current A reevaluates
  ↓
A resumes automatically
```

No model receives generic authority to create arbitrary work.

The exact materializer decides whether the proposal constitutes:

* in-scope implementation detail;
* corrective work;
* clarification;
* separate prerequisite work;
* human decision requirement.

---

# 40. Definition inspection and operator control

Definitions should be visible operationally.

The public command surface should eventually allow an operator to inspect:

* admitted definitions;
* descriptor versions/digests;
* active namespace activations;
* profile binding;
* handler IDs;
* trigger policy;
* graph-access policy;
* tools;
* workspace posture;
* cursor;
* latest batch receipts;
* readiness outcomes;
* queue entries attributable to a definition;
* pause/failure state.

Activation/pause/resume operations must be audited.

Exact CLI spelling should follow repository conventions rather than being invented in this design.

---

# 41. Persistence requirements

Core needs durable generic persistence for:

* admitted descriptor identity/version/digest;
* activation generation and state;
* graph-change sequence/journal;
* cursor;
* readiness projections;
* batch receipts;
* queue idempotency identity;
* existing target/queue/lease/attempt state;
* selected definition/profile/model/tool identities;
* context refs/digest/selection sequence;
* prompt digests;
* structured output digest;
* materialization receipt;
* changed refs;
* materialization journal sequence.

This persistence is core-owned.

A domain module contributes no private PostgreSQL DDL.

If schema changes are required, they are generic core migrations usable by all modules.

---

# 42. Security properties

The design must preserve these properties:

1. Definitions are admitted only from verified trusted modules.
2. Descriptors are immutable and digest-covered.
3. Handler identity is explicit.
4. Graph access is declared and bounded.
5. Tools are declared and intersected with profile/worker/workspace authority.
6. Model provider selection cannot widen profile policy.
7. Context is exact, bounded, and provenance-backed.
8. Queue/lease state is core-owned.
9. Agents cannot write generic graph mutations.
10. Materializers are trusted and bounded.
11. Human authority remains separate.
12. Workspace changes are not automatically evidence.
13. Secrets/tokens/executor closures never enter prompts or persisted public audit data.
14. Stale inputs fail closed where currentness is required.
15. Module unload/version replacement cannot silently change in-flight semantics.

---

# 43. Genericity proof

Phase 09 should not prove genericity solely using SDLC.

A synthetic trusted fixture module should register a definition such as:

```text
knowledge.topic-brief
```

with:

* no repository;
* no tools;
* no SDLC logical types;
* its own profile;
* its own readiness/context handlers;
* closed output;
* trusted materializer.

The fixture proves that core contains no:

```text
if module == 'sdlc'
```

branch required for AgentWorkDefinition scheduling.

The fixture need not become a production module.

---

# 44. Initial SDLC definition families

Phase 09 should exercise at least these families:

```text
sdlc.requirement-author
sdlc.architecture-proposer
sdlc.test-planner
sdlc.scoped-work-decomposer
sdlc.planned-commit-implementation
sdlc.review
```

Not every definition requires unique profiles.

Profiles describe reusable roles.

Definitions describe particular work classes.

For example, several architecture/design definitions may share an architecture profile while selecting different tools/context/output contracts.

---

# 45. Relationship to P9-37 through P9-43

P9-37 through P9-43 are not discarded.

They provide the proven reference behavior that the generalized system must preserve.

## P9-37

Repository-bound Workflow target/readiness behavior remains evidence for:

* exact target identity;
* repository/branch binding;
* fail-closed readiness;
* queue semantics.

The generic AgentWorkDefinition bridge eventually becomes the preferred registration/readiness path for agent work.

The P9-37 provider should not be silently deleted.

It should remain as:

* compatibility/reference implementation;
* regression evidence;
* migration source.

## P9-38

The requirement-author profile is directly reusable.

AgentWorkDefinition binds it rather than replacing it.

## P9-39

Trusted planning tool descriptors are directly reusable.

Definitions select a subset.

Tool descriptors remain independent reusable module contributions.

## P9-40

The P8 trust-path session composition remains the runner/session authority.

AgentWorkDefinition feeds it a fully resolved attempt plan.

It does not create another session path.

## P9-41

Fake-provider requirement proposal behavior becomes the provider-free reference fixture for the migrated definition.

## P9-42

Authority-negative controls remain mandatory.

The generic abstraction must not weaken any negative.

## P9-43

The progressive requirement-discovery loop becomes an acceptance test for the migrated requirement-author definition:

```text
proposal
→ issue/question when necessary
→ human answer
→ exact successor
→ readiness reevaluation
→ finalized current requirement
```

The migrated path must reproduce this behavior without hand-registering the next piece of work.

---

# 46. Phase 09 planning amendment

Phase 09 should change direction **now**, before implementing additional one-off agent roles.

P9-01 through P9-43 remain historically complete.

Do not renumber or rewrite them.

The existing future P9-44 through P9-70 sequence should be renumbered because those steps have not yet been implemented.

Insert eight new implementation steps before the Milestone D promotion gate.

The existing P9-44 gate becomes P9-52.

All existing future steps shift by `+8`.

The final Phase 09 gate therefore becomes P9-78.

---

# 47. Revised Milestone D

Milestone D expands from:

```text
repository binding + trusted requirement agent
```

to:

```text
repository binding
+
trusted requirement-agent baseline
+
generic AgentWorkDefinition substrate
+
requirement-author migration onto generic substrate
```

New range:

```text
P9-36–P9-52
```

P9-36–P9-43 remain completed predecessor work.

P9-44–P9-51 implement the generalized substrate and migrate requirement-author.

P9-52 becomes the revised live promotion gate.

---

# 48. New P9-44 — AgentWorkDefinition decisions and compatibility contract

Purpose:

Adopt this design as the Phase 09 generic agent-work contract.

Must close:

* descriptor/handler split;
* trigger semantics;
* graph access declarations;
* model/profile authority;
* execution policy reference;
* materializer identity;
* question route;
* activation generation;
* bootstrap policy;
* journal ownership;
* queue reuse;
* P9-37–P9-43 compatibility expectations.

Artifacts:

* Workflow detailed design;
* Phase 09 decisions;
* runtime reuse registry;
* planning/todo/audit-matrix updates.

Non-goal:

No queue/session rewrite.

---

# 49. New P9-45 — Definition/handler registry and module admission

Implement:

* descriptor DTO/schema;
* canonical descriptor digest;
* handler registries;
* `VdbDomainModule` contributions;
* static trigger/target/graph-access/bound validation;
* exact profile binding validation;
* tool subset validation;
* execution-policy validation;
* output/materializer/question-route validation;
* duplicate/foreign/malformed rejection;
* registry inspection.

Include a synthetic non-SDLC module fixture proving core genericity.

This step is also the new **10-step cadence full-audit checkpoint** following P9-35.

Before continuing from P9-45, run the required full:

```text
npm run audit:log-all
```

under the repository's existing aggregate acceptance rules.

---

# 50. New P9-46 — Core graph-change journal and definition activation/cursor

Implement:

* monotonic namespace change sequence;
* atomic record/relationship journaling;
* activation generation;
* bootstrap policies;
* persistent cursor;
* CAS/scoped concurrency;
* failure receipt;
* pause/failure state;
* replay/current-head/current-scan behavior.

Prove:

* no mutation without journal entry;
* no journal entry for rolled-back mutation;
* no skipped failed batch;
* concurrent processors cannot overlap;
* activation restart behavior is explicit.

---

# 51. New P9-47 — Readiness processor and existing Workflow queue bridge

Implement:

* trigger filtering;
* bounded readiness handler invocation;
* outcome validation;
* readiness digests;
* projection persistence;
* generic Workflow target registration bridge;
* idempotent queue admission;
* queue withdrawal/stale behavior;
* cursor/outcome/queue atomic transaction.

Prove:

```text
graph change
→ definition readiness
→ existing queue
```

without manual target registration.

No second scheduler is permitted.

---

# 52. New P9-48 — Bounded graph reader, post-claim context, and freshness

Implement:

* declared graph-access enforcement;
* exact reads;
* one-hop relationship reads;
* bounded current queries;
* context budgets;
* post-claim context handler;
* exact input refs/digest;
* selection sequence;
* claim/context/materialization freshness checks.

Prove that blocked/stale/unverifiable context prevents model invocation.

---

# 53. New P9-49 — Prompt, model, tool, execution-policy, and manifest planner

Implement:

* exact profile resolution;
* model-chain narrowing;
* selected model pinning;
* execution-policy resolution;
* tool intersection;
* descriptor prompt fragments;
* deterministic prompt composition;
* prompt digests;
* extended attempt manifest.

Reuse P8 session/runner machinery.

No new agent runtime.

---

# 54. New P9-50 — Structured output, validation, materialization, question route, and graph feedback

Implement:

* closed final-output parsing;
* proposal validator routing;
* exact materializer routing;
* freshness recheck;
* bounded generic mutation facade;
* materialization receipt;
* changed exact refs;
* journal feedback;
* question materialization;
* asynchronous human answer/re-evaluation path;
* idempotent duplicate output handling.

Prove that a model cannot directly create arbitrary records/relationships.

---

# 55. New P9-51 — Requirement-author migration onto AgentWorkDefinition

Declare:

```text
sdlc.requirement-author
```

using the completed:

* P9-38 profile;
* P9-39 tools;
* P9-40 restricted session;
* P9-41 proposal path;
* P9-42 negative authorities;
* P9-43 progressive requirement loop.

Migrate readiness/context/prompt/output orchestration to the new definition.

Do not delete the old P9-37–P9-43 evidence.

Prove behavioral compatibility.

Critical acceptance path:

```text
graph change
→ AgentWorkDefinition readiness
→ queue
→ claim
→ context
→ fake requirement author
→ proposal/question
→ trusted materialization
→ graph change
→ reevaluation
```

No operator/manual target-registration action is allowed between those stages.

---

# 56. Revised P9-52 — Milestone D promotion gate

The old P9-44 gate becomes P9-52.

It now requires fresh proof for both:

1. the completed P9-36–P9-43 baseline;
2. the P9-44–P9-51 generic migration.

Provider-free gate must prove:

* definition admission;
* synthetic non-SDLC portability;
* journal atomicity;
* cursor correctness;
* queue bridge;
* bounded graph context;
* prompt/tool/model determinism;
* output/materialization;
* human-question route;
* requirement-author compatibility;
* authority negatives.

Live gate must prove a real requirement-author invocation through the AgentWorkDefinition path.

The gate still requires a fresh:

```text
npm run audit:log-all
```

and its separate live aggregate under the established Phase 09 policy.

---

# 57. Future-step renumbering

Existing unimplemented steps shift by eight.

| Existing step | Revised step |
| ------------- | ------------ |
| P9-44         | P9-52        |
| P9-45         | P9-53        |
| P9-46         | P9-54        |
| P9-47         | P9-55        |
| P9-48         | P9-56        |
| P9-49         | P9-57        |
| P9-50         | P9-58        |
| P9-51         | P9-59        |
| P9-52         | P9-60        |
| P9-53         | P9-61        |
| P9-54         | P9-62        |
| P9-55         | P9-63        |
| P9-56         | P9-64        |
| P9-57         | P9-65        |
| P9-58         | P9-66        |
| P9-59         | P9-67        |
| P9-60         | P9-68        |
| P9-61         | P9-69        |
| P9-62         | P9-70        |
| P9-63         | P9-71        |
| P9-64         | P9-72        |
| P9-65         | P9-73        |
| P9-66         | P9-74        |
| P9-67         | P9-75        |
| P9-68         | P9-76        |
| P9-69         | P9-77        |
| P9-70         | P9-78        |

---

# 58. Revised milestone ranges

The resulting milestone structure becomes:

| Milestone | Revised range | Scope                                                                                                                |
| --------- | ------------- | -------------------------------------------------------------------------------------------------------------------- |
| D         | P9-36–P9-52   | repository binding + baseline requirement agent + generic AgentWorkDefinition substrate + migrated requirement agent |
| E         | P9-53–P9-65   | architecture + product/system design                                                                                 |
| F         | P9-66–P9-74   | test strategy + P7 scoped-work handoff                                                                               |
| G         | P9-75–P9-78   | planned-commit decomposition + P6/P8 implementation/review + final end-to-end gate                                   |

Live gates become:

```text
P9-52
P9-65
P9-74
P9-78
```

---

# 59. Changes to the architecture-agent steps

The old P9-46, now P9-54, should no longer create another bespoke Workflow integration.

Instead it should register:

```text
sdlc.architecture-proposer
```

as an AgentWorkDefinition.

It may add:

* architecture-specific profile;
* architecture tools;
* readiness handler;
* context handler;
* task prompt renderer;
* architecture proposal validator/materializer.

But queue/context/session mechanics come from the generic substrate.

The old P9-47 architecture-proposal step, now P9-55, should validate/materialize the definition's output rather than implement a separate agent pipeline.

Architecture selection/finalization remains deterministic/human-authorized and separate from agent authority.

---

# 60. Changes to system-design agent work

P9-59 through P9-64 after renumbering may introduce one or more design-oriented AgentWorkDefinitions when model assistance is useful.

They should reuse:

* the same generic registry;
* graph journal;
* readiness processor;
* bounded graph reader;
* prompt planner;
* materializer path.

Do not add system-design-specific scheduling code to Workflow core.

---

# 61. Changes to test-planner work

The old P9-59 becomes P9-67.

Its restricted test-planner requirement should be rewritten to require an AgentWorkDefinition such as:

```text
sdlc.test-planner
```

The definition targets exact current test-strategy planning state.

Its materializer creates only validated proposed/finalizable test objects according to existing Phase 02/P7 authority.

The model cannot mark tests executed or passing.

The P9-74 live gate must invoke the test planner through AgentWorkDefinition.

---

# 62. Changes to P7 decomposition composition

The old P9-67 becomes P9-75.

If the existing focused decomposer is agent-backed, its invocation should be represented through an AgentWorkDefinition adapter.

P7 retains semantic authority over:

* eligible scoped work;
* decomposition validity;
* planned-commit proposal rules.

AgentWorkDefinition owns only generic agent-work scheduling/execution composition.

Do not duplicate P7 readiness semantics inside Workflow core.

---

# 63. Changes to implementation execution

The old P9-69 becomes P9-77.

It should be strengthened.

It must prove that a ready exact planned commit can result in agent work without a one-off Phase 09 dispatch path.

At minimum:

```text
P6 planned-commit ready
→ graph/journal change
→ implementation AgentWorkDefinition ready
→ existing Workflow queue
→ P8 claim/lease
→ isolated writable workspace
→ restricted implementor
→ host observation
→ execution result/evidence persistence
→ graph changes
```

The Phase 09 layer does not replace:

* P6 planned-commit readiness;
* P8 lease/runner/session;
* host observation;
* strict Phase 02 ingestion.

It composes them generically.

---

# 64. Changes to review

P9-77 should also prove review dispatch using an AgentWorkDefinition or equivalent generic definition bridge:

```text
execution result/candidate
→ journal
→ review definition ready
→ independent reviewer attempt
→ finding/review proposal
→ trusted review materialization
```

Existing self-review prohibitions remain authoritative.

---

# 65. Final closed-loop requirement

The final Phase 09 gate, now P9-78, must prove more than a linear demo.

It must prove autonomous successor progression.

Required reference path:

```text
idea/product state
→ requirement agent
→ human clarification where required
→ architecture
→ design
→ test planning
→ scoped work
→ decomposition
→ planned commit
→ implementation
→ observed tests/results
→ review
→ materialized graph changes
→ additional work becomes ready
→ next worker claims it automatically
```

No manual target-registration or queue insertion may be required between supported stages.

The loop ends only at:

* quiescence: no currently eligible work;
* required human input;
* policy/manual gate;
* non-recoverable blocker;
* explicit execution budget/policy stop.

---

# 66. Runtime-discovered prerequisite acceptance case

The final phase must include the real-world recovery case:

```text
implementation of A
→ discovers prerequisite B
→ bounded proposal/finding
→ trusted work materialization
→ A no longer eligible
→ B planning/design/testing progresses
→ B implementation completes
→ graph changes
→ successor/current A reevaluates
→ A becomes ready again
→ implementation resumes
```

This should be considered a core acceptance test for the AgentWorkDefinition feedback model.

---

# 67. Audit-plan changes

The Phase 09 audit matrix must add dedicated owners for:

```text
definition admission
synthetic non-SDLC portability
journal transaction atomicity
cursor concurrency/replay
readiness bounds
queue idempotency
activation lifecycle
graph-access denial
context freshness
prompt determinism
tool selection
model/profile pinning
materializer authority
question route
materialization feedback
requirement-author migration
automatic successor progression
```

Individual owners remain focused.

Milestone aggregates do not substitute for missing dedicated evidence.

---

# 68. Full-audit cadence after renumbering

P9-35 remains the prior milestone full audit.

Because Milestone D is extended to P9-52, the newly inserted P9-45 must become a cadence checkpoint so more than ten completed P9 steps do not occur without a full aggregate.

Therefore:

```text
P9-35  milestone full audit
...
P9-45  cadence full audit
...
P9-52  mandatory milestone full audit
```

The old P9-54 cadence checkpoint shifts naturally to P9-62:

```text
P9-52 milestone full audit
...
P9-62 cadence full audit
...
P9-65 milestone full audit
```

Later milestone gates continue to reset the cadence.

A milestone gate always requires its own fresh full aggregate even if another aggregate ran recently.

---

# 69. Planning-document changes

Applying this design requires updating:

```text
.docs/workflows/workflow/design_v2.md
.docs/workflows/workflow/agent_work_definition_detailed_design.md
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
```

P9-01 through P9-43 step files should generally remain unchanged as historical implementation contracts.

At most, add a non-normative note pointing to the later generic migration.

Do not rewrite their original invariants after they have been proven.

---

# 70. New Phase 09 decisions

The planning amendment should add explicit decisions equivalent to:

### P9-D20 — Generic agent work

All new Phase 09 model-backed work after P9-43 uses AgentWorkDefinition unless a documented compatibility exception is approved.

### P9-D21 — Declarative descriptor/handler split

Definitions are canonical declarative descriptors referencing trusted handler IDs. Executable closures are not the persistent definition contract.

### P9-D22 — Change-driven discovery

Agent work discovery is driven by the core graph-change journal plus per-definition activation/cursor.

Manual registration is not the normal supported progression path.

### P9-D23 — Workflow ownership

AgentWorkDefinition reuses existing Workflow target/queue/claim/lease/attempt/session mechanics and does not create a parallel scheduler.

### P9-D24 — Materialization authority

Agent output is untrusted structured input. Only trusted typed materializers may create domain mutations.

### P9-D25 — Human question routing

Definitions that may ask questions must bind an approved clarification materializer and resume through graph-change reevaluation.

### P9-D26 — Definition lifecycle

Definition version, module release, activation generation, bootstrap/replay policy, and descriptor digest are exact persisted execution inputs.

---

# 71. Compatibility policy

Completed P9 behavior must not regress merely because the orchestration layer becomes generic.

Migration means:

```text
same semantic requirement-author behavior
+
new generic scheduling/context/prompt/materialization path
```

not:

```text
delete old behavior
+
declare new architecture equivalent
```

The migration gate must run both:

* old focused regression owners;
* new generic-path owners.

Only then may the generic path become authoritative for subsequent Phase 09 agent roles.

---

# 72. Definition change policy

Easy modification does not mean mutable configuration in place.

The safe operational model is:

```text
modify source definition
→ new definition version/module release
→ module admission
→ explicit activation
→ selected bootstrap/replay policy
→ old work remains pinned
→ new work uses new activation
```

This gives Vector:

* easy evolution;
* rollback;
* comparison;
* audit;
* deterministic historical behavior.

---

# 73. Addition policy

Adding a new agent role should ordinarily require only module-owned declarations/handlers:

```text
profile, if new role policy is required
tool descriptors, if new operations are required
AgentWorkDefinition
readiness handler
context handler
prompt renderer
validator/materializer
focused audits
```

It should not require editing Workflow scheduler code.

That is the architectural success criterion.

---

# 74. Removal policy

Removing a role means:

```text
pause/disable activation
→ drain/fail safely according to policy
→ ship module version without future definition
```

Historical attempts and descriptor identities remain interpretable.

Queue entries do not silently become another role's work.

---

# 75. Success criterion for the abstraction

The abstraction is successful when adding:

```text
knowledge.topic-brief
```

and:

```text
sdlc.architecture-proposer
```

uses the same core path despite completely different domain semantics.

Core should see only:

```text
definition
target
readiness
queue
attempt
context
profile
tools
model
output
materialization
graph changes
```

It should not know what “architecture” or “knowledge brief” means.

---

# 76. Final architectural invariant

Vector advances agent work because trusted module definitions interpret durable graph changes.

Modules own domain semantics.

Definitions declaratively bind:

* triggers;
* target types;
* graph-read authority;
* profile;
* execution policy;
* model-selection bounds;
* tools;
* workspace;
* freshness;
* resource bounds;
* prompt policy;
* output contract;
* trusted handlers/materializer;
* human-question routing.

Core owns:

* trusted module admission;
* change ordering;
* activation;
* cursor;
* readiness transaction;
* target registration;
* queue;
* claims;
* leases;
* attempts;
* manifest;
* provider invocation;
* tool binding;
* provenance;
* persistence;
* audit.

Agents own neither authority nor scheduling.

They receive bounded work and return bounded results.

Materialized results re-enter the graph-change journal, allowing other definitions to become ready.

That feedback loop is the foundation for:

```text
idea
→ agentic planning
→ human answers when genuinely required
→ architecture/design/testing
→ decomposition
→ implementation
→ observed verification
→ review
→ newly ready work
→ continued asynchronous execution
```

without turning Vector core into a hard-coded SDLC orchestrator.
