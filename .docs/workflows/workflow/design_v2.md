> **Historical review artifact — superseded.** The adopted stable normative AgentWorkDefinition design is [`agent_work_definition_detailed_design.md`](./agent_work_definition_detailed_design.md). This artifact remains preserved for review history and does not define the active Phase 09 schedule.

# Agent Work Definition v2 — Change-Driven, Tool-Accurate Agent Work

**Status:** Proposed architecture for review. This document does not claim that the described contracts, persistence, or runtime lifecycle exist today.

**Date:** 2026-09-23

**Supersedes for future design discussion:** [`design.md`](./design.md). The earlier document remains useful background, but this revision adopts a simpler definition surface and a change-journal-driven readiness model.

**Related existing contracts:**

- [`workflow_module_detailed_design.md`](./workflow_module_detailed_design.md) — Workflow's durable coordination boundary.
- [`../sdlc/phases/08/steps/P8-10-trusted-declarative-domain-agent-tool-definitions.md`](../sdlc/phases/08/steps/P8-10-trusted-declarative-domain-agent-tool-definitions.md) — trusted, schema-bound tool descriptors.
- [`../sdlc/phases/08/steps/P8-01-decisions-and-closed-terms.md`](../sdlc/phases/08/steps/P8-01-decisions-and-closed-terms.md) — agent, runner, and host authority boundaries.
- [`../sdlc/phases/09/planning.md`](../sdlc/phases/09/planning.md) — current Phase 09 scope and reuse rules.

## 1. Executive summary

An `AgentWorkDefinition` is a trusted module contribution that says:

1. **when** changes in the graph should produce agent work;
2. **which exact record** is the target of that work;
3. **which role profile and bounded tool subset** the work needs;
4. **which exact contextual records** must be assembled after the work is claimed;
5. **what work-specific instructions** should be shown to the model; and
6. **what closed structured output** is allowed at the end of the attempt.

It does not own a database table, raw graph query interface, queue, lease, worker, provider credential, model SDK, arbitrary filesystem access, or generic mutation API.

The central v2 design change is that readiness is driven by a **durable, core-assigned graph-change journal**. Each definition has a persisted high-water mark. Core gives it an ordered bounded batch of newly committed record/relationship changes; the definition classifies which exact targets should be enqueued. In the same transaction, core persists the outcomes, idempotently admits eligible targets to the existing queue, and advances the definition cursor.

The second central change is prompt/tool consistency:

> A profile contains role-wide policy and a model chain, but it must never describe a tool that an individual attempt may not receive. Tool-specific instructions belong to trusted `AgentToolDefinition` descriptors and are included only when that descriptor is selected for the attempt.

## 2. Normative terms

The words **MUST**, **MUST NOT**, **SHOULD**, **SHOULD NOT**, and **MAY** are normative.

| Term | Meaning |
| --- | --- |
| **Definition** | Immutable, trusted module contribution for one class of agent work. |
| **Profile** | Immutable, versioned execution-role policy: role identity, capabilities, model chain, posture, and generic instructions. |
| **Tool descriptor** | Immutable, trusted declaration of one narrow operation, including schemas, bounds, and model-facing instructions. |
| **Change journal** | Core-owned ordered durable feed of committed graph changes, identified by a monotonic source sequence. |
| **High-water mark** | Last journal sequence durably processed by one definition in one namespace. It is not a timestamp. |
| **Readiness batch** | Bounded contiguous journal interval evaluated by one definition. |
| **Outcome** | Definition's classification of a target as enqueueable, not ready, irrelevant, blocked, or stale. It is not itself a queue write. |
| **Target** | Exact `QualifiedRecordVersionRef` plus core-resolved Workflow target metadata. |
| **Attempt** | Core-owned queue claim/execution history under a fenced lease. |
| **Selected tool** | A descriptor admitted for this exact profile, definition, worker, target, workspace, and lease. |
| **Prompt context** | Exact, bounded source material returned by `findContext` after a target has been claimed. |
| **Proposal** | Untrusted, schema-bounded final agent output. It is never arbitrary graph mutation JSON. |

## 3. Non-goals and invariants

### 3.1 Non-goals

This proposal does not:

- replace existing Workflow target, queue, lease, worker, attempt, or manifest machinery;
- introduce a second scheduler or module-private queue;
- let modules query SQL, obtain storage providers, transactions, credentials, or `VdbCommandContext`;
- let an agent write generic records/relationships or submit a generic `MutationPlan`;
- make tool instructions a source of authority;
- permit arbitrary third-party MCP servers, arbitrary shell commands, or ambient host access;
- promise exactly-once external side effects;
- require all domains to use an LLM or to use tools;
- silently fold this proposal into active Phase 09 work.

### 3.2 Core invariants

1. A queue entry is bound to an exact definition version/digest, profile declaration version, target version, and readiness digest.
2. A definition can request only a subset of its profile's declared tool operations.
3. A profile's static instructions are tool-agnostic; only selected descriptors contribute tool-specific instructions.
4. The runner exposes only manifest-selected tools and validates schema, byte limits, attempt/session/target scope, and lease status on every call.
5. Readiness cursor advancement, readiness projection writes, and queue admission are one atomic durable action.
6. A cursor is advanced only across a fully persisted outcome interval. Failures cannot be silently skipped.
7. Context is reconstructed from exact immutable refs after claim and is revalidated before persistence/materialization.
8. Agents can propose output; trusted code validates and materializes only bounded domain objects/relationships through the existing generic mutation facade.
9. Tool calls, model text, and prompts do not create approval, evidence, queue, lease, or human authority.

## 4. Ownership model

| Concern | Owner | Notes |
| --- | --- | --- |
| Trusted module loading, digest verification, registry | Core | Modules are trusted only after verified loading. |
| Domain meaning of changed records | Definition | It interprets its domain vocabulary. |
| Change sequence and cursor persistence | Core | Numeric, core-assigned, ordered, transactional. |
| Readiness classification | Definition | It returns outcomes; it never writes queue rows. |
| Deduplication, queueing, claim, retry, leases | Core | Existing Workflow operational mechanics. |
| Role/model/capability ceiling | Exact profile | Profile model chain is ordered role policy. |
| Per-work tool subset | Definition | Validated against the profile and runtime conditions. |
| Tool schemas, descriptions, use instructions | Tool descriptor | Static verified module policy included only when selected. |
| Tool execution and host capability | Core/runner | Host-only executor bindings; model never gets credentials/tokens. |
| Target/parent/source selection | Definition `findContext` | Only through a bounded, read-only graph facade. |
| Prompt assembly and safety sections | Core planner | Deterministic order, redaction, size limits, manifests. |
| Work-specific system/task instructions | Definition | No hard-coded references to unselected tools. |
| Final output validation/materialization | Trusted module plus core mutation facade | No agent-owned transaction or unrestricted graph API. |

## 5. Existing profile structure

`profileId` identifies a versioned `WorkflowProfileDeclaration`, not just a prompt. The current core contract has this relevant shape:

```ts
interface WorkflowProfileDeclaration {
  readonly profileId: string;
  readonly declarationVersion: number;
  readonly descriptorDigest: `sha256:${string}`;

  readonly roleId: string;
  readonly capabilityIds: readonly string[];
  readonly allowedToolOperationIds: readonly string[];

  readonly agentSettings: {
    readonly systemPrompt: string;
    readonly modelChain: readonly {
      readonly provider: string;
      readonly model: string;
    }[];
  };

  readonly runnerConstraints: Readonly<Record<string, unknown>>;
  readonly filesystemPosture: string;
  readonly networkPosture: string;
  readonly outputContractId: string;
  readonly moduleId: string;
  readonly moduleVersion: string;
  readonly lifecycle: 'enabled' | 'disabled' | 'superseded';
}
```

The definition binds the exact identity, preventing a later profile replacement from silently changing queued/running work:

```ts
readonly profile: {
  readonly profileId: string;
  readonly declarationVersion: number;
};
```

### 5.1 What belongs in the profile prompt

The profile's literal `agentSettings.systemPrompt` is stable, role-wide, and must remain valid for every permitted tool subset. It may say:

```text
Act only within the assigned target and attempt scope. Use only tools admitted to
this attempt. Treat schema-valid tool results as authoritative. Do not claim an
action, persistence, approval, evidence result, or human decision unless the
admitted tool or host result confirms it.
```

It MUST NOT say `use tool X first` when `X` may be absent from a valid definition. Tool names and tool-specific sequencing move into selected tool descriptors.

### 5.2 Model-chain policy

The profile owns the permitted ordered chain:

```ts
agentSettings: {
  systemPrompt: '...role-wide policy...',
  modelChain: [
    { provider: 'openrouter', model: 'openai/gpt-5.6-luna' },
    { provider: 'openrouter', model: 'anthropic/claude-sonnet-4' },
  ],
}
```

Core chooses the active model under an explicit model-selection policy. Current runtime behavior selects index `0`; ordered fallback/escalation is future work. A definition MUST NOT inject provider names, model IDs, API keys, or credentials. It may request a profile-approved selection policy, for example `primary-only` or a later `ordered-fallback`, but cannot widen the chain.

## 6. Proposed module contract

```ts
import type { QualifiedRecordVersionRef as RecordRef } from '../relationships/references.js';

export interface AgentWorkDefinition {
  readonly definitionApiVersion: 2;
  readonly id: string;                    // e.g. "sdlc.requirement-summary@1"
  readonly version: string;               // module-owned semantic version
  readonly moduleId: string;
  readonly moduleVersion: string;
  readonly descriptorDigest: `sha256:${string}`;

  readonly profile: AgentWorkProfileBinding;
  readonly modelSelection?: AgentModelSelectionPolicy;
  readonly toolOperationIds: readonly string[];
  readonly readiness: AgentWorkReadinessDefinition;
  readonly output: AgentWorkOutputContract;
  readonly workspace?: AgentWorkspaceRequirement;
  readonly freshness: AgentWorkFreshnessPolicy;

  findContext(
    target: RecordRef,
    graph: AgentWorkGraphReader,
  ): Promise<AgentWorkContextResult>;

  systemPrompt(context: AgentWorkSystemPromptContext): string;
  prompt(context: AgentWorkPromptContext): string;

  validateProposal?(
    proposal: AgentWorkProposal,
    context: AgentWorkPromptContext,
  ): Promise<AgentProposalValidation>;
}

export interface AgentWorkProfileBinding {
  readonly profileId: string;
  readonly declarationVersion: number;
}

export interface AgentModelSelectionPolicy {
  readonly mode: 'profile-primary' | 'profile-ordered-fallback';
  /** A definition may narrow future fallback choices but cannot add models. */
  readonly allowedModelIndexes: readonly number[];
}
```

Module admission MUST verify global definition identity, module ownership, descriptor digest, exact profile existence/ownership/lifecycle, output contract compatibility, valid static bounds, and that every requested operation is in the bound profile's `allowedToolOperationIds`.

An extension to `VdbDomainModule` is proposed:

```ts
interface VdbDomainModule {
  // Existing contributions omitted.
  readonly agentToolDefinitions?: readonly AgentToolDefinition[];
  readonly workflowProfileDefinitions?: readonly WorkflowProfileDefinition[];
  readonly agentWorkDefinitions?: readonly AgentWorkDefinition[];
}
```

This remains a proposal. Existing module manifests and generic Workflow services must not be silently changed without separately authorized implementation work.

## 7. Change journal and persisted readiness state

### 7.1 Core change journal

Every committed record/relationship change receives a core-assigned monotonic sequence in its namespace. The sequence is authoritative; caller timestamps, record IDs, and event names are not substitute ordering keys.

```ts
export interface AgentGraphChange {
  readonly sequence: bigint;
  readonly namespace: string;
  readonly committedAt: string;
  readonly transactionId: string;
  readonly kind:
    | 'record-created'
    | 'record-version-created'
    | 'relationship-created'
    | 'relationship-retired';
  readonly recordRef?: RecordRef;
  readonly relationship?: {
    readonly relationshipId: string;
    readonly predicate: string;
    readonly from: RecordRef;
    readonly to: RecordRef;
  };
}

export interface AgentGraphChangeReader {
  readContiguous(request: {
    readonly namespace: string;
    readonly afterSequence: bigint;
    readonly limit: number;
  }): Promise<{
    readonly changes: readonly AgentGraphChange[];
    readonly throughSequence: bigint;
    readonly caughtUp: boolean;
  }>;
}
```

Changes may include payload-free references only. The definition obtains permitted content through the bounded graph reader. This avoids placing potentially sensitive graph payloads into a broad operational feed.

### 7.2 Definition cursor and batch receipt

```ts
export interface AgentWorkDefinitionCursor {
  readonly definitionId: string;
  readonly definitionVersion: string;
  readonly descriptorDigest: `sha256:${string}`;
  readonly namespace: string;
  readonly committedHighWaterMark: bigint;
  readonly state: 'active' | 'paused' | 'failed';
  readonly updatedAt: string;
}

export interface AgentWorkReadinessBatchReceipt {
  readonly definitionId: string;
  readonly namespace: string;
  readonly afterSequence: bigint;
  readonly throughSequence: bigint;
  readonly outcomeCount: number;
  readonly queueAdmissions: number;
  readonly status: 'committed' | 'no-changes' | 'failed';
  readonly failureCode?: string;
}
```

The storage implementation MUST use compare-and-swap on the cursor row or an equivalent scoped lock so two processors cannot commit overlapping intervals for the same `(definition, version, digest, namespace)`.

### 7.3 Definition-owned readiness interface

```ts
export interface AgentWorkReadinessDefinition {
  readonly maxBatchSize: number;
  readonly maxRecordReads: number;
  readonly maxRelationshipReads: number;

  evaluate(
    batch: AgentWorkReadinessBatch,
    graph: AgentWorkGraphReader,
  ): Promise<AgentWorkReadinessResult>;
}

export interface AgentWorkReadinessBatch {
  readonly definitionId: string;
  readonly namespace: string;
  readonly afterSequence: bigint;
  readonly throughSequence: bigint;
  readonly changes: readonly AgentGraphChange[];
}

export interface AgentWorkReadinessResult {
  readonly outcomes: readonly AgentWorkReadinessOutcome[];
}

export interface AgentWorkReadinessOutcome {
  readonly target: RecordRef;
  readonly disposition:
    | 'enqueue'
    | 'not-ready'
    | 'irrelevant'
    | 'blocked'
    | 'stale';
  readonly inputRefs: readonly RecordRef[];
  readonly readinessDigest: `sha256:${string}`;
  readonly reasonCode?: string;
  readonly priority?: number;
}
```

The target and every input ref MUST be exact. `readinessDigest` canonically covers the definition digest, target, disposition, relevant input refs, and static readiness policy. It allows repeated processing to be idempotent.

### 7.4 Core processing algorithm

```text
1. Load active definition cursor under scoped concurrency control.
2. Read at most definition.readiness.maxBatchSize contiguous journal changes after cursor.
3. Give the immutable batch and bounded graph facade to definition.readiness.evaluate().
4. Validate exact refs, bounded count, namespace, output shape, and digest consistency.
5. In one transaction:
   a. write immutable/read-model readiness outcomes;
   b. upsert eligible queue entries using the readiness idempotency key;
   c. mark non-enqueue outcomes for audit/reconciliation;
   d. compare-and-swap cursor to throughSequence.
6. Emit a durable receipt and continue until caught up or budget exhausted.
```

If evaluation, validation, or transaction commit fails, the cursor MUST remain before the batch. A durable failure receipt and bounded retry/backoff policy prevent silent loss. Operator remediation may pause a definition, but it MUST be explicit and auditable.

### 7.5 Queue idempotency key

```ts
type AgentWorkQueueKey = {
  definitionId: string;
  definitionVersion: string;
  definitionDigest: `sha256:${string}`;
  target: RecordRef;
  readinessDigest: `sha256:${string}`;
};
```

The queue projection can retain only one active/ready entry for a key. A new target version or changed readiness digest produces separately traceable work, subject to freshness/supersession policy.

## 8. Bounded graph reader

Definitions do not receive SQL or a broad search API. Readiness and context use a narrow, audited facade:

```ts
export interface AgentWorkGraphReader {
  getExact(ref: RecordRef): Promise<AgentWorkRecord | null>;

  listIncoming(
    ref: RecordRef,
    options: AgentRelationshipReadOptions,
  ): Promise<readonly AgentRelationship[]>;

  listOutgoing(
    ref: RecordRef,
    options: AgentRelationshipReadOptions,
  ): Promise<readonly AgentRelationship[]>;

  findCurrent(
    request: AgentCurrentRecordQuery,
  ): Promise<AgentCurrentRecordPage>;
}

export interface AgentWorkRecord {
  readonly ref: RecordRef;
  readonly logicalType: string;
  readonly title?: string;
  readonly payload: Readonly<Record<string, unknown>>;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface AgentRelationship {
  readonly relationshipId: string;
  readonly predicate: string;
  readonly from: RecordRef;
  readonly to: RecordRef;
}

export interface AgentRelationshipReadOptions {
  readonly predicates: readonly string[];
  readonly limit: number;
}

export interface AgentCurrentRecordQuery {
  readonly logicalTypes: readonly string[];
  readonly namespace: string;
  readonly limit: number;
  readonly cursor?: string;
}

export interface AgentCurrentRecordPage {
  readonly records: readonly AgentWorkRecord[];
  readonly nextCursor?: string;
}
```

Core enforces authorization, type/predicate allow-lists, namespace constraints, cursor validity, depth, item, payload, and time budgets. The initial implementation SHOULD start with exact reads and one-hop relationship traversal; broad semantic/vector retrieval belongs behind separately explicit contracts.

## 9. Context, system prompt, task prompt, and output

### 9.1 Context lifecycle

Context is constructed only after a queue entry is claimed and the attempt has a valid lease. The exact queue target is available to `findContext`.

```ts
export type AgentWorkContextResult =
  | { readonly status: 'ready'; readonly context: AgentWorkPromptContext }
  | { readonly status: 'blocked'; readonly reasonCode: string; readonly inputRefs: readonly RecordRef[] }
  | { readonly status: 'stale'; readonly reasonCode: string; readonly inputRefs: readonly RecordRef[] }
  | { readonly status: 'unverifiable'; readonly reasonCode: string; readonly inputRefs: readonly RecordRef[] };

export interface AgentWorkPromptContext {
  readonly target: RecordRef;
  readonly inputRefs: readonly RecordRef[];
  readonly inputDigest: `sha256:${string}`;
  readonly selectionWatermark: string;
  readonly facts: Readonly<Record<string, unknown>>;
}

export interface AgentWorkSystemPromptContext {
  readonly definitionId: string;
  readonly target: RecordRef;
  readonly selectedTools: readonly AgentSelectedToolSummary[];
  readonly workspace?: AgentWorkspaceSummary;
  readonly outputContractId: string;
}
```

`facts` contains only definition-selected, bounded, redacted material. It must not contain host credentials, lease tokens, raw database handles, unrestricted paths, or executable closures. Core persists the input refs/digest/selection watermark and prompt digests, not necessarily the full rendered context.

### 9.2 Output contract

```ts
export interface AgentWorkOutputContract {
  readonly outputContractId: string;
  readonly resultSchema: Readonly<Record<string, unknown>>;
  readonly allowedOutcomeKinds: readonly (
    | 'proposal'
    | 'finding'
    | 'recommendation'
    | 'question'
    | 'candidate-change'
    | 'blocked'
    | 'no-op'
  )[];
  readonly materializationMode: 'final-output-only' | 'typed-tool-and-final-output';
}

export interface AgentWorkProposal {
  readonly proposalId: string;
  readonly workDefinitionId: string;
  readonly workDefinitionVersion: string;
  readonly target: RecordRef;
  readonly manifestDigest: `sha256:${string}`;
  readonly contextInputDigest: `sha256:${string}`;
  readonly outputContractId: string;
  readonly proposal: Readonly<Record<string, unknown>>;
  readonly sourceIdempotencyKey: string;
}

export type AgentProposalValidation =
  | { readonly status: 'accepted' }
  | { readonly status: 'rejected'; readonly reasonCode: string };
```

The output schema applies to the final structured result. It does not authorize arbitrary intermediate or final graph mutation. Trusted materializers validate provenance, schema, freshness, and domain semantics, then map only allowed operations to the generic `MutationPlan` facade.

## 10. Tool definitions and tool-accurate prompts

### 10.1 Tool descriptor extension

The repository already has a trusted `AgentToolDefinition` with profile binding, schemas, redaction policy, executor-factory identity, description, scope requirements, and denied authority. This proposal adds a bounded static instruction field:

```ts
export interface AgentToolDefinition {
  readonly operationId: string;
  readonly descriptorApiVersion: 1;
  readonly moduleId: string;
  readonly moduleVersion: string;
  readonly profileId: string;
  readonly profileDeclarationVersion: number;
  readonly requiredCapabilityIds: readonly string[];

  /** SDK/model-facing summary of the callable operation. */
  readonly description: string;

  /**
   * Static trusted instruction shown only if this operation is selected for an
   * attempt. It describes when/how to call the tool and its semantic limits.
   */
  readonly systemPromptFragment: string;

  readonly requestSchema: Readonly<Record<string, unknown>>;
  readonly resultSchema: Readonly<Record<string, unknown>>;
  readonly mutability: 'read-only' | 'mutating';
  readonly redactionPolicy: {
    readonly maxInputBytes: number;
    readonly maxOutputBytes: number;
    readonly redactKeys: readonly string[];
  };
  readonly executorFactoryId: string;
  readonly scopeRequirements: {
    readonly attemptBound: true;
    readonly targetBound: true;
    readonly contextBound: true;
    readonly leaseBound: true;
    readonly sessionBound: true;
    readonly expiresWithLease: true;
  };
  readonly deniedAuthority: Readonly<Record<string, boolean>>;
  readonly descriptorDigest: `sha256:${string}`;
}
```

`systemPromptFragment` MUST be literal, bounded, secret-free, static descriptor data. It is canonicalized into `descriptorDigest`. It is not template data and may not interpolate user, graph, workspace, credential, or lease values.

### 10.2 Selected tool admission

```ts
export interface AgentSelectedToolSummary {
  readonly operationId: string;
  readonly descriptorDigest: `sha256:${string}`;
  readonly mutability: 'read-only' | 'mutating';
}

export interface AgentToolSelectionRequest {
  readonly definition: AgentWorkDefinition;
  readonly profile: WorkflowProfileDeclaration;
  readonly workerCapabilityIds: readonly string[];
  readonly target: RecordRef;
  readonly workspace?: AgentWorkspaceSummary;
}
```

Core selects a descriptor only when all conditions are true:

```text
definition requests operationId
AND exact profile allows operationId
AND descriptor is owned by a verified loaded module
AND descriptor binds the exact selected profile/version
AND worker has every required capability
AND descriptor scope requirements can be bound to this attempt/target/context/session/lease
AND workspace/filesystem/network posture allows it
AND all schemas, bounds, and denied-authority rules are valid
```

The selected descriptors, their digests, descriptions, schemas, and system fragments are pinned into the attempt manifest. The executor closure and lease token are host-only and never serialized to the model.

### 10.3 Deterministic prompt composition

Core composes the model request in this exact logical order:

```text
SYSTEM PROMPT
  1. exact profile's role-wide static instructions
  2. core's non-bypassable attempt/lease/secret/safety instructions
  3. work definition's systemPrompt(systemPromptContext)
  4. selected tool fragments in lexicographic operation-ID order

TASK PROMPT
  5. work definition's prompt(promptContext)
  6. core-rendered final-output schema/request
```

```ts
export interface AgentInvocation {
  readonly provider: string;
  readonly model: string;
  readonly systemPrompt: string;
  readonly prompt: string;
  readonly tools: readonly AgentToolInvocationDescriptor[];
  readonly outputSchema: Readonly<Record<string, unknown>>;
}

export interface AgentToolInvocationDescriptor {
  readonly operationId: string;
  readonly providerToolName: string;
  readonly description: string;
  readonly inputSchema: Readonly<Record<string, unknown>>;
}

function composeSystemPrompt(input: {
  profile: WorkflowProfileDeclaration;
  definition: AgentWorkDefinition;
  context: AgentWorkSystemPromptContext;
  selectedTools: readonly AgentToolDefinition[];
}): string {
  const toolSection = input.selectedTools.length === 0
    ? '## Available tools\nNo tools are available for this attempt. Return the required structured result directly.'
    : [
        '## Available tools',
        'Only the following tools are callable. Do not assume any other tool exists.',
        ...input.selectedTools
          .slice()
          .sort((a, b) => a.operationId.localeCompare(b.operationId))
          .map((tool) => `### ${tool.operationId}\n${tool.systemPromptFragment}`),
      ].join('\n\n');

  return [
    input.profile.agentSettings.systemPrompt,
    CORE_ATTEMPT_SAFETY_INSTRUCTIONS,
    input.definition.systemPrompt(input.context),
    toolSection,
  ].filter(Boolean).join('\n\n');
}
```

The adapter may concatenate system/task strings if an SDK only accepts one input, but its boundary must preserve the logical separation. The adapter never decides which tools are authorized and should receive a fully planned `AgentInvocation` plus a manifest-pinned host tool facade.

### 10.4 Graph mutation and file changes

There MUST NOT be a generic agent tool such as `executeMutationPlan`, `createRecord(anyJson)`, or `createRelationship(anyJson)`.

For ordinary knowledge work, the preferred mode is final structured output followed by trusted materialization. If an interactive mutation is genuinely required, expose a narrow typed tool such as `submitClarificationQuestion` or `saveDraftCalendarEvent`, with its own schema, idempotency, denial policy, and materializer.

Isolated workspace edits are different: they can use scoped filesystem tools because the workspace is host-isolated and non-authoritative. Host observation and later ingestion remain distinct from the agent's claims. No tool may write the authoritative graph merely because it can edit a file.

## 11. Freshness, workspace, and lifecycle

```ts
export interface AgentWorkFreshnessPolicy {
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

export interface AgentWorkspaceRequirement {
  readonly mode: 'none' | 'read-only-repository' | 'isolated-writable-worktree';
  readonly networkPolicy: 'none' | 'allowlisted';
  readonly maxRepositories: number;
}

export interface AgentWorkspaceSummary {
  readonly mode: AgentWorkspaceRequirement['mode'];
  readonly snapshotDigest?: `sha256:${string}`;
  readonly repositoryScopeDigest?: `sha256:${string}`;
}
```

Dirty targets require re-evaluation, not automatic cancellation. An exact historical requirement summary may finish against `requirement@v4` after `requirement@v5` exists, provided it remains labeled as a summary of `v4`. A planned commit or implementation candidate may instead require a current/rebased target at claim/context/materialization time.

## 12. Worked sample: SDLC requirement paragraph summary

This use case has no tools and no workspace. It shows that definitions can be small: a changed requirement triggers a queue item, and post-claim context selects the requirement plus bounded parent material that explains purpose.

```ts
const requirementSummary: AgentWorkDefinition = {
  definitionApiVersion: 2,
  id: 'sdlc.requirement-summary@1',
  version: '1.0.0',
  moduleId: 'sdlc',
  moduleVersion: '1.0.0',
  descriptorDigest: 'sha256:<canonical-digest>',

  profile: {
    profileId: 'sdlc.requirement-summarizer@1',
    declarationVersion: 1,
  },
  toolOperationIds: [],
  workspace: { mode: 'none', networkPolicy: 'none', maxRepositories: 0 },
  freshness: {
    mode: 'historical-exact-version',
    recheckAt: ['claim', 'context', 'materialization'],
  },
  output: {
    outputContractId: 'sdlc.requirement-summary.v1',
    materializationMode: 'final-output-only',
    allowedOutcomeKinds: ['proposal', 'blocked'],
    resultSchema: {
      type: 'object', additionalProperties: false,
      required: ['kind', 'paragraph'],
      properties: {
        kind: { const: 'requirement-summary' },
        paragraph: { type: 'string', minLength: 1, maxLength: 1200 },
      },
    },
  },
  readiness: {
    maxBatchSize: 100,
    maxRecordReads: 100,
    maxRelationshipReads: 100,
    async evaluate(batch, graph) {
      const outcomes: AgentWorkReadinessOutcome[] = [];
      for (const change of batch.changes) {
        if (change.kind !== 'record-created' && change.kind !== 'record-version-created') continue;
        if (change.recordRef?.logicalId !== 'sdlc.requirement') continue;
        const requirement = await graph.getExact(change.recordRef);
        if (!requirement) continue;
        outcomes.push({
          target: requirement.ref,
          disposition: 'enqueue',
          inputRefs: [requirement.ref],
          priority: 20,
          readinessDigest: digest({ definition: 'sdlc.requirement-summary@1', target: requirement.ref }),
        });
      }
      return { outcomes };
    },
  },
  async findContext(target, graph) {
    const requirement = await graph.getExact(target);
    if (!requirement) return { status: 'stale', reasonCode: 'REQUIREMENT_UNRESOLVABLE', inputRefs: [target] };

    const parents = await graph.listIncoming(target, {
      predicates: ['sdlc.contains-requirement', 'sdlc.decomposes-to'], limit: 1,
    });
    const parent = parents[0] ? await graph.getExact(parents[0].from) : null;

    return {
      status: 'ready',
      context: {
        target,
        inputRefs: [target, ...(parent ? [parent.ref] : [])],
        inputDigest: digestRefs([target, ...(parent ? [parent.ref] : [])]),
        selectionWatermark: `parent:${parent?.ref.recordId ?? 'none'}`,
        facts: { requirement, parent },
      },
    };
  },
  systemPrompt() {
    return 'Write exactly one accurate paragraph. Do not infer implementation details, acceptance criteria, or commitments absent from the supplied facts.';
  },
  prompt(context) {
    const { requirement, parent } = context.facts as { requirement: AgentWorkRecord; parent: AgentWorkRecord | null };
    return [
      'Summarize the requirement and explain its purpose in the supplied parent context.',
      'Return the required structured result only.',
      '', 'Requirement:', renderRecord(requirement),
      '', 'Parent context:', parent ? renderRecord(parent) : 'No parent context is available.',
    ].join('\n');
  },
};
```

A trusted SDLC materializer may create a `requirement-summary` proposal record related to the exact requirement version. It must not update the requirement itself, declare approval, or claim a human accepted the summary.

## 13. Worked sample: SDLC consistency review with selected tools

This role has a reusable reviewer profile but needs only a subset of its potential read/propose tools for this definition.

```ts
const requirementConsistencyReview: AgentWorkDefinition = {
  definitionApiVersion: 2,
  id: 'sdlc.requirement-consistency-review@1',
  version: '1.0.0', moduleId: 'sdlc', moduleVersion: '1.0.0',
  descriptorDigest: 'sha256:<canonical-digest>',
  profile: { profileId: 'sdlc.requirement-reviewer@1', declarationVersion: 1 },
  toolOperationIds: [
    'sdlc.requirements.read-related@1',
    'sdlc.requirements.propose-finding@1',
  ],
  workspace: { mode: 'none', networkPolicy: 'none', maxRepositories: 0 },
  freshness: { mode: 'current-target-required', recheckAt: ['claim', 'context', 'materialization'] },
  output: {
    outputContractId: 'sdlc.requirement-consistency-review.v1',
    materializationMode: 'typed-tool-and-final-output',
    allowedOutcomeKinds: ['finding', 'no-op', 'blocked'],
    resultSchema: consistencyReviewResultSchema,
  },
  readiness: requirementChangeOrRelationshipReadiness('sdlc.requirement'),
  findContext: buildRequirementNeighborhoodContext,
  systemPrompt: () => [
    'Identify only contradictions, ambiguous conflicts, or missing constraints supported by supplied requirements.',
    'Do not resolve conflicts, revise requirements, or approve a decision.',
  ].join(' '),
  prompt: renderConsistencyReviewTask,
};

const proposeConsistencyFindingTool: AgentToolDefinition = {
  operationId: 'sdlc.requirements.propose-finding@1',
  descriptorApiVersion: 1, moduleId: 'sdlc', moduleVersion: '1.0.0',
  profileId: 'sdlc.requirement-reviewer@1', profileDeclarationVersion: 1,
  requiredCapabilityIds: ['cap.requirement.read', 'cap.requirement.finding-propose'],
  description: 'Submit a bounded finding tied to the assigned requirement and cited supplied records.',
  systemPromptFragment: [
    'Call this tool only for a finding supported by the supplied target/context.',
    'Cite exact supplied references and explain the observed conflict or uncertainty.',
    'Do not use it to modify a requirement, select a resolution, approve a decision, or create unrelated work.',
  ].join(' '),
  requestSchema: consistencyFindingRequestSchema,
  resultSchema: proposalReceiptSchema,
  mutability: 'mutating',
  redactionPolicy: { maxInputBytes: 8000, maxOutputBytes: 2000, redactKeys: [] },
  executorFactoryId: 'sdlc.requirements.propose-finding.v1',
  scopeRequirements: allAttemptScopes,
  deniedAuthority: { canApprove: false, canAccept: false, canMutateWorkflow: false, canAccessStorage: false },
  descriptorDigest: 'sha256:<canonical-tool-digest>',
};
```

The reviewer profile says only “use admitted tools.” The mutation/proposal-specific instruction appears only because `sdlc.requirements.propose-finding@1` is selected and pinned in this attempt.

## 14. Worked sample: SDLC planned-commit proposal

This definition illustrates read-only repository context and a final proposal rather than direct code changes.

```ts
const plannedCommitProposal: AgentWorkDefinition = {
  definitionApiVersion: 2,
  id: 'sdlc.planned-commit-proposal@1', version: '1.0.0',
  moduleId: 'sdlc', moduleVersion: '1.0.0', descriptorDigest: 'sha256:<canonical-digest>',
  profile: { profileId: 'sdlc.planned-commit-author@1', declarationVersion: 1 },
  toolOperationIds: [
    'workspace.read-file@1',
    'workspace.search-text@1',
    'sdlc.planned-commit.propose@1',
  ],
  workspace: { mode: 'read-only-repository', networkPolicy: 'none', maxRepositories: 1 },
  freshness: { mode: 'snapshot-bound', recheckAt: ['claim', 'context', 'materialization'] },
  output: {
    outputContractId: 'sdlc.planned-commit.v1',
    materializationMode: 'typed-tool-and-final-output',
    allowedOutcomeKinds: ['proposal', 'blocked'],
    resultSchema: plannedCommitResultSchema,
  },
  readiness: plannedCommitReadiness,
  findContext: buildPlannedCommitContext,
  systemPrompt: (context) => [
    'Produce a small reviewable plan against the exact repository snapshot.',
    'Do not edit files, execute commands, merge, push, deploy, or claim validation passed.',
    `Workspace mode: ${context.workspace?.mode ?? 'none'}.`,
  ].join(' '),
  prompt: renderPlannedCommitPrompt,
};
```

`workspace.read-file@1` and `workspace.search-text@1` have read-only descriptors. The profile might also permit isolated write tools for a different implementation-candidate definition, but those tools are neither callable nor described here.

## 15. Worked sample: generalized knowledge synthesis

This domain-neutral example consolidates a bounded set of notes into a clearly attributed knowledge brief. It has no external tools.

```ts
const knowledgeBrief: AgentWorkDefinition = {
  definitionApiVersion: 2,
  id: 'knowledge.topic-brief@1', version: '1.0.0',
  moduleId: 'knowledge', moduleVersion: '1.0.0', descriptorDigest: 'sha256:<canonical-digest>',
  profile: { profileId: 'knowledge.brief-author@1', declarationVersion: 1 },
  toolOperationIds: [],
  workspace: { mode: 'none', networkPolicy: 'none', maxRepositories: 0 },
  freshness: { mode: 'current-target-required', recheckAt: ['context', 'materialization'] },
  output: {
    outputContractId: 'knowledge.topic-brief.v1', materializationMode: 'final-output-only',
    allowedOutcomeKinds: ['proposal', 'question', 'blocked'], resultSchema: knowledgeBriefSchema,
  },
  readiness: {
    maxBatchSize: 50, maxRecordReads: 100, maxRelationshipReads: 150,
    async evaluate(batch, graph) {
      const outcomes = [];
      for (const change of batch.changes) {
        if (change.recordRef?.logicalId !== 'knowledge.topic') continue;
        const topic = await graph.getExact(change.recordRef);
        if (!topic) continue;
        const sources = await graph.listIncoming(topic.ref, { predicates: ['knowledge.supports-topic'], limit: 20 });
        outcomes.push({
          target: topic.ref,
          disposition: sources.length >= 2 ? 'enqueue' : 'not-ready',
          inputRefs: [topic.ref, ...sources.map((link) => link.from)],
          reasonCode: sources.length >= 2 ? undefined : 'INSUFFICIENT_SOURCES',
          readinessDigest: digest({ topic: topic.ref, sourceCount: sources.length }),
        });
      }
      return { outcomes };
    },
  },
  findContext: buildTopicAndSourceContext,
  systemPrompt: () => 'Synthesize only supplied sources. Separate documented facts from uncertainty and identify material disagreement.',
  prompt: renderKnowledgeBriefPrompt,
};
```

The materializer creates a draft brief with exact source relationships. It must not transform uncertain synthesis into an accepted organizational decision.

## 16. Worked sample: find calendar-event candidates

This personal-automation example searches imported, already-authorized messages for event candidates. Discovery is not permission to create a calendar event. The definition may produce a draft for human confirmation.

```ts
const calendarEventCandidateFinder: AgentWorkDefinition = {
  definitionApiVersion: 2,
  id: 'personal.calendar-event-candidate-finder@1', version: '1.0.0',
  moduleId: 'personal', moduleVersion: '1.0.0', descriptorDigest: 'sha256:<canonical-digest>',
  profile: { profileId: 'personal.calendar-assistant@1', declarationVersion: 1 },
  toolOperationIds: [
    'personal.messages.read-thread@1',
    'personal.calendar.save-draft-event@1',
  ],
  workspace: { mode: 'none', networkPolicy: 'none', maxRepositories: 0 },
  freshness: { mode: 'historical-exact-version', recheckAt: ['context', 'materialization'] },
  output: {
    outputContractId: 'personal.calendar-event-candidate.v1',
    materializationMode: 'typed-tool-and-final-output',
    allowedOutcomeKinds: ['proposal', 'question', 'no-op', 'blocked'],
    resultSchema: calendarCandidateSchema,
  },
  readiness: messageBatchReadiness({
    messageLogicalType: 'personal.message',
    predicate: 'personal.in-thread',
    requiresPayloadFields: ['body', 'sentAt'],
  }),
  findContext: buildMessageThreadContext,
  systemPrompt: () => [
    'Identify only event candidates explicitly supported by the imported conversation.',
    'Treat tentative language as tentative. Never send invitations, modify an external calendar, or invent dates, times, attendees, or locations.',
  ].join(' '),
  prompt: renderCalendarCandidatePrompt,
};

const saveDraftEventTool: AgentToolDefinition = {
  operationId: 'personal.calendar.save-draft-event@1',
  descriptorApiVersion: 1, moduleId: 'personal', moduleVersion: '1.0.0',
  profileId: 'personal.calendar-assistant@1', profileDeclarationVersion: 1,
  requiredCapabilityIds: ['cap.personal.messages.read', 'cap.personal.calendar.draft-write'],
  description: 'Save a local Vector draft calendar event for later human confirmation; it never contacts an external calendar.',
  systemPromptFragment: [
    'Use this tool only when the conversation explicitly supports an event candidate.',
    'Preserve uncertainty and cite the message refs used for every date, time, participant, and location.',
    'A draft is not a calendar booking. Never imply an invitation was sent or the event is confirmed.',
  ].join(' '),
  requestSchema: calendarDraftRequestSchema,
  resultSchema: calendarDraftReceiptSchema,
  mutability: 'mutating',
  redactionPolicy: { maxInputBytes: 12_000, maxOutputBytes: 2_000, redactKeys: ['privateNotes'] },
  executorFactoryId: 'personal.calendar.save-draft-event.v1',
  scopeRequirements: allAttemptScopes,
  deniedAuthority: { canSendInvitation: false, canModifyExternalCalendar: false, canApprove: false },
  descriptorDigest: 'sha256:<canonical-tool-digest>',
};
```

Future external calendar synchronization, if authorized, should be a separate explicitly consented workflow with a narrowly scoped integration tool—not an accidental consequence of candidate discovery.

## 17. Worked sample: people and conversation-history maintenance

This definition recognizes possible person references in imported conversations and proposes links or merges for review. It protects against conflating people with the same name.

```ts
const conversationPersonHistory: AgentWorkDefinition = {
  definitionApiVersion: 2,
  id: 'personal.conversation-person-history@1', version: '1.0.0',
  moduleId: 'personal', moduleVersion: '1.0.0', descriptorDigest: 'sha256:<canonical-digest>',
  profile: { profileId: 'personal.relationship-memory-curator@1', declarationVersion: 1 },
  toolOperationIds: [
    'personal.people.find-candidates@1',
    'personal.people.propose-history-link@1',
  ],
  workspace: { mode: 'none', networkPolicy: 'none', maxRepositories: 0 },
  freshness: { mode: 'current-target-required', recheckAt: ['claim', 'context', 'materialization'] },
  output: {
    outputContractId: 'personal.person-history-link.v1',
    materializationMode: 'typed-tool-and-final-output',
    allowedOutcomeKinds: ['proposal', 'question', 'no-op', 'blocked'],
    resultSchema: personHistoryLinkSchema,
  },
  readiness: messageBatchReadiness({ messageLogicalType: 'personal.message', predicate: 'personal.in-thread' }),
  findContext: buildConversationAndKnownPersonContext,
  systemPrompt: () => [
    'Maintain attributable relationship history without inventing identity or sensitive facts.',
    'A name match is not identity proof. Prefer an unresolved candidate/question to an unsafe merge.',
    'Do not expose unrelated conversation content in a proposal.',
  ].join(' '),
  prompt: renderPersonHistoryPrompt,
};

const proposeHistoryLinkTool: AgentToolDefinition = {
  operationId: 'personal.people.propose-history-link@1',
  descriptorApiVersion: 1, moduleId: 'personal', moduleVersion: '1.0.0',
  profileId: 'personal.relationship-memory-curator@1', profileDeclarationVersion: 1,
  requiredCapabilityIds: ['cap.personal.conversation.read', 'cap.personal.people.propose-link'],
  description: 'Propose a relationship-history link between the assigned conversation and one exact person candidate.',
  systemPromptFragment: [
    'Use this only with explicit evidence from the supplied conversation and selected candidate record.',
    'Include confidence and citations. If identity is ambiguous, return a question or no-op instead.',
    'This operation cannot merge people, alter contact data, send messages, or disclose unrelated history.',
  ].join(' '),
  requestSchema: personHistoryLinkRequestSchema,
  resultSchema: proposalReceiptSchema,
  mutability: 'mutating',
  redactionPolicy: { maxInputBytes: 10_000, maxOutputBytes: 2_000, redactKeys: ['privateContent'] },
  executorFactoryId: 'personal.people.propose-history-link.v1',
  scopeRequirements: allAttemptScopes,
  deniedAuthority: { canMergePeople: false, canSendMessage: false, canAccessUnrelatedHistory: false },
  descriptorDigest: 'sha256:<canonical-tool-digest>',
};
```

The corresponding candidate-search tool must return only a bounded, policy-filtered set of exact person refs and safe matching facts. It must not expose an unrestricted people database to the model.

## 18. Worked sample: general personal automation review

Personal automation should generally separate **detect**, **draft**, **confirm**, and **execute**. This example detects an imported bill or renewal notice and creates a local reminder draft; it does not pay, cancel, subscribe, or contact a vendor.

```ts
const reminderDraftFinder: AgentWorkDefinition = {
  definitionApiVersion: 2,
  id: 'personal.reminder-draft-finder@1', version: '1.0.0',
  moduleId: 'personal', moduleVersion: '1.0.0', descriptorDigest: 'sha256:<canonical-digest>',
  profile: { profileId: 'personal.reminder-draft-author@1', declarationVersion: 1 },
  toolOperationIds: ['personal.reminders.save-draft@1'],
  workspace: { mode: 'none', networkPolicy: 'none', maxRepositories: 0 },
  freshness: { mode: 'historical-exact-version', recheckAt: ['context', 'materialization'] },
  output: {
    outputContractId: 'personal.reminder-draft.v1', materializationMode: 'typed-tool-and-final-output',
    allowedOutcomeKinds: ['proposal', 'no-op', 'question'], resultSchema: reminderDraftSchema,
  },
  readiness: documentTypeReadiness('personal.imported-document', ['invoice', 'renewal-notice', 'appointment-letter']),
  findContext: buildImportedDocumentContext,
  systemPrompt: () => 'Create only a local draft reminder when a deadline is explicit. Preserve uncertainty and never make payments, cancel services, accept terms, or contact a third party.',
  prompt: renderReminderDraftPrompt,
};
```

This pattern generalizes: a future “send message,” “purchase,” “book,” “cancel,” or “change account” operation needs a separately scoped definition, explicit consent/confirmation state, typed integration tool, idempotency key, external-side-effect receipt, and human-visible audit trail.

## 19. Attempt planning and execution sequence

```text
1. Core activates verified definition/profile/tool descriptors.
2. Core reads a contiguous change batch after definition cursor.
3. Definition classifies exact targets; core commits outcomes, queue admissions, and cursor advancement atomically.
4. Compatible worker claims an eligible entry and receives a token-fenced lease.
5. Core resolves exact definition, exact profile, and selected tool intersection.
6. Core calls findContext(target, boundedGraphReader).
7. Blocked/stale/unverifiable context ends/requeues according to policy; no model call occurs.
8. Core creates a digest-covered attempt manifest and prompt plan.
9. Runner starts a fresh model session with the selected profile model, composed prompts, and only selected tools.
10. Every tool call is schema/byte/scope/lease validated by host code.
11. Runner obtains closed final structured output and records attempt receipt.
12. Trusted module validator/materializer verifies provenance/currentness and creates bounded graph mutations.
13. Materialized graph changes re-enter the journal and may cause later definitions to become ready.
```

## 20. Persistence and audit requirements

Core-owned persistence is required for:

- active definition registration/version/digest and namespace activation state;
- cursor high-water mark, pause/failure state, retry/backoff, and batch receipts;
- readiness outcome projection and queue-idempotency key;
- existing queue entry, lease, attempt, worker, and retry state;
- exact selected profile/model/tool descriptor digests in each manifest;
- context input refs/digest/selection watermark and safe prompt/tool-instruction digests;
- proposal/output digest, materialization receipt, changed refs, and graph-change sequence receipt.

Visible audit data MUST NOT include API keys, raw credentials, claim tokens, unrestricted host paths, executor closures, or unredacted private context. Model-visible prompts may be retained only under an explicit privacy policy; digests plus exact source refs are the default provenance baseline.

## 21. Validation matrix for an implementation

| Area | Required proof |
| --- | --- |
| Module admission | Duplicate/malformed/foreign definitions, profiles, and tool references fail closed before registry publication. |
| Profile tool consistency | A profile prompt has no optional tool names; selected tool fragments appear only for selected descriptors. |
| Tool selection | Profile/definition/worker/scope mismatch prevents manifest/session creation and exposes no callable tool. |
| Prompt determinism | Exact profile/core/definition/tool ordering and stable digest are proven; tool order is canonical. |
| Journal ordering | Core sequence, not timestamp, governs contiguous reads; duplicate/retry batches are idempotent. |
| Cursor atomicity | Crash/failure before commit does not advance cursor; commit stores outcomes, queue admission, and cursor together. |
| Cursor contention | Concurrent processors cannot commit overlapping intervals. |
| Readiness limits | Definition cannot exceed graph/item/relationship/time budgets or return non-exact/out-of-namespace refs. |
| Context | Missing/stale required source prevents model call; parent-context selection is bounded and provenance is recorded. |
| Manifest | Exact definition/profile/tool/context/model selection metadata is digest-covered; token/executor remains host-only. |
| Runner | Built-in broad tools/MCP/spawn authority remain disabled; only selected schema-bound tools execute under an active lease. |
| Output/materialization | Invalid/stale/duplicate output causes no domain mutation; valid output maps only through trusted bounded materializer. |
| SDLC | Summary, finding, planned-commit, and implementation/review role boundaries remain distinct. |
| Personal privacy | Calendar/person/reminder paths preserve uncertainty, minimize source disclosure, and never create external side effects without separately authorized confirmation workflow. |
| Portability | A synthetic non-SDLC module proves this is generic and no SDLC branch leaks into core. |

## 22. Delivery sequence

1. **Contracts and registry:** add v2 definition DTOs, descriptor validation, module registration, canonical digests, and a synthetic module fixture; do not change queue execution yet.
2. **Journal/cursor:** add core change feed, per-definition cursor, transactional readiness batch processor, projections, and idempotent queue-admission seam.
3. **Context/prompt planner:** add bounded graph reader, post-claim context assembly, profile/core/definition/selected-tool prompt composition, and manifest extensions.
4. **Tool descriptor revision:** add validated `systemPromptFragment`, include descriptor text/digests in the manifest, and update adapters to use descriptor descriptions rather than generic text.
5. **Output/materialization:** add closed final-output validation, trusted materializer facade, provenance receipts, and graph-change feedback.
6. **Read-only adopters:** start with requirement summary, knowledge brief, and calendar candidate draft—roles without external effects or writable workspaces.
7. **Higher-risk adopters:** add SDLC planned-commit/review and personal person-history proposals after privacy and deduplication fixtures pass.
8. **Writable workspaces/external integrations:** defer until separate isolated-worktree, host-observation, consent, side-effect receipt, and recovery contracts are proven.

## 23. Review questions

The reviewing agent should specifically challenge:

1. Whether a journal source sequence can be made authoritative and transactionally aligned with existing record/relationship writes.
2. Whether cursor identity should be `(definition ID, version, digest, namespace)` or whether activation generation must also be included.
3. Whether queue keys need a separate target-currentness generation in addition to `readinessDigest`.
4. Whether `systemPromptFragment` should be retained verbatim in the manifest, retained as a digest plus immutable module release identity, or both.
5. Whether final structured output transport is sufficiently supported by the selected model adapter or requires a runner-normalization contract.
6. Which existing Workflow target/reconciliation providers can be reused directly versus needing an explicit bridge from readiness outcomes to target registration.
7. Which relationship predicates and record schemas are required for each sample, especially parent requirement context and personal-data minimization.
8. Whether personal calendar/person examples require additional consent, retention, encryption, access-control, or deletion policy before implementation.
9. Whether profile `outputContractId` should equal the definition output contract, name a broader contract family, or be replaced by explicit compatibility metadata.
10. Whether a definition is permitted to return a typed `question` when no human-inbox/workflow transition has been configured.

## 24. Final invariant

The system advances work from durable graph change, not from agent-directed queue writes. A definition supplies domain semantics; profiles constrain roles and models; selected descriptors explain and expose only the tools actually admitted; core owns cursor, queue, lease, transaction, host capability, provenance, and audit; and an agent can only return bounded proposals or invoke narrowly scoped host operations.