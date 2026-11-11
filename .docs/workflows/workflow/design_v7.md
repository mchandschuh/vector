> **Historical review artifact — superseded.** The adopted stable normative AgentWorkDefinition design is [`agent_work_definition_detailed_design.md`](./agent_work_definition_detailed_design.md). This artifact remains preserved for review history and does not define the active Phase 09 schedule.

# AgentWorkDefinition — Detailed Design v7

**Status:** Proposed architecture and Phase 09 amendment for implementation review. This document is not authoritative until adopted through the Phase 09 amendment step described below.

**Review artifact:** `design_v7.md`

**Proposed stable normative location after approval:**
`.docs/workflows/workflow/agent_work_definition_detailed_design.md`

**Supersession policy after approval:** `design.md`, `design_v2.md`, `design_v3.md`, `design_v4.md`, and this versioned review artifact remain historical design records and receive a short header pointing to the stable normative document. Phase steps cite the stable normative path, not a moving `design_vN.md` filename.

**Phase 09 status rule:** this document does not retroactively change the status or completion contract of P9-43. At adoption time the implementation must inspect the current dossier and long-lived Phase 09 ledger. If P9-43 is not yet `proven`, complete it under its original contract first. If it has since become `proven`, record its exact commit/evidence and proceed. In either case, P9-01 through P9-43 are not rewritten by this amendment.

**Primary goal:** make model-backed work a generic **descriptor-driven agent-work** capability with trusted module handlers, while preserving Workflow as the owner of durable generic coordination.

**Related repository contracts and planning artifacts:**

- [Workflow module detailed design](./workflow_module_detailed_design.md)
- [Phase 09 planning](../sdlc/phases/09/planning.md)
- [Phase 09 todo / delivery ledger](../sdlc/phases/09/todo.md)
- [Phase 09 readiness and invalidation](../sdlc/phases/09/readiness-and-invalidation.md)
- [Phase 09 audit matrix](../sdlc/phases/09/audit-matrix.md)
- [Workflow reconciliation service](../../../src/core/workflow/WorkflowReconciliationService.ts)
- [Workflow context service](../../../src/core/workflow/WorkflowContextService.ts)
- [Workflow target service](../../../src/core/workflow/WorkflowTargetService.ts)
- [Core Workflow contracts](../../../src/core/workflow/contracts.ts)
- [Domain module contract](../../../src/core/modules/domainModule.ts)
- [Phase 09 step-protocol checker](../../../scripts/check_phase9_step_protocol.js)

---

## 1. Review basis and v7 disposition

This revision incorporates the implementation-agent review of `design_v5.md`, the accepted v6 consistency refinements, and the subsequent AgentWorkDefinition locality/readiness/prompt-factory design discussion. It rechecks the affected contracts against the supplied Phase 09 planning package. The review's overall verdict is accepted: the architecture is directionally sound, but the first-slice integration must make existing Workflow authority unambiguous and must define the atomic persistence seam rather than assuming existing public services can be composed transactionally.

The central invariant remains:

> Modules supply trusted domain semantics; Workflow owns durable, generic mechanics.

v7 retains that rule and closes the remaining consistency gap for the first slice:

> AgentWorkDefinition discovers **which exact Workflow targets should be registered or reevaluated**. The existing `WorkflowReadinessProvider` remains the sole authority that decides whether those targets are `auto-dispatch` / queue eligible.

#### 1.1 Disposition of v7 follow-up guidance

| ID | Follow-up guidance | v7 disposition | Rationale |
| --- | --- | --- | --- |
| **R7-1** | Avoid duplicating semantic readiness between AgentWorkDefinition and `WorkflowReadinessProvider` | **Adopted; architectural simplification** | `WorkflowReadinessProvider` is already the domain-semantic eligibility abstraction. AgentWorkDefinition no longer defines a second readiness API. A definition binds an existing provider or colocates a local provider implementation that core adapts into the existing registry. |
| **R7-2** | Permit one-file definitions containing bespoke readiness and other work-specific components | **Adopted; authoring contract** | A module may export one `AgentWorkDefinitionContribution` containing static definition data plus local trusted implementations. Core admission normalizes that bundle into a canonical descriptor and existing registries/adapters. |
| **R7-3** | Add both async `systemPrompt(context)` and async `prompt(context)` factories | **Adopted; required first-slice prompt contract** | Both factories receive the same immutable bounded post-claim prompt context, are invoked exactly once in deterministic order, and return context-sensitive prompt text without additional graph/storage/network authority. Their restricted arguments are not a JavaScript sandbox: first-slice purity is a trusted-module policy and admission/audit obligation, so ambient imports or I/O remain prohibited by reviewable module policy rather than runtime confinement. |
| **R7-4** | Keep reusable direct `WorkflowReadinessProvider` contributions first-class | **Adopted** | Readiness is not intrinsically agentic. Existing deterministic workflows and agent work should continue to share the same generic Workflow provider abstraction. |
| **R7-5** | Resolve readiness providers by exact ID **and version** | **Adopted; correctness requirement** | Persisted `WorkflowTarget.providerVersion` must actually pin the executable readiness semantics. The registry/API must not choose a different installed version merely because provider IDs match. |

The two v6 consistency refinements remain normative: authoritative readiness evaluation occurs inside the atomic P9-49 unit of work, and the adopted design must remain structured, navigable Markdown.

#### 1.2 Prior accepted choices retained

The following v4 corrections remain unchanged unless this document explicitly narrows them:

- descriptor + trusted-handler + generic Workflow composition;
- exact existing `WorkflowTargetProvider` reuse;
- existing `WorkflowContextService` as the sole durable context lifecycle;
- profile-primary/model-index-0 only;
- no new execution-policy registry;
- only `from-current-head` and `from-sequence` bootstrap modes;
- selected-tool-only model-facing prompt fragments;
- normalized final output before trusted materialization;
- final-output-only first-slice materialization;
- L0–L2 as the Milestone D capability boundary;
- generic typed human-question routes;
- no generic graph mutation tool;
- graph-change/materialization feedback;
- writable P8 implementation migration is not a Milestone D requirement;
- synthetic non-SDLC portability proof;
- exact conditional exemption for `audit.phase8-final-gate`.

#### 1.3 Additional Phase 09 package correction retained

The Phase 8 aggregate exemption rule remains:

- `audit.phase8-real-agent-javascript` may remain `BLOCKED`;
- `audit.phase8-real-agent-python` may remain `BLOCKED`;
- `audit.phase8-final-gate` may remain `BLOCKED` **if and only if** every blocker reported by that gate is exclusively one or both of those two permitted IDs.

Any additional final-gate blocker is non-exempt.

---

## 2. Executive summary

Vector needs one reusable abstraction for model-backed work without creating a second scheduler, a second context lifecycle, or a second semantic readiness system.

The v7 design makes an important distinction between **source authoring** and **normalized runtime contracts**:

```text
module-owned AgentWorkDefinitionContribution
        ↓ trusted admission / normalization
canonical AgentWorkDefinitionDescriptor
        +
existing WorkflowTargetProvider / WorkflowReadinessProvider registrations
        +
trusted AgentWork component registry
```

A module author may therefore keep an entire work class in one TypeScript or JavaScript file—including bespoke target resolution, bespoke Workflow readiness, target discovery, context selection, async system/task prompt factories, validation, materialization, and question routing—without forcing Workflow core to learn a second set of runtime concepts.

A definition may also reuse an existing target/readiness provider instead of supplying local implementations.

The first-slice control flow is:

```text
domain graph mutation
        ↓
core graph-change journal
        ↓
descriptor trigger filter
        ↓
trusted target-discovery component
        ↓
register / refresh / dirty exact Workflow target
        ↓
exact WorkflowTargetProvider
        ↓
exact WorkflowReadinessProvider
        ↓
existing Workflow reconciliation / projection / queue
        ↓
worker claim + fenced lease
        ↓
bounded AgentWork context selection
        ↓
existing WorkflowContextService lifecycle
        ↓
await systemPrompt(context)
await prompt(context)
        ↓
profile + core authority instructions + selected-tool fragments
        ↓
restricted model session
        ↓
normalized structured final output
        ↓
trusted validator / materializer
        ↓
graph mutation + causation receipt
        ↓
journal feedback
```

`WorkflowReadinessProvider` remains the **only semantic dispatch-readiness authority**. AgentWork target discovery identifies work that should be registered or reevaluated; it never independently decides queue eligibility.

The descriptor remains canonical and serializable. Executable functions are pinned by stable component identity plus exact verified module release and are never serialized into the descriptor digest.

No model or module writes queue rows directly. No model receives generic graph mutation authority. No new scheduler, queue, lease system, worker protocol, or durable context service is introduced.

---

## 3. Terminology

The words **MUST**, **MUST NOT**, **SHOULD**, **SHOULD NOT**, and **MAY** are normative.

| Term | Meaning |
| --- | --- |
| **AgentWorkDefinitionContribution** | Module-authoring bundle for one work class. It may contain canonical static definition data plus colocated local trusted implementations. It is not itself persisted as executable JSON. |
| **AgentWorkDefinitionDescriptor** | Immutable canonical normalized data produced by admission from a contribution. It contains identities/bindings, never executable functions. |
| **Local component** | Trusted executable implementation colocated with a contribution and named by a stable `componentId`; exact module release pins its executable semantics. |
| **Existing provider binding** | Exact reference to a separately contributed existing Workflow provider by provider ID/version. |
| **Definition-local provider binding** | A local target/readiness implementation that admission exposes through the existing Workflow provider registry using the definition's exact Workflow provider identity. |
| **Workflow provider identity** | Exact `{ providerId, providerVersion }` carried by a `WorkflowTarget` and used for both target/readiness provider resolution in the first slice. |
| **Workflow readiness provider** | Existing authoritative domain semantic evaluator that returns `WorkflowReadinessDecision`. It remains the sole dispatch-readiness authority. |
| **Target discovery** | AgentWork-specific mapping from graph-journal changes to exact refs that should be registered/refreshed/marked dirty. It is not readiness evaluation. |
| **Prompt context** | Immutable bounded post-claim context supplied to both async prompt factories. It contains safe semantic facts/provenance but no graph/storage/queue authority. |
| **System prompt factory** | Trusted async `systemPrompt(context)` function returning work-specific system instructions derived from bounded context. |
| **Task prompt factory** | Trusted async `prompt(context)` function returning the task/request text derived from the same bounded context. |
| **Tool descriptor** | Existing trusted schema-bound host operation declaration, extended with bounded selected-tool instruction text. |
| **Change journal** | Core-owned ordered durable feed of committed semantic record/relationship changes. |
| **Activation** | Namespace-scoped operational enabling of one exact definition release. |
| **Cursor** | Last contiguous graph-change sequence durably processed by one activation. |
| **Raw session completion** | Adapter-owned terminal provider/session payload before AgentWork output normalization. |
| **Final output** | Normalized schema-validated attempt result; untrusted until a trusted validator/materializer accepts it. |
| **Materializer** | Trusted domain code mapping one validated output into bounded generic mutations. |
| **Question route** | Trusted typed mapping from a `question` result into a human-wait artifact and response path. |
| **Module release binding** | Exact module ID/version/source integrity pinning local executable components. |

---

## 4. Goals

The design MUST support:

1. adding a new class of agent work without adding role-specific scheduler branches to Workflow core;
2. immutable/versioned definition behavior;
3. exact target/input provenance;
4. journal-driven asynchronous discovery;
5. reuse of existing Workflow target, readiness, queue, claim, lease, context and session machinery;
6. bounded trusted domain semantics;
7. tool-accurate prompts;
8. normalized structured final output;
9. trusted materialization only;
10. human-question suspension/resume without keeping a model session alive;
11. non-SDLC portability proof;
12. deterministic restart/replay of AgentWork discovery/cursor state within the guarantees actually implemented;
13. later compatibility with a long-running `vector-server` / replaceable worker topology without making that topology a Phase 09 requirement.

---

## 5. First-slice non-goals and explicit deferrals

The first AgentWorkDefinition slice does **not** provide:

- model-chain fallback;
- a new execution-policy registry;
- race-safe `scan-current` bootstrap;
- historical module executable recovery after a release is physically removed;
- general semantic/vector context retrieval;
- writable-worktree migration as a Milestone D requirement;
- arbitrary external side effects;
- generic MCP admission;
- arbitrary shell authority;
- active-active Workflow servers;
- repo-less Workflow targets if the current `WorkflowTarget` contract cannot represent them without a separate core migration.

These are explicit deferrals, not accidental omissions.

---

## 6. Ownership model

| Concern | Owner |
| --- | --- |
| Trusted module verification and registry generation | Core |
| Contribution normalization / descriptor validation / digest | Core |
| Local component implementations | Trusted module release |
| Exact Workflow provider identity | Definition descriptor + core admission |
| Mapping journal changes to affected target refs | AgentWork target-discovery component |
| Existing target resolution | `WorkflowTargetProvider` |
| Semantic dispatch readiness | **`WorkflowReadinessProvider` only** |
| Existing target registration/reconciliation/projection | Workflow core |
| Atomic AgentWork batch commit | Internal generic core transaction coordinator / one unit of work |
| Queue, claims, leases, attempts | Workflow core |
| Profile/model/capability ceiling | Existing Workflow profile |
| Selected tool subset | Definition + core intersection |
| Tool schemas/executor authority | Existing `AgentToolDefinition` / runner |
| Context semantic selection | Local/reused AgentWork context component |
| Durable context/lease lifecycle | Existing `WorkflowContextService` |
| Work-specific system text | Async `systemPrompt(context)` local component |
| Work-specific task text | Async `prompt(context)` local component |
| Core authority/safety prompt sections | Core planner |
| Selected-tool prompt fragments | Exact selected tool descriptors |
| Provider/model invocation | Existing runner/adapter |
| Structured-output normalization | Generic AgentWork normalizer |
| Domain validation/materialization | Trusted local/reused validator/materializer + generic mutation facade |
| Human authority | Existing domain/human mechanisms |
| Audit/provenance | Core + focused audit owners |

---

## 7. Canonical definition descriptor v7

The normalized descriptor is intentionally data-only. It is what core canonicalizes, digests, persists/inspects, and pins into attempt provenance.

```ts
interface AgentWorkDefinitionDescriptor {
  readonly definitionApiVersion: 7;

  readonly definitionId: string;
  readonly definitionVersion: string;
  readonly moduleRelease: AgentWorkModuleReleaseBinding;
  readonly descriptorDigest: `sha256:${string}`;

  readonly workflow: {
    /** Identity written into / required by WorkflowTarget. */
    readonly providerId: string;
    readonly providerVersion: string;

    readonly targetProvider:
      | { readonly kind: 'existing-provider' }
      | {
          readonly kind: 'definition-local';
          readonly componentId: string;
        };

    readonly readinessProvider:
      | { readonly kind: 'existing-provider' }
      | {
          readonly kind: 'definition-local';
          readonly componentId: string;
        };
  };

  readonly profile: {
    readonly profileId: string;
    readonly declarationVersion: number;
  };

  readonly modelSelection: {
    readonly mode: 'profile-primary';
    readonly modelIndex: 0;
  };

  readonly triggers: AgentWorkTriggerPolicy;
  readonly targets: AgentWorkTargetPolicy;
  readonly graphAccess: AgentWorkGraphAccessPolicy;
  readonly bounds: AgentWorkBounds;

  readonly targetDiscovery?: {
    readonly componentId: string;
  };

  readonly context: {
    readonly componentId: string;
  };

  readonly prompts: {
    readonly systemPromptComponentId: string;
    readonly promptComponentId: string;
  };

  readonly toolOperationIds: readonly string[];
  readonly workspace: AgentWorkspaceRequirement;
  readonly freshness: AgentWorkFreshnessPolicy;

  readonly scheduling: {
    readonly priorityClass: 'background' | 'normal' | 'expedite';
  };

  readonly output: AgentWorkOutputContract;

  readonly validation?: {
    readonly componentId: string;
  };

  readonly materialization?: {
    readonly componentId: string;
  };

  readonly questionRoute?: AgentWorkQuestionRoute;

  readonly loopControl: {
    readonly requireMaterialDiscoveryChangeForSelfReevaluation: true;
  };
}
```

## 7.1 Definition identity

`definitionId` MUST NOT encode a semantic version:

```text
definitionId      = sdlc.requirement-author
definitionVersion = 1.0.0
```

`definitionApiVersion` versions the normalized core contract.

## 7.2 One Workflow provider identity per first-slice work class

Current `WorkflowTarget` semantics couple a target to `providerId/providerVersion`, and `WorkflowReadinessService` resolves readiness from that provider identity. The first slice therefore uses one exact Workflow provider identity for the work class:

```text
AgentWorkDefinition
  → workflow.providerId/providerVersion
      ├─ WorkflowTargetProvider registration
      └─ WorkflowReadinessProvider registration
```

Either side may be supplied by an existing direct provider contribution or by a definition-local adapter, but the effective identities MUST match the exact definition binding.

Two active AgentWork definitions MUST NOT share the same exact Workflow provider identity unless existing Workflow target/queue/attempt identity has been extended to distinguish their work-class identity.

## 7.3 Exact readiness-provider version resolution

The current provider registry shape `resolve(providerId)` is insufficient for immutable AgentWork binding because a `WorkflowTarget` already carries `providerVersion`.

The first-slice contract becomes conceptually:

```ts
interface WorkflowReadinessProviderRegistry {
  resolve(
    providerId: string,
    providerVersion: string,
  ): WorkflowReadinessProvider;
}
```

and `WorkflowReadinessService.evaluate(target)` resolves with both exact fields.

The same exact-version rule applies to target-provider resolution wherever the current registry/API does not already enforce it.

A provider ID match with a version mismatch is unavailable, not a fallback candidate.

## 7.4 Descriptor digest

The descriptor digest covers canonical static data including:

- definition identity/version/API version;
- module release identity/integrity;
- exact Workflow provider identity;
- `existing-provider` versus `definition-local` source and local component IDs;
- profile/model binding;
- trigger/target/graph-access declarations;
- bounds;
- target-discovery/context/prompt component IDs;
- tool operation IDs;
- workspace/freshness/scheduling fields;
- output schema/contract identity;
- validator/materializer/question-route identities;
- loop controls.

Executable function bytes are not embedded in or serialized into the descriptor. Exact verified module release + component ID pins executable semantics.

---

## 8. Bundled contribution and single-file definition locality

The **authoring API** SHOULD optimize for locality even though the normalized runtime descriptor stays data-only.

A complete work class MUST be expressible as one module-owned contribution and MAY be implemented in one source file.

Conceptually:

```ts
interface AgentWorkDefinitionConfig {
  readonly definitionId: string;
  readonly definitionVersion: string;

  readonly profile: {
    readonly profileId: string;
    readonly declarationVersion: number;
  };

  readonly modelSelection: {
    readonly mode: 'profile-primary';
    readonly modelIndex: 0;
  };

  readonly triggers: AgentWorkTriggerPolicy;
  readonly targets: AgentWorkTargetPolicy;
  readonly graphAccess: AgentWorkGraphAccessPolicy;
  readonly bounds: AgentWorkBounds;
  readonly toolOperationIds: readonly string[];
  readonly workspace: AgentWorkspaceRequirement;
  readonly freshness: AgentWorkFreshnessPolicy;
  readonly scheduling: {
    readonly priorityClass: 'background' | 'normal' | 'expedite';
  };
  readonly output: AgentWorkOutputContract;
  readonly questionRoute?: AgentWorkQuestionRoute;
  readonly loopControl?: {
    readonly requireMaterialDiscoveryChangeForSelfReevaluation: true;
  };
}

type LocalComponent<T> = Readonly<{
  componentId: string;
  implementation: T;
}>;

type ExistingOrLocalProvider<T> =
  | Readonly<{ kind: 'existing-provider' }>
  | Readonly<{
      kind: 'definition-local';
      component: LocalComponent<T>;
    }>;

interface AgentWorkDefinitionContribution {
  /** Static authoring data normalized into AgentWorkDefinitionDescriptor. */
  readonly definition: AgentWorkDefinitionConfig;

  readonly workflow: {
    readonly providerId: string;
    readonly providerVersion: string;

    readonly targetProvider:
      ExistingOrLocalProvider<AgentWorkTargetProviderBody>;

    readonly readinessProvider:
      ExistingOrLocalProvider<AgentWorkReadinessProviderBody>;
  };

  readonly targetDiscovery?: LocalComponent<AgentWorkTargetDiscoveryHandler>;
  readonly context: LocalComponent<AgentWorkContextHandler>;

  /** Both are required, async, and receive the same bounded immutable context. */
  readonly systemPrompt: LocalComponent<AgentWorkSystemPromptFactory>;
  readonly prompt: LocalComponent<AgentWorkPromptFactory>;

  readonly validate?: LocalComponent<AgentWorkOutputValidator>;
  readonly materialize?: LocalComponent<AgentWorkMaterializer>;
  readonly questionRoute?: LocalComponent<AgentQuestionRouteHandler>;
}
```

The local provider bodies intentionally omit provider identity because admission supplies the descriptor's exact Workflow provider identity:

```ts
type AgentWorkTargetProviderBody = Omit<
  WorkflowTargetProvider,
  'providerId' | 'version'
>;

type AgentWorkReadinessProviderBody = Omit<
  WorkflowReadinessProvider,
  'providerId' | 'version'
>;
```

This gives a module author one readable file while preserving the existing runtime contracts.

## 8.1 Admission normalization

Core performs:

```text
AgentWorkDefinitionContribution
        ↓ validate all local/existing bindings
        ↓ assign exact provider identity to local provider bodies
        ↓ publish WorkflowTargetProvider adapter if local
        ↓ publish WorkflowReadinessProvider adapter if local
        ↓ publish trusted component registrations
        ↓ normalize data-only descriptor
        ↓ canonicalize / digest
        ↓ atomically publish registry generation
```

If any local component is missing, duplicated, foreign, incompatible, or fails validation, **none** of the contribution is published.

## 8.2 Existing providers remain first-class

Agent work does not monopolize Workflow readiness.

A definition may bind:

```ts
workflow: {
  providerId: 'sdlc.some-existing-provider',
  providerVersion: '1.0.0',
  targetProvider: { kind: 'existing-provider' },
  readinessProvider: { kind: 'existing-provider' },
}
```

or it may supply either/both provider bodies locally when an exact provider with the required identity does not already exist.

Existing direct module `workflowTargetProviders` and `workflowReadinessProviders` contributions remain supported for deterministic/non-agent workflows and shared semantics.

## 8.3 Definition-local readiness is an adapter, not a second readiness abstraction

A local readiness component implements the existing `WorkflowReadinessProvider` semantics:

```ts
interface AgentWorkReadinessProviderBody {
  evaluateReadiness(
    target: WorkflowTarget,
    records: WorkflowTargetRecordReader,
  ): Promise<WorkflowReadinessDecision>;

  findDirtyTargets(
    notification: WorkflowDirtyTargetNotification,
  ): Promise<readonly QualifiedRecordVersionRef[]>;
}
```

Admission wraps that body with the definition's exact provider ID/version and registers it with the existing readiness registry.

At runtime, `WorkflowReadinessService` cannot tell whether the provider originated as a direct module provider or a definition-local provider. That is intentional.

## 8.4 Source-file organization is not an authority boundary

Single-file authoring is an ergonomics feature only.

Colocation does **not** grant a component access to another component's runtime authority. Every implementation still receives only its declared bounded arguments/facades.

---

## 9. Module release availability and restart behavior

## 9.1 Exact release binding

```ts
interface AgentWorkModuleReleaseBinding {
  readonly moduleId: string;
  readonly moduleVersion: string;
  readonly sourceIntegrity: `sha256:${string}`;
  readonly releaseAvailability: 'resident-until-drained';
}
```

The first implementation supports only `resident-until-drained` during a running process.

A future design may add:

```text
resolvable-from-verified-artifact-store
```

only after Vector has a verified immutable module artifact repository capable of reconstructing historical executable handlers after restart/removal.

## 9.2 In-process lifecycle rule

A module release that owns definitions/handlers with active attempts MUST remain executable until those attempts reach a durable terminal disposition.

A definition/module release cannot be removed or hot-replaced while active attempts depend on it unless an authorized operator explicitly selects a disable mode that durably fails/releases those attempts.

Persisted identity proves provenance; it does not by itself promise historical code recovery.

## 9.3 Restart rebind rule

`resident-until-drained` does not mean process memory survives restart.

On startup, core MUST reconcile every nonterminal AgentWork attempt against its pinned:

```text
moduleId
moduleVersion
sourceIntegrity
definitionId/version/digest
handler identities
```

Core first attempts to verify/reload the exact currently installed module release. If the exact release and integrity are available, normal existing attempt/lease recovery rules MAY continue.

If the exact release is unavailable:

1. the old attempt MUST NOT compile new context;
2. the old attempt MUST NOT execute tools;
3. the old attempt MUST NOT accept/materialize a result;
4. any surviving lease/materialization authority is revoked/retired according to existing Workflow fencing semantics;
5. the attempt receives a durable bounded terminal/retry disposition such as `AGENT_WORK_MODULE_RELEASE_UNAVAILABLE_AFTER_RESTART`;
6. any future work is produced only by a **fresh** target reevaluation under an active current definition/release.

A newer module release MUST NOT impersonate or resume an older pinned attempt merely because handler IDs or definition IDs match.

This is the first-slice restart contract. Historical executable recovery is explicitly unproven.

---

## 10. Module contribution and admission

The preferred module surface is bundled:

```ts
interface VdbDomainModule {
  // Existing contributions...

  readonly workflowProfileDefinitions?: readonly WorkflowProfileDefinition[];
  readonly agentToolDefinitions?: readonly AgentToolDefinition[];

  readonly agentWorkDefinitions?:
    readonly AgentWorkDefinitionContribution[];

  /** Existing direct providers remain valid outside/beside AgentWork. */
  readonly workflowTargetProviders?: readonly WorkflowTargetProvider[];
  readonly workflowReadinessProviders?: readonly WorkflowReadinessProvider[];
}
```

A separate module-wide `agentWorkHandlers` bag is **not required** for normal v7 authoring. Local trusted implementations travel with their contribution and are normalized into internal registries during admission.

Shared implementations MAY still be factored into ordinary imported helpers/components and referenced by multiple definition files, but each admitted contribution must resolve to exact stable component IDs.

Admission is atomic with respect to the published registry generation.

Before publication, core verifies at least:

- canonical definition/provider/component identities and versions;
- source-integrity binding;
- canonical normalized descriptor digest;
- exact profile existence/lifecycle;
- supported model selection (`profile-primary`, index 0 only);
- exact target-provider resolution by ID **and version**;
- exact readiness-provider resolution by ID **and version**;
- no direct/local provider collision for the same registry identity;
- target/readiness provider identity compatibility;
- requested tool subset permitted by profile;
- target-discovery/context/systemPrompt/prompt component ownership;
- both prompt factories are present;
- validator/materializer/question-route compatibility;
- output schema validity;
- graph-access policy and bounds;
- workspace/freshness/scheduling compatibility;
- first-slice unsupported features rejected.

Unsupported future features fail closed rather than silently degrading.

---

## 11. Trigger and change-to-target discovery provenance

## 11.1 Coarse trigger policy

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

This is a cheap core filter, not semantic dispatch readiness.

## 11.2 Target policy

```ts
interface AgentWorkTargetPolicy {
  readonly logicalTypes: readonly string[];
  readonly requireExactVersion: true;
  readonly maxTargetsPerSourceChange: number;
}
```

## 11.3 Change outcome

The first slice intentionally does **not** use an AgentWork `enqueue` decision.

```ts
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
```

Rules:

- `register-or-refresh-target` requires `target`;
- `mark-existing-target-dirty` requires an already registered exact target or a target ref that resolves to that registration;
- `irrelevant` MUST NOT register or dirty work;
- none of these actions admits a queue entry;
- existing Workflow readiness evaluation occurs only after target registration/dirtying.

Every non-bootstrap outcome MUST cite at least one source sequence from the evaluated journal batch.

## 11.4 Bounded omission

```ts
interface AgentWorkChangeOmission {
  readonly sourceSequence: bigint;
  readonly reasonCode:
    | 'TARGET_LIMIT_EXCEEDED'
    | 'READ_BUDGET_EXCEEDED'
    | 'RELATIONSHIP_LIMIT_EXCEEDED'
    | 'UNRESOLVABLE_SOURCE'
    | 'POLICY_EXCLUDED';
}
```

A handler cannot silently drop potentially relevant work because a budget is exceeded.

Whether an omission permits cursor advancement is explicit:

- `POLICY_EXCLUDED` MAY be terminal for that source;
- budget/unresolvable omissions MUST normally block advancement of the affected interval or place the activation in durable paused/failed state.

## 11.5 Fan-out validation

Core enforces:

- max outcomes per batch;
- max distinct targets per source change;
- canonical deduplication of `(target, action, changeDigest)` within a batch;
- target logical-type allow-list;
- namespace consistency;
- provenance source sequences belong to the current batch;
- target/input refs are reachable under declared graph-access rules or are the changed ref/endpoints themselves;
- a change handler cannot manufacture a target unrelated to its declared trigger/graph scope.

---

## 12. Graph-access policy

```ts
interface AgentWorkGraphAccessPolicy {
  readonly exactLogicalTypes: readonly string[];
  readonly incomingPredicates: readonly string[];
  readonly outgoingPredicates: readonly string[];
  readonly currentQueryLogicalTypes: readonly string[];
  readonly maxTraversalDepth: 0 | 1;
}
```

First slice permits:

- exact reads;
- one-hop incoming/outgoing relationship reads;
- narrowly typed current-record queries;
- no arbitrary SQL;
- no arbitrary graph search;
- no semantic/vector retrieval.

The bounded reader enforces both static descriptor scope and per-attempt/per-batch budgets.

---

## 13. Bounds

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

Core enforcement is mandatory even though handlers are trusted.

---

## 14. Durable graph-change journal

The journal is generic core infrastructure.

Each committed semantic record/relationship change receives a monotonic sequence within its namespace.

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

  /** Present for trusted materializations/derived work where available. */
  readonly causation?: {
    readonly kind: 'agent-materialization' | 'human-action' | 'core-operation';
    readonly attemptId?: string;
    readonly definitionId?: string;
    readonly materializationReceiptId?: string;
    readonly parentSequences?: readonly bigint[];
  };
}
```

Payloads are not copied into the broad journal.

## 14.1 Atomic emission

Record/version/relationship mutation and journal emission MUST commit atomically.

The journal implementation must cover generic mutation paths actually used by module services, including `MutationPlan`-backed record/relationship changes.

No module-private DDL is permitted.

## 14.2 Reader

Core provides bounded contiguous reads:

```ts
readContiguous({ namespace, afterSequence, limit })
```

with:

- authoritative sequence ordering;
- explicit `throughSequence`;
- no timestamp ordering;
- operator-visible head/lag inspection.

Journal persistence/emission + bounded reader are one Phase 09 delivery concern. Definition activation/cursor is separate.

## 14.3 Retention

Initial implementation MAY retain journal history indefinitely.

Compaction is future work and cannot silently invalidate an activation cursor.

---

## 15. Activation, cursor, bootstrap, and disable

## 15.1 Activation

```ts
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
```

`scan-current` is not a valid v7 first-slice activation value.

## 15.2 Why `scan-current` is deferred

A race-free implementation requires a graph snapshot aligned to journal head `H`:

```text
capture H
→ read graph snapshot no newer than H
→ build bootstrap outcomes against H
→ commit cursor H
→ process journal > H
```

Until core can prove that consistency boundary, allowing `scan-current` would risk missed or duplicated semantic work.

## 15.3 Cursor

```ts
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
```

CAS or equivalent scoped locking prevents overlapping committed intervals for one activation.

## 15.4 Disable modes

```ts
type AgentWorkDisableMode =
  | 'stop-new-work-drain-active'
  | 'cancel-unclaimed-fail-active'
  | 'pause-preserve-queue';
```

Semantics:

#### `stop-new-work-drain-active`

- stop readiness processing for the activation;
- durably cancel/remove unclaimed queue entries for this activation with reason `DEFINITION_DRAINING`;
- allow currently leased attempts to finish while the exact module release remains resident;
- after active attempts drain, activation may become disabled/releasable.

#### `cancel-unclaimed-fail-active`

- durably cancel unclaimed entries;
- terminally fail active attempts under operator authority;
- revoke future materialization authority for those attempts;
- permit release removal after terminal dispositions persist.

#### `pause-preserve-queue`

- stop cursor/readiness advancement;
- preserve queue/projection state;
- prevent new claims for the paused activation;
- resume only with the same exact release/activation generation or an explicit successor activation policy.

A removed definition must never leave anonymous unclaimable work that repeatedly fails handler/profile lookup.

---

## 16. AgentWork discovery/reconciliation batch transaction

The implementation reviews identified two distinct consistency requirements:

1. **write atomicity** — target effects, Workflow projection/queue state, AgentWork receipts, and cursor advancement must commit or roll back together; and
2. **readiness snapshot correctness** — the authoritative `WorkflowReadinessProvider` decision used for that commit must be evaluated against the same consistent transactional graph view as the writes it authorizes.

The first slice therefore introduces or refactors an **internal generic core transaction seam**. The exact class name is implementation-owned, but its semantics are normative.

Conceptually:

```ts
interface AgentWorkBatchCommitCoordinator {
  commitBatch(
    plan: AgentWorkDiscoveryBatchPlan,
  ): Promise<AgentWorkBatchCommitReceipt>;
}
```

The coordinator executes under one core unit-of-work / PostgreSQL transaction and MAY use transaction-scoped internal variants of existing target, graph-read, readiness, projection, and queue repositories. It MUST NOT expose a raw transaction object to modules.

## 16.1 Phase A — discovery planning only

Outside the durable commit transaction, core MAY perform work that does not authorize dispatch:

1. read one bounded contiguous journal interval;
2. apply coarse descriptor trigger filtering;
3. invoke the trusted AgentWork change handler through bounded graph access;
4. validate change outcomes, omissions, fan-out, provenance, and target-type limits;
5. resolve the exact bound `WorkflowTargetProvider` identity and prepare deterministic target registration/dirtying intents;
6. build an immutable `AgentWorkDiscoveryBatchPlan` containing:
   - activation generation;
   - expected prior cursor high-water mark;
   - exact source sequence interval;
   - validated discovery outcomes and omissions;
   - exact target-provider binding;
   - target registration/dirtying intents;
   - discovery provenance and digests.

Phase A **MUST NOT produce an authoritative Workflow readiness decision** and MUST NOT persist queue/projection/cursor state.

A readiness decision computed outside Phase B may be used only for diagnostics or optimization hints. It MUST NOT be used as the authoritative decision committed to Workflow projection or queue state.

## 16.2 Phase B — one transaction with in-transaction Workflow readiness evaluation

Inside one PostgreSQL unit of work, core MUST:

1. CAS-validate the activation generation and prior cursor high-water mark;
2. revalidate the exact journal interval and any target-provider/currentness preconditions required to apply the discovery plan;
3. apply target registration/refresh or dirtying through transaction-scoped core operations;
4. evaluate the bound existing `WorkflowReadinessProvider` **inside this same transaction**, after the target effects from step 3 are visible;
5. ensure that every graph read used by readiness evaluation is served from the transaction's consistent graph view;
6. persist the authoritative Workflow readiness projection and queue admission/withdrawal derived from that in-transaction evaluation;
7. persist AgentWork change outcomes/omissions and the batch receipt;
8. advance the activation cursor to the exact contiguous interval end;
9. commit once.

If any operation fails, **all writes roll back** and the cursor remains before the interval.

The transaction's Workflow readiness decision is the only dispatch decision for the batch.

## 16.3 Transaction-scoped readiness evaluation contract

P9-49 MUST provide an internal evaluation seam that permits existing Workflow readiness semantics to execute against the active unit of work without giving modules raw transaction authority.

One acceptable conceptual shape is:

```ts
interface WorkflowReadinessEvaluationScope {
  readonly records: WorkflowTargetRecordReader;
  readonly relationships: WorkflowRelationshipReader;
  readonly target: WorkflowTarget;
}

interface TransactionScopedWorkflowReadinessEvaluator {
  evaluate(
    provider: WorkflowReadinessProviderIdentity,
    scope: WorkflowReadinessEvaluationScope,
  ): Promise<WorkflowReadinessDecision>;
}
```

The exact interfaces may differ. The required properties are:

- the same existing Workflow readiness provider remains semantically authoritative;
- its relevant record/relationship reads are transaction-scoped;
- modules receive only bounded/read-only evaluation facades, never the PostgreSQL transaction;
- the committed projection and queue state derive from the decision evaluated in that same transaction;
- provider output retains its existing exact input/readiness digest provenance.

If an existing readiness provider cannot be evaluated with a transaction-consistent read scope, P9-49 MUST adapt/refactor that provider path before the AgentWork bridge can be proven. It MUST NOT fall back to a stale precomputed decision.

## 16.4 No weaker CAS-only shortcut in the first slice

A future design MAY permit out-of-transaction readiness evaluation if it can persist an exact authoritative dependency set/digest and prove by CAS that every readiness dependency remains unchanged at commit time.

That optimization is **deferred** from the first slice.

The first slice requires in-transaction readiness evaluation because it is easier to reason about and prove correctly across multi-record and relationship-dependent readiness providers.

## 16.5 Required internal persistence seam

If existing `WorkflowTargetService` / `WorkflowReconciliationService` cannot participate in one unit of work, P9-49 MUST refactor/expose internal transaction-scoped repository/coordinator operations.

It MUST NOT claim atomicity by calling those public façades sequentially.

It MUST NOT evaluate Workflow readiness using independent pool connections outside the unit of work and then commit that decision later.

Modules still never receive transaction authority.

## 16.6 Concurrency and failure-injection acceptance

P9-49 must inject failure and concurrency changes at every relevant boundary and prove:

- no cursor advancement survives a failed batch;
- no partial target registration survives when created only by the failed batch;
- no partial readiness projection survives;
- no partial queue admission/withdrawal survives;
- batch outcome/receipt writes roll back together;
- retry of the same interval is idempotent;
- a successful retry produces exactly one authoritative target/projection/queue state;
- a concurrent **relevant graph change** cannot commit an obsolete `auto-dispatch` decision;
- readiness sees target registration/dirtying performed earlier in the same transaction;
- a readiness provider depending on multiple records/relationships observes one transaction-consistent graph view;
- if a concurrent transaction changes a readiness dependency, PostgreSQL isolation/CAS/conflict handling forces safe serialization, retry, or non-dispatch rather than committing stale readiness;
- no outside-the-transaction readiness decision is treated as authoritative evidence for queue admission.

---

## 17. Exact bridge to existing Workflow target/readiness infrastructure

AgentWorkDefinition does **not** define a parallel target or readiness runtime.

Every definition has one exact Workflow provider identity and binds target/readiness semantics through existing providers or definition-local adapters published into the existing registries.

Runtime flow:

```text
journal change
→ AgentWork target-discovery result
→ resolve exact WorkflowTargetProvider(providerId, providerVersion)
→ register/refresh or mark dirty
→ resolve exact WorkflowReadinessProvider(providerId, providerVersion)
→ evaluate existing Workflow readiness
→ existing reconciliation/projection
→ existing queue admission/withdrawal
```

If target discovery identifies a target but Workflow readiness returns `blocked`, `stale`, `unverifiable`, `needs-human-*`, or any other non-auto-dispatch outcome, **no queue admission occurs**.

There is no AgentWork readiness result to disagree with it.

## 17.1 Definition-local adapters

When a definition supplies local provider bodies, admission constructs effective providers conceptually equivalent to:

```ts
function adaptLocalReadiness(
  identity: { providerId: string; providerVersion: string },
  body: AgentWorkReadinessProviderBody,
): WorkflowReadinessProvider {
  return Object.freeze({
    providerId: identity.providerId,
    version: identity.providerVersion,
    evaluateReadiness: body.evaluateReadiness,
    findDirtyTargets: body.findDirtyTargets,
  });
}
```

The adapter changes packaging, not semantics.

## 17.2 Target discovery versus readiness invalidation

The graph journal needs a durable way to discover work that may never have been evaluated before. That is why AgentWork retains a target-discovery component separate from readiness.

`WorkflowReadinessProvider.findDirtyTargets()` remains part of the existing compatibility contract and may use provider-specific dependency knowledge for already-known targets.

The distinction is:

```text
AgentWork target discovery
  = which work-class target refs should exist / be reconsidered because of journal changes?

WorkflowReadinessProvider.evaluateReadiness
  = given one exact Workflow target, is it semantically dispatchable now?
```

A future core refactor MAY split invalidation discovery from `WorkflowReadinessProvider`, but Phase 09 does not require that refactor.

## 17.3 Digests remain distinct

AgentWork persists a discovery/change digest for why a target was touched.

Workflow readiness continues to produce its authoritative `inputDigest` for the semantic decision.

They MUST NOT be conflated:

```text
discovery/change digest
  = why this journal interval affected the target

Workflow readiness inputDigest
  = why Workflow classified the exact target as it did
```

## 17.4 Exact provider version is mandatory

A target carrying `providerVersion = 1.0.0` MUST NOT be evaluated by `2.0.0` merely because the provider ID matches.

Registry ambiguity/unavailability is fail-closed.

---

## 18. Existing Workflow context service remains authoritative

AgentWork does not create a second **durable** context lifecycle. The existing `WorkflowContextService` still owns lease-aware compilation, persisted context provenance, redactions/omissions, and existing rendered-context receipts.

The v7 adapter additionally returns the ephemeral semantic prompt context needed by `systemPrompt(context)` and `prompt(context)`.

## 18.1 Trusted semantic context component

Conceptually:

```ts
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
```

The context component receives the exact attempted definition/target plus a descriptor-bounded graph reader. It does not persist context itself.

## 18.2 Prepared context returned by the adapter

```ts
interface AgentWorkPreparedContext {
  /** Existing durable Workflow context representation / receipt input. */
  readonly workflow: WorkflowContextCompilation;

  /** Ephemeral immutable semantic object passed to both prompt factories. */
  readonly prompt: AgentWorkPromptContext;
}

interface AgentWorkContextAdapter {
  compileContext(request: {
    readonly definition: AgentWorkDefinitionDescriptor;
    readonly workflowTarget: WorkflowTarget;
    readonly attemptId: string;
    readonly leaseCapability: OpaqueWorkflowLeaseCapability;
  }): Promise<AgentWorkPreparedContext>;
}
```

The adapter executes within the existing `WorkflowContextService` lease lifecycle and MUST preserve its lease-before and lease-after checks.

The `prompt` member is transient and authority-free. Its durable provenance is represented through exact refs/digests/watermark/compiler identity in the existing Workflow context/attempt receipts.

## 18.3 Mapping rules

| Existing / v7 concern | First-slice source |
| --- | --- |
| Workflow `target` | Exact registered `WorkflowTarget` resolved by the definition's bound target provider. |
| `packageRef` | Existing exact package/context prerequisite supplied by the registered target/provider path. AgentWork cannot invent it. Synthetic fixtures may create a valid inert fixture package when the existing contract requires one. |
| `policyRef` | Existing exact policy/profile/execution-policy prerequisite supplied by the target/context path. AgentWork cannot invent it. |
| Workflow `inputRefs` | Exact semantic refs plus mandatory target/package/policy refs required by existing context contracts. |
| Workflow `inputDigest` | Canonical digest over exact mapped refs plus definition/context-component identity. |
| `selectionWatermark` | `agent-work-journal:<namespace>:<selectionSequence>`. |
| compiler identity | Definition ID/version/digest + context component ID/API version. |
| Workflow ordered sections | Safe deterministic rendering of selected context facts/provenance for the existing context-bundle contract; **not** the final system/task prompt. |
| omissions/redactions | Existing `WorkflowContextService` structures remain authoritative. |
| v7 `AgentWorkPromptContext.facts` | Exact transient facts returned by the trusted context component after bounds/redaction policy. |
| prompt-context refs/digest/sequence | Same authoritative semantic selection represented by the Workflow compilation; the two representations may not diverge. |

If required existing package/policy provenance cannot be supplied, the target is `unverifiable`; v7 does not mint placeholder authority in production paths.

## 18.4 Context/provider resolution identity

Current Workflow context lookup is target-provider-oriented. First-slice admission therefore retains the one-work-class/one-provider-identity rule.

The AgentWork context adapter resolves the exact definition from attempt/registration provenance and verifies that its exact Workflow provider identity matches the registered target.

A mismatch fails closed.

If future work allows multiple definitions to share one Workflow provider identity, `WorkflowContextService` must first gain an explicit definition/context-binding key. That generalization is deferred.

## 18.5 Prompt context

The semantic context passed to the two async factories is:

```ts
interface AgentWorkPromptContext {
  readonly definition: {
    readonly definitionId: string;
    readonly definitionVersion: string;
    readonly descriptorDigest: `sha256:${string}`;
  };

  readonly target: WorkflowTarget;
  readonly inputRefs: readonly QualifiedRecordVersionRef[];
  readonly inputDigest: `sha256:${string}`;
  readonly selectionSequence: bigint;
  readonly facts: Readonly<Record<string, unknown>>;
}
```

Both factories receive this exact same immutable object instance or an equivalent deeply immutable value with identical canonical digest.

## 18.6 Privacy / persistence

`facts` are transient model-input material.

Core persists exact refs, digests, watermarks, safe Workflow context receipts, and prompt-output digests. Full private semantic facts or full prompts are persisted only when governing data policy explicitly permits it.

---

## 19. Profiles and model selection

Profiles remain existing reusable role policies.

A profile owns:

- role identity;
- capability IDs;
- allowed tool operation IDs;
- model chain;
- role-wide tool-agnostic instructions;
- runner constraints;
- filesystem/network posture;
- output-family compatibility.

## 19.1 First-slice model rule

AgentWorkDefinition supports only:

```text
mode       = profile-primary
modelIndex = 0
```

If a descriptor requests ordered fallback, admission/activation returns a stable unsupported-policy error.

## 19.2 Why fallback is deferred

Fallback requires separate decisions for:

- eligible provider/model failures;
- retry vs new attempt/session identity;
- partial output/tool-call retention;
- per-model provenance;
- idempotency;
- token/cost accounting;
- whether model change modifies semantic attempt identity.

None is required to prove generalized work discovery/execution.

---

## 20. No new execution-policy registry in the first slice

v3 proposed a named `executionPolicy` registry.

v7 retains the v4 decision to remove it from the first-slice descriptor.

Existing contracts remain authoritative for:

- profile `runnerConstraints`;
- profile capability ceiling;
- worker capability/grant matching;
- queue priority/order;
- attempt/lease retry behavior;
- runner/session limits.

The definition may request only:

```text
priorityClass
freshness mode
workspace posture
```

mapped into existing bounded Workflow semantics.

A generalized execution-policy registry can be introduced later if multiple definitions demonstrate a stable vocabulary not already represented by those contracts.

---

## 21. Tool descriptor compatibility evolution

The review correctly identified this as a real contract migration.

`AgentToolDefinition` gains:

```ts
readonly systemPromptFragment: string;
```

The field MUST be:

- literal static module data;
- bounded in bytes;
- secret-free;
- non-templated;
- free of runtime graph/workspace/user/credential interpolation;
- included in the descriptor digest.

Definitions/profile prompts MUST NOT hard-code optional tool operation IDs.

This is initially enforced as an audited design rule and fixture requirement, not by brittle arbitrary prompt-text scanning.

## 21.1 Manifest evolution

A selected tool manifest entry should include enough exact model-facing information to reproduce what the attempt received:

```ts
interface WorkflowToolManifestEntry {
  readonly operationId: string;
  readonly descriptorDigest: `sha256:${string}`;
  readonly description: string;
  readonly systemPromptFragment: string;
  readonly mutability: 'read-only' | 'mutating';
  readonly requestSchemaDigest: `sha256:${string}`;
  readonly resultSchemaDigest: `sha256:${string}`;
}
```

Because description/fragments are required to be static, bounded, secret-free descriptor material, retaining them in the attempt manifest is acceptable and improves historical auditability.

Host executor closures/tokens are never serialized.

## 21.2 Selected-only invariant

An unselected descriptor contributes neither:

- SDK-callable tool surface;
- model-facing description;
- system-prompt fragment;
- manifest tool entry.

This invariant gets its own focused audit before the general AgentWork prompt planner relies on it.

---

## 22. Async context-derived system and task prompt factories

Every AgentWorkDefinition requires **both** work-specific prompt functions:

```ts
type AgentWorkSystemPromptFactory = (
  context: Readonly<AgentWorkPromptContext>,
) => Promise<string>;

type AgentWorkPromptFactory = (
  context: Readonly<AgentWorkPromptContext>,
) => Promise<string>;
```

Both functions receive the same immutable bounded context selected after claim.

This is deliberate. Work-specific system policy often needs to vary with trusted context—for example risk class, artifact kind, planning stage, or known ambiguity—while the task prompt independently needs the concrete request/material to operate on.

A static definition-level `systemInstructions` field is therefore **not** the primary v7 work-specific prompt mechanism.

## 22.1 Prompt factory context

The context supplied to both factories is safe, bounded, and authority-free:

```ts
interface AgentWorkPromptContext {
  readonly definition: {
    readonly definitionId: string;
    readonly definitionVersion: string;
    readonly descriptorDigest: `sha256:${string}`;
  };

  readonly target: WorkflowTarget;
  readonly inputRefs: readonly QualifiedRecordVersionRef[];
  readonly inputDigest: `sha256:${string}`;
  readonly selectionSequence: bigint;

  /** Trusted semantic data selected by the context component. */
  readonly facts: Readonly<Record<string, unknown>>;
}
```

The factories do **not** receive:

- graph readers;
- database/storage facades;
- queue/lease mutation services;
- credentials;
- filesystem/network handles;
- raw provider SDK objects.

They are async for expressiveness/composability, not to grant ambient I/O authority.

## 22.2 Determinism and side-effect constraints

For one exact module release + exact prompt context, factories SHOULD be deterministic.

They MUST NOT depend on:

- current wall-clock time unless time is an explicit bounded context fact;
- ambient randomness;
- undeclared network calls;
- mutable process-global domain state;
- provider/model calls;
- hidden filesystem state.

Core invokes them exactly once per prompt plan in this order:

```text
await systemPrompt(context)
await prompt(context)
```

A rejection/exception aborts prompt planning; no model call occurs.

## 22.3 Final composition order

```text
SYSTEM
  1. exact profile role-wide instructions
  2. core non-bypassable lease / authority / safety instructions
  3. await definition.systemPrompt(context)
  4. selected tool sections in canonical operation-ID order; each section contains the
     trusted static systemPromptFragment plus the exact request and result JSON Schemas
     and the shared bounded expected-failure schema

TASK / USER CONTENT
  5. await definition.prompt(context)
  6. core-rendered final-output schema / transport instructions
```

The work-specific `systemPrompt(context)` may describe how to reason about the current bounded context, but it MUST NOT grant tools, authority, approval rights, or execution rights beyond the manifest.

Definitions/profile prompt factories MUST NOT assume optional tools are present. Selected
tool descriptions/fragments and their exact manifest-pinned schemas are the only
tool-specific prompt source unless a tool is guaranteed by the definition contract.

## 22.4 Provenance

Attempt provenance records at least:

- exact context/input digest;
- system-prompt component ID;
- task-prompt component ID;
- digest of each factory output after safe normalization;
- selected tool descriptor digests/fragments;
- final composed system/task prompt digests under existing privacy/retention rules.

Full prompt text need not be durably retained when policy requires digest-only persistence.

---

## 23. Structured final-output transport

Structured output is an independent runtime seam and is proven before materialization.

The first slice separates **SDK/provider capture** from **generic normalization**.

## 23.1 Raw adapter completion

Every admitted agent SDK adapter must normalize its own SDK-specific terminal result into:

```ts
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
```

This contract is provider/SDK-adapter-owned. For example, the Cline adapter must explicitly capture the terminal model content made available by the Cline SDK rather than inferring success from `finishReason` alone.

No graph mutation is performed by this capture step.

## 23.2 Generic normalized result

Core then produces:

```ts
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
```

A semantic AgentWork result such as `blocked` is contained **inside** the schema-validated `structuredOutput` as an allowed outcome kind. It is not a provider transport status.

## 23.3 First-slice extraction rules

#### Native schema

`native-schema` is allowed only when the selected adapter/provider can prove that the exact descriptor schema (or its canonical supported equivalent) was bound to the provider request. Core still validates the returned object locally against the canonical AgentWork schema.

`rawOutputDigest` is computed over canonical JSON bytes of the returned native object unless the SDK also exposes an exact raw payload that the adapter contract designates as authoritative.

#### Strict JSON text

If native schema binding is unavailable, `strict-json-text` permits only:

- final assistant content encoded as UTF-8;
- optional leading/trailing whitespace;
- exactly one JSON document of the expected top-level object type;
- no Markdown fences;
- no explanatory prose before/after;
- no substring searching or repair;
- local canonical schema validation.

Malformed/nonconforming content becomes `invalid-output`.

The raw digest is SHA-256 over the exact UTF-8 final-content bytes supplied by the adapter before parsing.

## 23.4 Tool-call interaction in the first slice

Milestone D AgentWork definitions using `final-output-only` materialization MUST NOT depend on an authoritative mutating tool side effect before final output.

For the migrated requirement-author path, each existing P9-39 tool is classified during P9-53 as one of:

- selected read-only/context operation;
- retained legacy proposal-submission operation but **not selected** by the new AgentWork final-output path;
- forbidden/incompatible.

If an admitted mutating tool would create semantic state before final output, that definition is outside the v7 first-slice materialization contract.

This guarantees that invalid/missing final JSON cannot leave a partially materialized primary AgentWork result.

## 23.5 Persistence/privacy

Persist at least:

- transport status;
- raw output digest when final content existed;
- parser/transport identity;
- schema digest;
- normalized structured output in the durable result boundary required for restart-safe materialization, subject to schema/redaction policy;
- selected model/provider identity;
- safe tool receipts/digests.

Raw provider text need not be persisted and is policy-controlled.

## 23.6 P9-51 proof order

P9-51 first proves:

```text
provider-free fake raw completion
→ digest
→ strict/native normalization
→ schema validation
→ completed / invalid-output / provider-failed / cancelled
→ durable normalized result
→ zero graph mutation
```

Only after that passes does the real Cline/OpenRouter adapter prove exact final-content capture behavior.

P9-52 owns trusted materialization.

---

## 24. Output contract, validation, and materialization

```ts
interface AgentWorkOutputContract {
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
```

Agent output never becomes a generic mutation plan.

## 24.1 Validator

A trusted validator MAY reject a schema-valid proposal for domain reasons such as:

- unsupported cited ref;
- stale context;
- authority violation;
- forbidden inferred fact;
- duplicate semantic proposal;
- output/target mismatch.

## 24.2 Materializer

The descriptor binds the exact materializer ID.

The materializer:

- verifies definition/profile/attempt provenance;
- verifies exact target/currentness;
- verifies output contract/schema;
- verifies input/citation refs;
- verifies source idempotency;
- maps only declared domain effects into the existing generic mutation facade;
- returns a materialization receipt and changed exact refs;
- attaches causation metadata to resulting graph changes when supported.

The materializer receives a bounded generic mutation facade, not raw SQL or an unrestricted transaction object.

---

## 25. Generic question routes

`question` is allowed only if the descriptor binds a trusted route:

```ts
interface AgentWorkQuestionRoute {
  readonly routeId: string;
  readonly materializerId: string;
  readonly outputSchema: Readonly<Record<string, unknown>>;
  readonly resumePolicy: 'journal-reevaluate';
  readonly requiresHumanAuthority: true;
}
```

Admission verifies:

- route/materializer belongs to the exact trusted release;
- route output is limited to the declared human-wait/question artifact;
- route cannot create a human answer/approval;
- route cannot directly enqueue arbitrary work;
- the domain has a defined authorized answer path that produces graph change/reconciliation.

The SDLC module may bind this generic route to its existing clarification-request mechanisms.

Other modules can bind different human-question artifacts without core depending on `sdlc.clarification-request`.

Human answer lifecycle:

```text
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
```

No lease/model session remains open for the human wait.

---

## 26. Freshness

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

Core reuses existing target/readiness/context machinery where applicable.

A historical exact-version summary may validly complete after a successor exists if the descriptor permits it.

A current planning/implementation proposal may fail stale at claim/context/materialization.

---

## 27. Feedback-loop controls and causation

Queue idempotency alone is insufficient if materialization continually creates new versions.

The first slice therefore requires:

1. materialized graph changes preserve causation when they originate from an AgentWork attempt;
2. `changeDigest` canonically covers at least definition digest, target action, exact declared input refs and relevant source sequences/policy;
3. the same definition/target MUST NOT repeatedly register/dirty from an unchanged AgentWork discovery identity; existing Workflow queue idempotency independently governs queue admission;
4. self-triggered materialization may cause renewed target dirtying/reconciliation only when at least one declared material input ref/version or relevant source sequence materially differs; any eventual queue admission still requires existing Workflow readiness;
5. `no-op` materialization must not create a synthetic new version solely to trigger itself again;
6. audit output must expose causation chain sufficiently to diagnose a loop.

A richer generic root/depth loop-policy interface is deferred because the conservative identity rule is sufficient for the first slice and avoids premature policy vocabulary.

---

## 28. Queue identity

AgentWorkDefinition does not introduce a second queue key space independent of Workflow.

The AgentWork bridge/idempotency receipt that feeds existing Workflow must incorporate at least:

```text
definition ID
+ definition version/digest
+ activation generation
+ exact resolved Workflow target identity/version digest
+ AgentWork change digest
+ existing Workflow readiness/projection identity
```

Technical retry of the same semantic work uses existing attempt/retry semantics rather than manufacturing a new AgentWork discovery identity or Workflow readiness identity.

---

## 29. Capability levels

To avoid making the first genericity gate depend on the hardest P8 execution behavior, v7 defines staged capability levels.

| Level | Capability | Phase 09 stance |
| --- | --- | --- |
| **L0** | no tools, no workspace | required for genericity fixture |
| **L1** | bounded read-only graph/host tools | required for Milestone D where useful |
| **L2** | typed local proposal/question operations with no external side effect | required for Milestone D where needed |
| **L3** | read-only repository workspace | later Phase 09 compatibility/adoption work, not D blocker |
| **L4** | isolated writable worktree + host observation | existing P8 behavior remains authoritative; AgentWorkDefinition migration is follow-on, not D blocker |
| **L5** | external side effects | outside Phase 09 |

#### 29.1 Important distinction

Deferring L4 migration does **not** mean Vector abandons existing P8 implementation automation.

It means:

- P8 implementation remains the proven execution path;
- AgentWorkDefinition first proves generic discovery/planning/question materialization;
- later composition may cause existing P7/P6/P8 execution work to become ready without requiring P8's whole implementation runtime to be rewritten as an AgentWorkDefinition during Milestone D.

---

## 30. Synthetic genericity fixture

A synthetic non-SDLC module is mandatory.

Example logical definition:

```text
knowledge.topic-brief
```

Requirements:

- no SDLC logical types;
- no SDLC handler code;
- its own profile;
- L0 tool/workspace posture;
- independent trigger/change/context/prompt/materializer;
- closed final-output schema;
- same generic AgentWorkDefinition registry/journal/readiness/target/context/session/materialization path.

If current Workflow target contracts require repository scope, the fixture may use a generated inert repository target provider for Phase 09, but the audit must explicitly state that repo-less target portability remains unproven.

The fixture proves domain neutrality, not every future execution-scope shape.

---

## 30A. Single-file SDLC examples

These examples are intentionally compact **authoring examples**, not claims that the named record schemas/providers already exist exactly as written. They demonstrate the v7 locality contract: one source file can make the entire work-class composition understandable while core still normalizes it into existing Workflow contracts.

Common helpers such as `defineAgentWork`, `localComponent`, `existing`, `jsonSchema`, `digestTarget`, and bounded mutation facades are illustrative API ergonomics that P9-45 may refine without changing the architectural rules.

## 30A.1 Example 1 — Requirement gap reviewer (L0, no tools)

A low-authority agent reviews one exact requirement and proposes findings. It has bespoke target/readiness semantics but no tools and no human-question route.

```ts
// modules/sdlc/src/agent-work/requirementGapReviewer.agentWork.ts
import {
  defineAgentWork,
  localComponent,
  type WorkflowReadinessDecision,
} from '@vector/core';

const PROVIDER_ID = 'sdlc.requirement-gap-review';
const PROVIDER_VERSION = '1.0.0';

export const requirementGapReviewer = defineAgentWork({
  definition: {
    definitionId: 'sdlc.requirement-gap-review',
    definitionVersion: PROVIDER_VERSION,
    profile: { profileId: 'sdlc.requirements-reviewer', declarationVersion: 1 },
    modelSelection: { mode: 'profile-primary', modelIndex: 0 },
    triggers: {
      recordEvents: ['record-created', 'record-version-created'],
      logicalTypes: ['requirement'],
      relationshipEvents: [],
      predicates: [],
    },
    targets: { logicalTypes: ['requirement'], requireExactVersion: true },
    graphAccess: {
      exactLogicalTypes: ['requirement'],
      incomingPredicates: [],
      outgoingPredicates: [],
      currentQueryLogicalTypes: [],
      maxTraversalDepth: 0,
    },
    bounds: {
      maxBatchSize: 50,
      maxTargetsPerSourceChange: 1,
      maxRecordReads: 8,
      maxRelationshipReads: 0,
      maxContextRefs: 8,
      maxContextBytes: 24_000,
      maxRenderedPromptBytes: 32_000,
      maxToolCount: 0,
    },
    toolOperationIds: [],
    workspace: { mode: 'none', networkPolicy: 'none', maxRepositories: 0 },
    freshness: {
      mode: 'current-target-required',
      recheckAt: ['claim', 'context', 'materialization'],
    },
    scheduling: { priorityClass: 'background' },
    output: jsonSchema('sdlc.requirement-gap-review.output.v1', {
      type: 'object',
      required: ['outcome', 'findings'],
      properties: {
        outcome: { enum: ['proposal', 'no-op'] },
        findings: { type: 'array' },
      },
    }),
  },

  workflow: {
    providerId: PROVIDER_ID,
    providerVersion: PROVIDER_VERSION,

    targetProvider: localComponent('sdlc.requirement-gap-review.target.v1', {
      async resolveTarget(ref, records) {
        const requirement = await records.getExact(ref);
        if (requirement?.logicalType !== 'requirement') return null;
        return buildReadOnlyWorkflowTarget(PROVIDER_ID, PROVIDER_VERSION, requirement);
      },
    }),

    readinessProvider: localComponent('sdlc.requirement-gap-review.readiness.v1', {
      async evaluateReadiness(target, records): Promise<WorkflowReadinessDecision> {
        const requirement = await records.getExact(target.target);
        if (!requirement) return unverifiable(target, 'TARGET_UNRESOLVABLE');
        if (requirement.payload?.status !== 'current') {
          return blocked(target, 'REQUIREMENT_NOT_CURRENT', [target.target]);
        }
        return autoDispatch(target, [target.target]);
      },
      async findDirtyTargets(notification) {
        return notification.changedRefs.filter((ref) => ref.logicalId === 'requirement');
      },
    }),
  },

  targetDiscovery: localComponent('sdlc.requirement-gap-review.discover.v1', {
    async discover(batch) {
      return directChangedTargets(batch, 'requirement');
    },
  }),

  context: localComponent('sdlc.requirement-gap-review.context.v1', {
    async build({ target, graph }) {
      const requirement = await graph.getExact(target.target);
      return promptContext(target, [target.target], {
        requirement: requirement?.payload,
      });
    },
  }),

  systemPrompt: localComponent('sdlc.requirement-gap-review.system-prompt.v1',
    async (context) => {
      const kind = String(context.facts.requirement?.kind ?? 'requirement');
      return `You review one ${kind}. Identify omissions and ambiguity. `
        + `Do not approve, finalize, or invent user decisions.`;
    }),

  prompt: localComponent('sdlc.requirement-gap-review.prompt.v1',
    async (context) =>
      `Review this exact requirement and return only the required JSON result:\n\n`
      + JSON.stringify(context.facts.requirement)),

  validate: localComponent('sdlc.requirement-gap-review.validate.v1',
    async ({ output }) => validateRequirementFindings(output)),

  materialize: localComponent('sdlc.requirement-gap-review.materialize.v1',
    async ({ output, mutations }) =>
      materializeRequirementReviewFinding(output, mutations)),
});
```

The source file is cohesive, but runtime readiness still flows through `WorkflowReadinessService` using the generated provider adapter.

## 30A.2 Example 2 — Requirement author with human-question route (L2)

This example demonstrates richer context-sensitive `systemPrompt` and `prompt` factories. The system prompt changes based on bounded product risk facts while the task prompt carries the concrete planning state.

```ts
// modules/sdlc/src/agent-work/requirementAuthor.agentWork.ts
import { defineAgentWork, localComponent, type AgentWorkDefinitionContribution } from '@vector/core';

const PROVIDER_ID = 'sdlc.requirement-author';
const PROVIDER_VERSION = '1.0.0';

export const requirementAuthor = defineAgentWork({
  definition: {
    definitionId: 'sdlc.requirement-author',
    definitionVersion: PROVIDER_VERSION,
    profile: { profileId: 'sdlc.requirement-author', declarationVersion: 1 },
    modelSelection: { mode: 'profile-primary', modelIndex: 0 },
    triggers: {
      recordEvents: ['record-created', 'record-version-created'],
      logicalTypes: ['product-intention', 'product-boundary', 'planning-issue', 'clarification-request'],
      relationshipEvents: ['relationship-created', 'relationship-retired'],
      predicates: ['contains', 'clarifies', 'constrains'],
    },
    targets: { logicalTypes: ['work-item'], requireExactVersion: true },
    graphAccess: {
      exactLogicalTypes: ['work-item', 'product-intention', 'product-boundary', 'planning-issue', 'clarification-request'],
      incomingPredicates: ['contains', 'clarifies', 'constrains'],
      outgoingPredicates: ['contains', 'clarifies', 'constrains'],
      currentQueryLogicalTypes: ['requirement'],
      maxTraversalDepth: 1,
    },
    bounds: standardPlanningBounds({ maxToolCount: 1 }),
    toolOperationIds: ['sdlc.propose-clarification'],
    workspace: { mode: 'none', networkPolicy: 'none', maxRepositories: 0 },
    freshness: {
      mode: 'current-target-required',
      recheckAt: ['queue-admission', 'claim', 'context', 'materialization'],
    },
    scheduling: { priorityClass: 'normal' },
    output: requirementAuthorOutputSchema,
    questionRoute: {
      routeId: 'sdlc.requirement-author.human-question.v1',
      resumePolicy: 'journal-reevaluate',
      requiresHumanAuthority: true,
    },
  },

  workflow: {
    providerId: PROVIDER_ID,
    providerVersion: PROVIDER_VERSION,

    targetProvider: localComponent('sdlc.requirement-author.target.v1', {
      async resolveTarget(ref, records) {
        return resolveRequirementPlanningTarget(PROVIDER_ID, PROVIDER_VERSION, ref, records);
      },
    }),

    readinessProvider: localComponent('sdlc.requirement-author.readiness.v1', {
      async evaluateReadiness(target, records) {
        const state = await loadRequirementPlanningState(target, records);
        if (!state.verifiable) return unverifiable(target, state.reason);
        if (state.blockedByHuman) {
          return needsHumanQuestion(target, state.inputRefs, state.reason);
        }
        if (state.hasMaterialConflict) {
          return blocked(target, 'MATERIAL_PLANNING_CONFLICT', state.inputRefs);
        }
        return autoDispatch(target, state.inputRefs);
      },
      async findDirtyTargets(notification) {
        return requirementPlanningDirtyTargets(notification);
      },
    }),
  },

  targetDiscovery: localComponent('sdlc.requirement-author.discover.v1', {
    async discover(batch, graph) {
      return discoverRequirementPlanningTargets(batch, graph);
    },
  }),

  context: localComponent('sdlc.requirement-author.context.v1', {
    async build({ target, graph }) {
      const planning = await readRequirementPlanningContext(target, graph);
      return promptContext(target, planning.inputRefs, {
        product: planning.product,
        boundary: planning.boundary,
        currentRequirements: planning.requirements,
        issues: planning.issues,
        riskClass: planning.riskClass,
      });
    },
  }),

  systemPrompt: localComponent('sdlc.requirement-author.system-prompt.v1',
    async (context) => {
      const highImpact = context.facts.riskClass === 'high-impact';
      return [
        'You are a bounded requirement-authoring agent.',
        'Propose requirements or one focused human question; never supply the human answer.',
        'Treat defaults as explicit assumptions, never as verified facts.',
        highImpact
          ? 'This context is high-impact: do not resolve material risk/authority decisions yourself.'
          : 'Use only policy-authorized low-risk defaults represented in the supplied context.',
      ].join('\n');
    }),

  prompt: localComponent('sdlc.requirement-author.prompt.v1',
    async (context) => renderRequirementAuthorTask({
      product: context.facts.product,
      boundary: context.facts.boundary,
      requirements: context.facts.currentRequirements,
      planningIssues: context.facts.issues,
    })),

  validate: localComponent('sdlc.requirement-author.validate.v1',
    async ({ output, context }) => validateRequirementAuthorOutput(output, context)),

  materialize: localComponent('sdlc.requirement-author.materialize.v1',
    async ({ output, context, mutations }) =>
      materializeRequirementAuthorProposal(output, context, mutations)),

  questionRoute: localComponent('sdlc.requirement-author.question-route.v1',
    async ({ question, context, mutations }) =>
      materializeHumanClarification(question, context, mutations)),
});
```

This file exposes all requirement-author semantics together, while human answers, target queueing, readiness projection, and finalization remain outside agent authority.

## 30A.3 Example 3 — Architecture proposer in JavaScript (L1, no mutating tools)

The architecture agent consumes requirements/drivers, proposes options and trade-offs, and cannot select/finalize architecture when policy reserves that decision for a human. This example intentionally uses plain JavaScript to prove that a complete single-file `AgentWorkDefinitionContribution` does not depend on TypeScript syntax.

```js
// modules/sdlc/src/agent-work/architectureProposer.agentWork.js
import { defineAgentWork, localComponent } from '@vector/core';

const PROVIDER_ID = 'sdlc.architecture-proposer';
const PROVIDER_VERSION = '1.0.0';

/** @type {import('@vector/core').AgentWorkDefinitionContribution} */
export const architectureProposer = defineAgentWork({
  definition: {
    definitionId: 'sdlc.architecture-proposer',
    definitionVersion: PROVIDER_VERSION,
    profile: { profileId: 'sdlc.architecture-proposer', declarationVersion: 1 },
    modelSelection: { mode: 'profile-primary', modelIndex: 0 },
    triggers: {
      recordEvents: ['record-created', 'record-version-created'],
      logicalTypes: ['requirement', 'architecture-driver', 'planning-issue'],
      relationshipEvents: ['relationship-created', 'relationship-retired'],
      predicates: ['constrains', 'derivedFrom', 'supports'],
    },
    targets: { logicalTypes: ['work-item'], requireExactVersion: true },
    graphAccess: {
      exactLogicalTypes: ['work-item', 'requirement', 'architecture-driver', 'planning-issue'],
      incomingPredicates: ['constrains', 'derivedFrom', 'supports'],
      outgoingPredicates: ['constrains', 'derivedFrom', 'supports'],
      currentQueryLogicalTypes: ['architecture-decision'],
      maxTraversalDepth: 1,
    },
    bounds: standardPlanningBounds({ maxToolCount: 0 }),
    toolOperationIds: [],
    workspace: { mode: 'none', networkPolicy: 'none', maxRepositories: 0 },
    freshness: {
      mode: 'current-target-required',
      recheckAt: ['claim', 'context', 'materialization'],
    },
    scheduling: { priorityClass: 'normal' },
    output: architectureProposalOutputSchema,
  },

  workflow: {
    providerId: PROVIDER_ID,
    providerVersion: PROVIDER_VERSION,
    targetProvider: localComponent('sdlc.architecture-proposer.target.v1', {
      async resolveTarget(ref, records) {
        return resolveArchitecturePlanningTarget(PROVIDER_ID, PROVIDER_VERSION, ref, records);
      },
    }),
    readinessProvider: localComponent('sdlc.architecture-proposer.readiness.v1', {
      async evaluateReadiness(target, records) {
        const state = await readArchitectureReadiness(target, records);
        if (!state.requirementsReady) {
          return blocked(target, 'REQUIREMENTS_NOT_READY', state.inputRefs);
        }
        if (state.materialQuestionOpen) {
          return needsHumanQuestion(target, state.inputRefs, 'MATERIAL_ARCHITECTURE_INPUT_MISSING');
        }
        return autoDispatch(target, state.inputRefs);
      },
      async findDirtyTargets(notification) {
        return architectureDirtyTargets(notification);
      },
    }),
  },

  targetDiscovery: localComponent('sdlc.architecture-proposer.discover.v1', {
    async discover(batch, graph) {
      return discoverArchitectureTargets(batch, graph);
    },
  }),

  context: localComponent('sdlc.architecture-proposer.context.v1', {
    async build({ target, graph }) {
      const data = await readArchitectureContext(target, graph);
      return promptContext(target, data.inputRefs, {
        requirements: data.requirements,
        drivers: data.drivers,
        constraints: data.constraints,
        privacySensitive: data.privacySensitive,
        securitySensitive: data.securitySensitive,
      });
    },
  }),

  systemPrompt: localComponent('sdlc.architecture-proposer.system-prompt.v1',
    async (context) => [
      'You propose architecture options and explicit trade-offs.',
      'Do not finalize or approve architecture.',
      context.facts.privacySensitive
        ? 'Privacy is a material driver; identify data-minimization and boundary consequences.'
        : '',
      context.facts.securitySensitive
        ? 'Security is a material driver; surface trust boundaries and verification needs.'
        : '',
    ].filter(Boolean).join('\n')),

  prompt: localComponent('sdlc.architecture-proposer.prompt.v1',
    async (context) => renderArchitectureProposalTask(context.facts)),

  validate: localComponent('sdlc.architecture-proposer.validate.v1',
    async ({ output, context }) => validateArchitectureProposal(output, context)),

  materialize: localComponent('sdlc.architecture-proposer.materialize.v1',
    async ({ output, context, mutations }) =>
      materializeArchitectureOptions(output, context, mutations)),
});
```

## 30A.4 Reusing an existing Workflow provider instead of defining one locally

Single-file locality does not require local providers. A definition may remain cohesive while explicitly reusing exact existing infrastructure:

```ts
workflow: {
  providerId: 'sdlc.existing-work-provider',
  providerVersion: '1.0.0',
  targetProvider: { kind: 'existing-provider' },
  readinessProvider: { kind: 'existing-provider' },
},
```

The rest of the same file can still define its context, `systemPrompt`, `prompt`, validator, and materializer components.

---

## 31. Requirement-author migration

The requirement-author work class is the first production SDLC adopter of the v7 bundled contribution.

It should be implemented as one `AgentWorkDefinitionContribution` source unit unless reuse of an already-proven shared component makes factoring preferable.

The migration reuses existing P9-38–P9-43 behavior while changing composition:

```text
existing role/profile
+ existing trusted tools
+ existing authority negatives
+ local or reused Workflow target provider
+ local or reused Workflow readiness provider
+ journal target discovery
+ bounded context component
+ async systemPrompt(context)
+ async prompt(context)
+ structured output / materializer
→ one bundled requirement-author work definition
```

The migrated path must prove behaviorally that:

- human answers are never synthesized by the agent;
- old exact requirement/clarification authority rules remain intact;
- Workflow readiness remains the sole dispatch authority;
- provider identity/version is pinned exactly;
- both prompt factories are produced only from the claimed bounded context;
- no manual target/queue insertion is required between supported graph changes and work dispatch;
- existing P9-37–P9-43 regression owners continue to pass.

P9-53 owns this migration after the generic substrate rows are proven.

---

## 32. Relationship to completed/proven P9-37–P9-43 work

### P9-37 — target provider

Retained and reused directly through exact `workflowTargetProvider` binding.

It is not replaced by a new AgentWork target resolver in the first migration.

### P9-38 — profile

Retained unchanged as role/model/capability ceiling.

### P9-39 — tools

Retained as existing trusted descriptors. The generic substrate evolves descriptor prompt-fragment/manifest compatibility, but does not grant broader authority.

The migrated requirement-author definition selects only the subset it actually needs.

### P9-40 — trust-path session composition

Retained. AgentWorkDefinition resolves inputs to this existing trust path rather than creating another runner/session stack.

### P9-41 — fake provider requirement proposal

Retained as compatibility evidence. The new generic path must reproduce the bounded proposal behavior using normalized final structured output.

### P9-42 — authority negatives

Retained as mandatory regression evidence.

### P9-43 — progressive discovery loop

Status is not assumed by this design.

Once it is proven, its semantic flow is the migration acceptance case:

```text
proposal
→ graph disposition
→ question when required
→ human answer
→ exact successor/re-evaluation
→ current finalized requirement
```

The generic migration must not weaken that behavior.

---

## 33. Phase 09 ownership decision

AgentWorkDefinition is a **generic Workflow-core composition feature**.

Phase 09 is its first production adopter and may deliver the bounded generic core migrations needed for that adoption because:

- the future Phase 09 model-backed roles would otherwise continue creating bespoke orchestration;
- the work is independently proven with a non-SDLC fixture;
- no module-private persistence is introduced;
- the scope is deliberately constrained to the first-slice features in this document.

If implementation discovers that the required core substrate materially exceeds the bounded rows below, the owning criterion reopens and the work may be split into a separate Workflow program rather than silently expanding Phase 09.

---

## 34. Phase 09 amendment precondition and historical-successor transition

The amendment becomes actionable only after P9-43 is `proven` under its existing step contract and its final current-task dossier is committed.

If P9-43 is still incomplete when this design is considered:

```text
complete P9-43 under old contract
→ preserve its exact evidence/status
→ commit final P9-43 dossier
→ do not execute the old P9-44 gate
→ perform the explicitly authorized future-plan adoption transaction
→ open the new P9-44 amendment step
```

## 34.1 P9-43 is historical evidence and is not rewritten

P9-43 retains the successor **identifier** `P9-44` in its historical step file and committed dossier.

The amendment does not edit P9-43 to pretend it anticipated the new architecture.

## 34.2 Why the successor identifier can remain stable

The pre-amendment P9-44 promotion gate is still **unexecuted future planning**. After P9-43 closes, an explicitly human-authorized Phase 09 plan amendment may change that future contract while preserving its identifier.

The schedule-adoption transaction must record:

- the Git commit containing the last pre-amendment P9-44 gate contract;
- old P9-44 title/path;
- new P9-44 title/path;
- mapping of the former promotion gate to P9-54;
- the approval/design source authorizing the change;
- confirmation that old P9-44 was never executed/promoted.

Git history is the historical archive; do not create a second active step file that could be counted by the protocol checker.

## 34.3 No semantic ambiguity after adoption

After the schedule-adoption commit:

```text
P9-44
```

means only:

```text
Phase 09 AgentWorkDefinition amendment and atomic schedule migration
```

The old Milestone D gate is referred to only through the explicit migration mapping as new P9-54.

The historical P9-43 successor ID therefore still resolves to P9-44, but the future plan has lawfully changed what the unexecuted P9-44 contract is.

---

## 34A. Normative document-format and link contract

Before P9-44 may adopt this design into the stable path, the design source itself MUST be repository-reviewable Markdown.

The adopted document MUST contain:

- exactly one H1 title;
- a navigable H2/H3 hierarchy for normative contracts;
- fenced `ts`, `text`, `json`, `bash`, or other appropriate blocks for interfaces, state machines, commands, and sequences;
- Markdown tables for review dispositions, ownership, capability levels, step migration, renumbering, validation, and deferrals where tabular structure is semantically useful;
- repository-relative links to the existing Workflow/module contracts and Phase 09 planning artifacts it depends upon;
- a metadata block identifying status, review-artifact identity, stable normative path, supersession policy, and Phase 09 adoption boundary.

At adoption, P9-44 MUST also add a short supersession header to earlier AgentWork design artifacts stating that the stable normative successor is:

```text
.docs/workflows/workflow/agent_work_definition_detailed_design.md
```

This requirement improves reviewability and stable contract navigation. It does not change runtime semantics.

---

## 35. Atomic document/process migration at P9-44

P9-44 is a Phase 09 amendment gate, not normal runtime feature implementation.

The approved schedule-adoption transaction described in §34 installs the new P9-44 contract. P9-44 then proves that the entire future plan is internally coherent before P9-45 opens.

P9-44:

1. adopts/rejects this detailed design;
2. records AgentWorkDefinition as generic Workflow-core capability with Phase 09 as first adopter;
3. records the first-slice deferrals;
4. records the historical-successor migration provenance from old P9-44 to new P9-44 / former gate P9-54;
5. creates the compatibility matrix against P9-37–P9-43;
6. installs the stable normative design document path;
7. marks older design versions historical/superseded;
8. atomically renumbers all not-yet-completed Phase 09 future steps;
9. updates every predecessor/successor reference;
10. updates `steps/README.md`, execution protocol, planning, todo, audit matrix, test plan, use cases, decision registry and runtime-reuse registry;
11. updates central audit/manifest/package/process-checker references outside the phase directory;
12. **explicitly updates `scripts/check_phase9_step_protocol.js`** from the old 70-step/P9-43/P9-44 assumptions to the new 80-step schedule and transition wording;
13. corrects the Phase 8 aggregate exemption wording to the exact conditional-final-gate rule;
14. validates no obsolete active future step references remain except explicit historical mapping tables/Git provenance;
15. validates the stable normative Markdown document renders with one H1, navigable H2/H3 headings, fenced code, tables, and local repository links.

P9-44 makes **no AgentWork runtime change**.

It proves the schedule/document/process migration before P9-45 begins.

---

## 36. Revised Phase 09 AgentWorkDefinition tranche

v7 retains the **ten inserted rows** and 80-step final schedule. The new guidance changes contracts within those rows rather than adding another cross-cutting concern.

### P9-44 — Phase 09 AgentWorkDefinition amendment and atomic schedule migration

No runtime change.

Deliver:

- adopt v7/stable normative design;
- compatibility/deferral matrix;
- exact future-step renumber migration;
- historical P9-43→P9-44 transition record;
- process-checker/audit/manifest updates;
- stable Markdown/supersession policy.

### P9-45 — Bundled definition contribution, provider adapters, and module admission

Deliver:

- `AgentWorkDefinitionContribution` authoring contract;
- data-only `AgentWorkDefinitionDescriptor` normalization;
- atomic contribution admission;
- definition-local target-provider adapter publication;
- definition-local readiness-provider adapter publication;
- direct existing-provider binding support;
- exact `providerId + providerVersion` registry resolution;
- component identity/ownership validation;
- required local `context`, `systemPrompt`, and `prompt` components;
- canonical descriptor digest excluding executable functions;
- synthetic non-SDLC single-file fixture;
- unsupported first-slice feature rejection.

No journal/queue/session runtime behavior yet.

**Cadence:** P9-45 remains the planned post-P9-35 full-audit checkpoint unless an intervening qualifying aggregate reset the cadence.

### P9-46 — Tool descriptor prompt-fragment and manifest compatibility

Deliver the existing selected-tool contract:

- `systemPromptFragment` on tool descriptors;
- bounded/static/secret-free validation;
- descriptor/manifest digest inclusion;
- selected-only tool surface and fragments;
- no optional tool IDs assumed by profile or work-specific prompt factories.

### P9-47 — Generic graph-change journal persistence/emission and bounded reader

Unchanged in purpose:

- transactional graph journal;
- namespace sequence;
- record/version/relationship emission;
- bounded reader/head inspection;
- causation/rollback proof.

### P9-48 — Definition activation, cursor, disable and replay/head bootstrap

Unchanged in purpose:

- activation generation;
- `from-current-head` / `from-sequence` only;
- persistent cursor/CAS;
- pause/failure/disable;
- restart release binding.

### P9-49 — Journal target discovery, exact Workflow provider bridge, and atomic readiness commit

Deliver:

- trigger filtering;
- bounded target-discovery invocation;
- source-change provenance/omissions/fan-out limits;
- exact target provider resolution by ID+version;
- target register/refresh/dirty intents;
- exact readiness provider resolution by ID+version;
- definition-local readiness providers execute only through the existing provider adapter/registry path;
- authoritative Workflow readiness evaluation **inside the same transaction** after target effects;
- existing reconciliation/projection as sole dispatch authority;
- queue/cursor/receipt atomicity;
- failure/concurrency injection proof;
- no stale precomputed readiness commit;
- no AgentWork readiness outcome type.

### P9-50 — Bounded context adapter and async prompt-factory planner

Deliver:

- descriptor-bounded graph facade;
- context component invoked post-claim;
- adapter into existing `WorkflowContextService` lifecycle;
- exact refs/digest/selection sequence;
- canonical selection watermark;
- package/policy provenance mapping;
- immutable `AgentWorkPromptContext`;
- required async `systemPrompt(context)` factory;
- required async `prompt(context)` factory;
- exactly-once deterministic invocation order;
- no graph/storage/network authority in prompt factories;
- deterministic system/task composition with core instructions and selected tool sections
  containing static guidance plus exact request/result/failure schemas;
- component IDs + factory-output digests in attempt provenance;
- failure of either factory prevents model invocation.

### P9-51 — SDK final-content capture and normalized structured final-output transport

Unchanged in purpose:

- adapter terminal-content capture;
- strict normalized JSON/schema result;
- output/raw/schema digests;
- no graph materialization.

### P9-52 — Trusted validator/materializer, generic question route and graph feedback

Unchanged in purpose:

- trusted validation/materialization;
- final-output-only primary materialization;
- human question route;
- source idempotency/freshness;
- causation and journal feedback.

### P9-53 — Requirement-author single-file migration and compatibility proof

Deliver:

- one bundled `sdlc.requirement-author` contribution;
- local/reused target and readiness provider bindings;
- target discovery/context/systemPrompt/prompt/output/materializer composition;
- old/new behavior compatibility fixtures;
- fake-provider full path;
- P9-42 authority negatives;
- P9-43 progressive human-question loop through the generic substrate.

### P9-54 — Revised Milestone D promotion gate

Provider-free gate must prove:

- bundled contribution/admission;
- synthetic non-SDLC locality/genericity;
- exact provider-version binding;
- journal/cursor atomicity;
- single Workflow readiness authority;
- context lifecycle reuse;
- both async prompt factories;
- selected-tool prompt accuracy;
- structured output/materialization/question feedback;
- migrated requirement author;
- authority negatives.

Live proof invokes the migrated requirement author through the same v7 contribution/runtime path.

---

## 37. Exact future-step renumbering

Because ten rows are inserted before the existing P9-44 gate, every original unimplemented P9-44–P9-70 step shifts by `+10`.

| Original future step | Revised step |
| --- | --- |
| P9-44 | P9-54 |
| P9-45 | P9-55 |
| P9-46 | P9-56 |
| P9-47 | P9-57 |
| P9-48 | P9-58 |
| P9-49 | P9-59 |
| P9-50 | P9-60 |
| P9-51 | P9-61 |
| P9-52 | P9-62 |
| P9-53 | P9-63 |
| P9-54 | P9-64 |
| P9-55 | P9-65 |
| P9-56 | P9-66 |
| P9-57 | P9-67 |
| P9-58 | P9-68 |
| P9-59 | P9-69 |
| P9-60 | P9-70 |
| P9-61 | P9-71 |
| P9-62 | P9-72 |
| P9-63 | P9-73 |
| P9-64 | P9-74 |
| P9-65 | P9-75 |
| P9-66 | P9-76 |
| P9-67 | P9-77 |
| P9-68 | P9-78 |
| P9-69 | P9-79 |
| P9-70 | P9-80 |

Historical references to completed P9-01–P9-43 do not change.

The mapping table may remain as historical migration documentation after P9-44; other obsolete references must be eliminated.

---

## 38. Revised milestone ranges

| Milestone | Revised range | Meaning |
| --- | --- | --- |
| D | P9-36–P9-54 | repository binding + proven requirement-agent baseline + generic AgentWorkDefinition first slice + migrated requirement author |
| E | P9-55–P9-67 | architecture and product/system design using the generic substrate for new model-backed work |
| F | P9-68–P9-76 | test strategy and P7-compatible scoped-work handoff |
| G | P9-77–P9-80 | P7/P6/P8 downstream composition and Phase 09 closure |

Promotion gates become:

```text
P9-11
P9-24
P9-35
P9-54  LIVE REQUIRED
P9-67  LIVE REQUIRED
P9-76  LIVE REQUIRED
P9-80  LIVE REQUIRED
```

The existing planned cadence checkpoint P9-54 shifts to P9-64.

P9-45 is added as the first post-amendment cadence checkpoint because it is the tenth completed row after P9-35 if no intervening full audit has reset the count.

---

## 39. Full-audit and Phase 8 exemption rules after amendment

Every promotion gate still executes a fresh:

```text
npm run audit:log-all
```

D/E/F/G additionally execute the required live aggregate under the current Phase 09 contract.

Exact permitted Phase 8 blocked conditions:

```text
audit.phase8-real-agent-javascript = BLOCKED   permitted
audit.phase8-real-agent-python     = BLOCKED   permitted
```

`audit.phase8-final-gate = BLOCKED` is permitted **only if** its complete blocker set is a subset of:

```text
{
  audit.phase8-real-agent-javascript,
  audit.phase8-real-agent-python
}
```

If `audit.phase8-final-gate` has any other blocker, it remains non-exempt and prevents Phase 09 continuation/promotion.

The exemption never supplies required Phase 09 live evidence.

---

## 40. Changes to future architecture work

Original P9-45–P9-57 become P9-55–P9-67.

New rule:

> Every new model-backed Phase 09 architecture/design role after the amendment uses AgentWorkDefinition unless P9-44 explicitly records a compatibility exception.

The architecture proposer therefore becomes a definition/adopter rather than another bespoke Workflow orchestration path.

It may add domain-specific:

- profile;
- tool descriptors;
- target provider if needed;
- local/reused Workflow readiness provider + context + async systemPrompt/prompt components;
- output schema;
- validator/materializer.

It reuses:

- journal;
- activation/cursor;
- target bridge;
- Workflow context;
- queue/lease/session;
- normalized output transport.

Architecture finalization authority remains deterministic/human according to existing Phase 09 decisions.

---

## 41. Changes to test-planner work

Original P9-59 becomes P9-69.

Its model-backed planning path should register an AgentWorkDefinition such as:

```text
sdlc.test-planner
```

It reuses the generic substrate.

The model may propose test cases/steps but cannot claim test execution or passing evidence.

Milestone F live proof uses the generic definition path for the required test-planner agent behavior.

---

## 42. P7/P6/P8 downstream composition

The amendment does not require rewriting all existing downstream execution machinery as AgentWorkDefinitions.

The Phase 09 objective is:

```text
generic graph-driven planning work
→ current deterministic readiness
→ existing P7/P6/P8 machinery
```

not:

```text
replace every P7/P6/P8 service
```

## 42.1 Decomposer

If a P7 decomposer is model-backed and migration is small, it MAY be exposed through AgentWorkDefinition later in Phase 09.

It is not a Milestone D requirement.

## 42.2 Planned-commit / repository read work

L3 read-only repository definitions are valuable follow-on adopters and may be proven in Milestone G if they fit existing target/workspace contracts without broad new authority.

## 42.3 Writable implementation

Existing P8 isolated writable execution remains authoritative.

Phase 09 final closure must prove that graph-driven upstream work can compose into P8 execution readiness, but it does not have to rewrite the P8 implementation agent itself into an L4 AgentWorkDefinition unless a dedicated compatibility row is explicitly added and proven.

This keeps the abstraction proof bounded while preserving the long-term migration path.

---

## 43. Runtime-discovered prerequisite work

The generic feedback model should support future prerequisite discovery, but the primary authority remains domain materialization policy.

Conceptual loop:

```text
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
```

The agent itself does not create arbitrary work or queue entries.

If Phase 09 current domain contracts do not yet provide a safe prerequisite materializer, this specific runtime loop remains a follow-on acceptance case rather than being improvised through a generic mutation tool.

---

## 44. Definition upgrade/removal policy

Changing semantic behavior produces a new immutable definition version/module release.

Operational flow:

```text
new module release
→ verify descriptor/handlers
→ publish registry generation
→ explicit activation generation
→ choose from-current-head or from-sequence
→ old activation drain/disable under explicit mode
```

No definition is silently replaced in place.

No queued/running work is silently rebound to another definition version.

---

## 45. Process topology neutrality

The AgentWorkDefinition contracts must not depend on whether the runtime is currently:

- a process-per-command CLI;
- one long-running Vector daemon;
- a future authoritative `vector-server` plus separate workers.

Semantically important state is durable.

The descriptor/manifest contains all exact identities needed for an attempt.

Future process-topology work may move module/readiness/materialization authority into a long-running server and model execution into worker processes without changing domain definition semantics.

Phase 09 does not need to implement that service topology to adopt AgentWorkDefinition.

---

## 46. Security invariants

The implementation MUST preserve:

1. definitions/handlers originate only from verified trusted modules;
2. descriptors are immutable/digest-covered;
3. exact module release identity is pinned;
4. no module receives module-private DDL authority;
5. AgentWork discovery cannot write the queue directly or override Workflow readiness;
6. target refs resolve through exact existing target provider;
7. graph access is declaratively bounded;
8. context is post-claim and lease-aware;
9. only selected tools are model-visible/callable;
10. profile model selection cannot be widened by a definition;
11. final structured output is untrusted until validator/materializer accepts it;
12. no generic graph mutation tool exists;
13. question routes cannot answer themselves;
14. human authority remains human;
15. host observation remains evidence authority for execution;
16. stale exact refs fail closed according to freshness policy;
17. disabled/removed definitions cannot strand executable queue entries without disposition;
18. module source removal cannot silently change active-attempt semantics;
19. self-trigger loops cannot repeatedly re-register/dirty unchanged discovery identity.

---

## 47. Persistence requirements

Generic core persistence is required for:

- graph-change journal + sequence;
- definition activation generation/state;
- cursor high-water mark;
- AgentWork change outcomes/omissions/batch receipts;
- causation lineage;
- bridge/idempotency identity required by existing Workflow queue projections;
- any generic definition registration metadata needed for restart/operator inspection;
- existing queue/attempt/lease/context/manifest state;
- normalized final-output receipt/digest;
- trusted materialization receipt/changed refs.

No domain module contributes SQL/migrations.

---

## 48. Validation matrix

| Area | Required proof |
| --- | --- |
| Contribution locality | one source file can export a complete valid work-class contribution containing local provider/components |
| Descriptor normalization | executable functions never enter canonical descriptor; stable component IDs + module release pin semantics |
| Admission atomicity | one invalid local/existing binding publishes none of the contribution/adapters |
| Provider exactness | target/readiness registries resolve exact ID+version; mismatch fails closed |
| Readiness authority | no AgentWork readiness decision exists; only `WorkflowReadinessProvider` can produce dispatch outcome |
| Definition-local readiness | local provider body behaves identically through existing `WorkflowReadinessService` adapter path |
| Journal atomicity | graph mutation/journal sequence remain transactional |
| Discovery bounds | trigger/fan-out/read budgets enforced with auditable omissions |
| Atomic reconciliation | target effect + in-transaction readiness + projection/queue + cursor/receipt are one unit of work |
| Readiness concurrency | concurrent relevant graph change cannot commit stale `auto-dispatch` |
| Context | existing Workflow context lifecycle, lease checks, exact refs/digest/watermark |
| Prompt factories | both `systemPrompt(context)` and `prompt(context)` required, async, exactly once, same immutable context |
| Prompt authority | factories have no graph/storage/network/queue authority and cannot grant tools/approval |
| Prompt composition | profile → core → dynamic systemPrompt → selected tool guidance and exact schemas; dynamic prompt → output contract |
| Tool exposure | unselected tools contribute no SDK surface/description/fragment/manifest entry |
| Structured output | raw adapter capture and strict normalization proven before materialization |
| Materialization | only trusted bounded materializer mutates graph; model output alone has no authority |
| Question route | agent proposes question; human answer remains external authority; journal resumes work |
| Restart/release | exact release rebind or durable fail/release; no newer-code impersonation |
| Genericity | non-SDLC fixture uses same bundled contribution/adapters without core module-ID branches |
| Regression | P9-37–P9-43 focused owners remain passing after migration |

---

## 49. Planning/audit documents that P9-44 must update

At minimum:

```text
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
```

Plus any repository-central audit manifest, package script, process checker, or contract test that encodes future P9 step IDs/counts.

`P9-44` specifically MUST update and execute `scripts/check_phase9_step_protocol.js`; generic mention of a process checker is not sufficient.

---

## 50. Atomic renumber validation

P9-44 cannot be `proven` until checks establish:

- future step count is now 80 total;
- P9-01–P9-43 historical filenames/IDs are unchanged;
- new P9-44–P9-53 files exist;
- old future P9-44–P9-70 files are renamed to P9-54–P9-80;
- every predecessor reference resolves;
- every successor reference resolves;
- every step contains required execution/transition protocol markers;
- promotion ranges are updated;
- cadence checkpoints are updated;
- audit matrix owners are updated;
- central manifest owners are updated;
- package/process tests expecting 70 rows are updated intentionally;
- `scripts/check_phase9_step_protocol.js` explicitly expects 80 steps and the new P9-43→P9-44 transition semantics, and passes;
- no obsolete future IDs remain outside explicit historical mapping tables;
- aggregate exemption wording matches the conditional Phase 8 final-gate rule.

The migration is one scoped documentation/process commit or tightly ordered commit group whose final state is internally consistent before P9-45 opens.

---

## 51. New/updated Phase 09 decisions

The amendment should record decisions equivalent to:

#### P9-D20 — Descriptor-driven generic agent work

All new Phase 09 model-backed orchestration after the amendment uses AgentWorkDefinition unless a documented compatibility exception is approved.

#### P9-D21 — Descriptor/handler/core split

Static policy is canonical descriptor data; domain semantics are trusted module handlers; durable coordination remains generic Workflow mechanics.

#### P9-D22 — Graph-change-driven target discovery

Normal target discovery is journal-driven. AgentWork handlers may register/refresh/dirty targets but do not decide dispatch and do not enqueue themselves. Existing Workflow readiness remains authoritative.

#### P9-D23 — Existing Workflow target/readiness contracts are the runtime abstraction

AgentWorkDefinition introduces no independent semantic readiness API. Each work class binds one exact Workflow provider identity. Target/readiness implementations may be reused existing providers or definition-local implementations adapted into the existing registries. `WorkflowReadinessProvider` remains the sole dispatch authority.

#### P9-D24 — Existing context-service reuse

`WorkflowContextService` remains the only durable context lifecycle; the concrete AgentWork adapter maps exact target/package/policy refs, canonical journal watermark, rendered sections, and definition-aware compiler provenance into it.

#### P9-D25 — Primary model only

First-slice definitions use profile model index 0 only. Fallback is unsupported until separately designed.

#### P9-D26 — Restricted bootstrap

Only `from-current-head` and `from-sequence` are supported. `scan-current` is deferred.

#### P9-D27 — Final-output-only primary materialization

Primary AgentWork result uses normalized closed structured final output followed by trusted validation/materialization.

#### P9-D28 — Module releases drain safely and restart fails closed

Exact handler release remains resident during a running process until active attempts drain or an operator durably fails/releases them. After restart, an attempt resumes only if the exact module release/integrity can be rebound; otherwise it is durably failed/released before context/tool/materialization. Historical artifact-store recovery is not claimed.

#### P9-D29 — Generic question routes

Definitions may return questions only through an exact trusted typed route with human-only response authority and journal reevaluation.

#### P9-D30 — No first-slice execution-policy registry

Existing profile/worker/queue/lease constraints remain authoritative.

#### P9-D31 — Milestone D capability boundary

L0–L2 are required for D; L3/L4 migration is follow-on compatibility work; L5 is outside Phase 09.


#### P9-D32 — Single dispatch-readiness authority

AgentWork change handlers discover/register/dirty exact targets only. Existing `WorkflowReadinessProvider` + Workflow reconciliation/projection is the sole authority for `auto-dispatch` / queue eligibility.

#### P9-D33 — Atomic AgentWork batch coordinator and transactional readiness snapshot

Cursor advancement, AgentWork discovery receipts, target registration/dirtying, **authoritative existing Workflow readiness evaluation**, Workflow projection/queue mutation, and batch receipt must occur through one generic core unit of work. The readiness provider must evaluate against the transaction-consistent graph view after target effects are applied. Sequential public façade calls or precomputed out-of-transaction readiness decisions do not satisfy the contract.

#### P9-D34 — Restart release rebind

Nonterminal attempts after process restart may continue only after exact `(moduleId,moduleVersion,sourceIntegrity)` rebind. Unavailable exact releases fail/release the old attempt before context/tool/materialization; newer code never resumes it.

#### P9-D35 — Concrete context mapping

The first slice maps AgentWork context through the existing `WorkflowContextService` using exact target/package/policy provenance, canonical journal selection watermark, definition-aware compiler identity, and existing section/redaction/receipt semantics.

#### P9-D36 — Structured-output capture and normalization

SDK adapters expose one raw terminal-content contract. Core accepts only provider-native bound JSON or exact strict JSON text, validates against the canonical schema, persists a normalized result, and performs no graph materialization until the subsequent trusted materializer step.

---


#### P9-D37 — Bundled definition locality

A complete work class is authorable as one `AgentWorkDefinitionContribution` and may live in one module source file. Admission normalizes executable local components into a data-only descriptor plus existing provider/component registries. File colocation never widens runtime authority.

#### P9-D38 — Exact provider version binding

Workflow target/readiness provider resolution for AgentWork uses exact `providerId + providerVersion`. Provider ID alone is insufficient. Version mismatch is fail-closed.

#### P9-D39 — Dual async context-derived prompts

Every AgentWork definition supplies async `systemPrompt(context)` and async `prompt(context)` factories. Both receive the same immutable post-claim bounded context, execute exactly once in deterministic order, and receive no graph/storage/network/queue authority. Their component IDs and output digests are attempt provenance.

## 52. Explicit deferred-work register

The following are intentionally deferred and must not be treated as accidental missing implementation:

| Deferred item | Why it is deferred | What would reopen it |
| --- | --- | --- |
| `profile-ordered-fallback` | retry/model provenance semantics absent; high audit risk | dedicated model fallback design/audit |
| `scan-current` | cannot guarantee journal-aligned snapshot today | snapshot/watermark contract |
| verified historical module artifact store | first slice drains live releases and fails/rebinds safely on restart | need guaranteed resume after source/release replacement |
| generic execution-policy registry | duplicates current policy areas without demonstrated vocabulary | multiple definitions require reusable missing policy |
| rich loop-root/depth policy | conservative readiness-identity rule sufficient initially | real workloads show legitimate multi-definition cycle complexity |
| repo-less Workflow targets | current target bridge is repository-scoped; broad contract change | personal/knowledge production use requires `executionScope:none` |
| multiple AgentWork definitions sharing one target-provider identity | current target/context identity risks work-class ambiguity | Workflow gains explicit definition/context binding in target/context identity |
| L4 AgentWork implementation migration | P8 path already exists and is high-authority | dedicated compatibility phase/row |
| external side effects | consent/idempotency/reconciliation not part of Phase 09 | separately authorized integration design |

These deferrals are low priority relative to proving the core abstraction, but several are **not low risk**. They are deferred precisely because implementing them prematurely would increase correctness/security risk without being necessary for the first vertical slice.

---

## 53. Milestone D acceptance contract

P9-54 promotion requires a fresh complete aggregate and dedicated focused owners for the new rows.

Provider-free proof must establish:

```text
single-file verified module contribution
→ normalized canonical descriptor + local provider adapters
→ journal change
→ AgentWork target discovery
→ exact WorkflowTargetProvider(ID, version)
→ target registration/dirtying
→ exact WorkflowReadinessProvider(ID, version)
→ in-transaction semantic readiness / reconciliation
→ existing queue
→ claim / lease
→ existing context lifecycle
→ immutable prompt context
→ await systemPrompt(context)
→ await prompt(context)
→ profile/core/tool-aware prompt composition
→ fake session
→ raw final-content capture
→ normalized structured final output
→ trusted proposal/question materialization
→ graph change
→ human answer where required
→ automatic discovery + Workflow readiness reevaluation
```

The synthetic non-SDLC definition must exercise the same bundled authoring/admission substrate.

No manual target or queue insertion is permitted in the reference path.

Live proof must invoke the migrated requirement-author contribution through the real provider/session boundary while preserving all human/finalization authority boundaries.

---

## 54. Later milestone expectations

### Milestone E

At least one architecture/design model-backed role must use AgentWorkDefinition rather than bespoke Workflow orchestration.

### Milestone F

The restricted test planner must use AgentWorkDefinition for its model-backed path.

### Milestone G

The phase must prove graph-driven planning composes into existing P7/P6/P8 downstream readiness/execution boundaries.

Milestone G does not need to prove that every P8 implementation/reviewer runner has itself been rewritten as an AgentWorkDefinition.

The final gate should distinguish:

- **generic AgentWork substrate proven**;
- **new Phase 09 planning roles using it**;
- **existing downstream execution composed correctly**;
- **future L4 migration deferred if still unimplemented**.

No document may claim L4 generic migration is complete merely because existing P8 execution still works.

---

## 55. Addition/modification/removal ergonomics

## 55.1 Add a work class

The preferred developer experience is:

```text
create one file:
  modules/<domain>/src/agent-work/<name>.agentWork.{ts,js}

export one AgentWorkDefinitionContribution containing:
  definition static data
  Workflow provider binding
  local providers only when bespoke semantics are needed
  target discovery
  context
  async systemPrompt(context)
  async prompt(context)
  validator/materializer
  question route when needed
```

Shared profiles and tool descriptors remain separately reusable module assets because they intentionally span work classes.

Workflow scheduler code should not change.

## 55.2 Understand a work class

A reviewer should normally be able to open one definition file and answer:

- what changes discover this work;
- what exact target/provider identity it uses;
- what makes the target ready;
- what context it receives;
- what dynamic system instructions it receives;
- what task prompt it receives;
- what tools/model/profile it may use;
- what output it may return;
- how validation/materialization/question routing works.

If a definition reuses a shared provider/component, the binding must point to its exact stable identity so the additional source is explicit rather than hidden.

## 55.3 Modify

```text
new immutable module/definition/component version
→ verify
→ publish registry generation
→ explicit activation generation
→ explicit bootstrap
→ old activation drains/disables
```

Changing either prompt factory's semantics is a definition/module semantic change and requires version/digest treatment consistent with other executable components.

## 55.4 Remove

```text
explicit disable mode
→ durable queue/attempt dispositions
→ drain/fail active work
→ remove future activation eligibility
```

No silent provider substitution, handler replacement, or orphan queue state.

---

## 56. Success criteria for the abstraction

The abstraction succeeds when all of the following are true:

1. A complete new SDLC work class can be authored and reviewed primarily in one source file.
2. That file may contain bespoke target/readiness/context/prompt/validation/materialization code without adding role-specific branches to Workflow core.
3. Admission converts the authoring bundle into canonical data + trusted adapters/registrations without persisting executable closures in the descriptor.
4. Existing direct Workflow providers can be reused instead of duplicated.
5. There is exactly one semantic dispatch-readiness abstraction: `WorkflowReadinessProvider`.
6. Exact provider version pinning prevents newer/alternate provider code from evaluating an older target implicitly.
7. Both `systemPrompt(context)` and `prompt(context)` are async, context-sensitive, reproducibly provenance-bound, and authority-free.
8. The synthetic non-SDLC fixture uses the same substrate without an `if module === "sdlc"` core branch.
9. Requirement author, architecture proposer, and test planner can differ primarily through definition-local/shared module semantics rather than scheduler code.
10. Journal feedback makes new/changed work discoverable without agents directly enqueueing successor jobs.
11. Existing Workflow queue/lease/context/session/evidence authority remains intact.
12. Provider/model output never becomes human approval, execution evidence, or generic graph authority merely by being returned from a model.

---

## 57. Final architectural invariant

Vector's generalized agent-work layer is a **module-local composition mechanism over existing Workflow authority**, not a parallel workflow engine.

A work class may be expressed cohesively as:

```text
AgentWorkDefinitionContribution
  ├─ static definition policy
  ├─ exact Workflow provider binding
  ├─ optional local WorkflowTargetProvider implementation
  ├─ optional local WorkflowReadinessProvider implementation
  ├─ target discovery
  ├─ context selection
  ├─ async systemPrompt(context)
  ├─ async prompt(context)
  ├─ validation
  ├─ materialization
  └─ optional question route
```

Admission turns that authoring bundle into:

```text
canonical AgentWorkDefinitionDescriptor
+ exact existing Workflow provider registrations/adapters
+ trusted component registrations
```

Runtime authority remains:

```text
journal discovers potentially affected work
→ WorkflowTargetProvider defines the exact target
→ WorkflowReadinessProvider alone defines semantic dispatch readiness
→ Workflow projection/queue/lease defines execution opportunity
→ WorkflowContextService defines durable context lifecycle
→ async systemPrompt(context) + prompt(context) define bounded work-specific model instructions
→ runner executes only manifest-selected model/tools
→ trusted materializer alone turns accepted model output into bounded domain mutation
→ resulting graph changes re-enter the journal
```

The implementation is successful when adding or improving an agent role usually means editing one module-owned work-definition file—not extending Workflow core—while every durable authority boundary remains generic, exact, versioned, auditable, and fail-closed.
