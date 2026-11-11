import type { QualifiedRecordVersionRef } from '../relationships/references.js';
import type {
  WorkflowTarget,
  WorkflowTargetProvider,
  WorkflowReadinessProvider,
} from '../workflow/contracts.js';

export interface AgentWorkModuleReleaseBinding {
  readonly moduleId: string;
  readonly moduleVersion: string;
  readonly sourceIntegrity: `sha256:${string}`;
  readonly releaseAvailability: 'resident-until-drained';
}

export interface AgentWorkTriggerPolicy {
  readonly recordEvents: readonly ('record-created' | 'record-version-created')[];
  readonly logicalTypes: readonly string[];
  readonly relationshipEvents: readonly ('relationship-created' | 'relationship-retired')[];
  readonly predicates: readonly string[];
}

export interface AgentWorkTargetPolicy {
  readonly logicalTypes: readonly string[];
  readonly requireExactVersion: true;
  readonly maxTargetsPerSourceChange: number;
}

export interface AgentWorkGraphAccessPolicy {
  readonly exactLogicalTypes: readonly string[];
  readonly incomingPredicates: readonly string[];
  readonly outgoingPredicates: readonly string[];
  readonly currentQueryLogicalTypes: readonly string[];
  readonly maxTraversalDepth: 0 | 1;
}

export interface AgentWorkBounds {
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

export type AgentWorkReferenceFileEncoding = 'utf8' | 'base64';

/** A reviewed, module-relative file descriptor admitted for one structured completion. */
export interface AgentWorkReferenceFileDeclaration {
  readonly name: string;
  readonly path: string;
  readonly type: string;
  readonly purpose: string;
  readonly encoding?: AgentWorkReferenceFileEncoding;
}

/** Serializable structured-completion inputs; the approved filesystem root is runtime-only. */
export interface AgentWorkCompletionDeclaration {
  readonly taskSchema?: Readonly<Record<string, unknown>>;
  readonly referenceFiles: readonly AgentWorkReferenceFileDeclaration[];
  readonly maxFileBytes: number;
  readonly maxTotalFileBytes: number;
}

export interface AgentWorkspaceRequirement {
  readonly mode: 'none' | 'read-only-repository' | 'isolated-writable-worktree';
  readonly networkPolicy: 'none' | 'allowlisted';
}

export interface AgentWorkFreshnessPolicy {
  readonly mode: 'historical-exact-version' | 'current-target-required' | 'snapshot-bound' | 'rebase-required';
  readonly recheckAt: readonly ('queue-admission' | 'claim' | 'context' | 'materialization')[];
}

export interface AgentWorkOutputContract {
  readonly outputContractId: string;
  readonly resultSchema: Readonly<Record<string, unknown>>;
  readonly allowedOutcomeKinds: readonly ('proposal' | 'finding' | 'recommendation' | 'question' | 'blocked' | 'no-op')[];
  readonly materializationMode: 'final-output-only';
}

export interface AgentWorkQuestionRoute {
  readonly routeId: string;
  readonly materializerId: string;
  readonly outputSchema: Readonly<Record<string, unknown>>;
  readonly resumePolicy: 'journal-reevaluate';
  readonly requiresHumanAuthority: true;
}

export interface AgentWorkDefinitionConfig {
  readonly definitionId: string;
  readonly definitionVersion: string;
  readonly profile: { readonly profileId: string; readonly declarationVersion: number };
  readonly modelSelection: { readonly mode: 'profile-primary'; readonly modelIndex: 0 };
  readonly triggers: AgentWorkTriggerPolicy;
  readonly targets: AgentWorkTargetPolicy;
  readonly graphAccess: AgentWorkGraphAccessPolicy;
  readonly bounds: AgentWorkBounds;
  readonly toolOperationIds: readonly string[];
  readonly workspace: AgentWorkspaceRequirement;
  readonly freshness: AgentWorkFreshnessPolicy;
  readonly scheduling: { readonly priorityClass: 'background' | 'normal' | 'expedite' };
  readonly output: AgentWorkOutputContract;
  readonly completion?: AgentWorkCompletionDeclaration;
  readonly questionRoute?: AgentWorkQuestionRoute;
  readonly loopControl?: { readonly requireMaterialDiscoveryChangeForSelfReevaluation: true };
}

export type AgentWorkTargetProviderBody = Omit<WorkflowTargetProvider, 'providerId' | 'version'>;
export type AgentWorkReadinessProviderBody = Omit<WorkflowReadinessProvider, 'providerId' | 'version'>;

export interface AgentWorkPromptContext {
  readonly definition: { readonly definitionId: string; readonly definitionVersion: string; readonly descriptorDigest: `sha256:${string}` };
  readonly target: WorkflowTarget;
  readonly inputRefs: readonly QualifiedRecordVersionRef[];
  readonly inputDigest: `sha256:${string}`;
  readonly selectionSequence: bigint;
  readonly facts: Readonly<Record<string, unknown>>;
}

export interface AgentWorkContextComponentRequest {
  readonly definition: AgentWorkDefinitionDescriptor;
  readonly target: WorkflowTarget;
  readonly records: import('../workflow/contracts.js').WorkflowTargetRecordReader;
  readonly workflow: import('../workflow/contracts.js').WorkflowContextBundle;
}

export type AgentWorkSemanticContextResult =
  | { readonly status: 'ready'; readonly inputRefs: readonly QualifiedRecordVersionRef[]; readonly inputDigest: `sha256:${string}`; readonly selectionSequence: bigint; readonly facts: Readonly<Record<string, unknown>> }
  | { readonly status: 'blocked' | 'stale' | 'unverifiable'; readonly reasonCode: string; readonly inputRefs: readonly QualifiedRecordVersionRef[] };

export interface AgentWorkTargetDiscoveryRequest {
  readonly definition: AgentWorkDefinitionDescriptor;
  readonly change: import('../journal/GraphChangeJournal.js').GraphChange;
  readonly records: import('../workflow/contracts.js').WorkflowTargetRecordReader;
}
export type AgentWorkTargetDiscoveryHandler = (request: AgentWorkTargetDiscoveryRequest) => Promise<readonly QualifiedRecordVersionRef[]> | readonly QualifiedRecordVersionRef[];
export type AgentWorkContextHandler = (request: AgentWorkContextComponentRequest) => Promise<AgentWorkSemanticContextResult> | AgentWorkSemanticContextResult;
export type AgentWorkSystemPromptFactory = (context: Readonly<AgentWorkPromptContext>) => Promise<string>;
export type AgentWorkPromptFactory = (context: Readonly<AgentWorkPromptContext>) => Promise<string>;
export type AgentWorkOutputValidator = (...args: readonly unknown[]) => unknown;
export type AgentWorkMaterializer = (...args: readonly unknown[]) => unknown;
export type AgentQuestionRouteHandler = (...args: readonly unknown[]) => unknown;

export type AgentWorkLocalComponent<T> = Readonly<{ componentId: string; implementation: T }>;
export type AgentWorkProviderBinding<T> =
  | Readonly<{ kind: 'existing-provider' }>
  | Readonly<{ kind: 'definition-local'; component: AgentWorkLocalComponent<T> }>;

export interface AgentWorkDefinitionContribution {
  readonly definition: AgentWorkDefinitionConfig;
  readonly workflow: {
    readonly providerId: string;
    readonly providerVersion: string;
    readonly targetProvider: AgentWorkProviderBinding<AgentWorkTargetProviderBody>;
    readonly readinessProvider: AgentWorkProviderBinding<AgentWorkReadinessProviderBody>;
  };
  readonly targetDiscovery?: AgentWorkLocalComponent<AgentWorkTargetDiscoveryHandler>;
  readonly context: AgentWorkLocalComponent<AgentWorkContextHandler>;
  readonly systemPrompt: AgentWorkLocalComponent<AgentWorkSystemPromptFactory>;
  readonly prompt: AgentWorkLocalComponent<AgentWorkPromptFactory>;
  readonly validate?: AgentWorkLocalComponent<AgentWorkOutputValidator>;
  readonly materialize?: AgentWorkLocalComponent<AgentWorkMaterializer>;
  readonly questionRoute?: AgentWorkLocalComponent<AgentQuestionRouteHandler>;
}

export interface AgentWorkDefinitionDescriptor {
  readonly definitionApiVersion: 7;
  readonly definitionId: string;
  readonly definitionVersion: string;
  readonly moduleRelease: AgentWorkModuleReleaseBinding;
  readonly descriptorDigest: `sha256:${string}`;
  readonly workflow: {
    readonly providerId: string;
    readonly providerVersion: string;
    readonly targetProvider: { readonly kind: 'existing-provider' } | { readonly kind: 'definition-local'; readonly componentId: string };
    readonly readinessProvider: { readonly kind: 'existing-provider' } | { readonly kind: 'definition-local'; readonly componentId: string };
  };
  readonly profile: AgentWorkDefinitionConfig['profile'];
  readonly modelSelection: AgentWorkDefinitionConfig['modelSelection'];
  readonly triggers: AgentWorkTriggerPolicy;
  readonly targets: AgentWorkTargetPolicy;
  readonly graphAccess: AgentWorkGraphAccessPolicy;
  readonly bounds: AgentWorkBounds;
  readonly targetDiscovery?: { readonly componentId: string };
  readonly context: { readonly componentId: string };
  readonly prompts: { readonly systemPromptComponentId: string; readonly promptComponentId: string };
  readonly toolOperationIds: readonly string[];
  readonly workspace: AgentWorkspaceRequirement;
  readonly freshness: AgentWorkFreshnessPolicy;
  readonly scheduling: AgentWorkDefinitionConfig['scheduling'];
  readonly output: AgentWorkOutputContract;
  readonly completion?: AgentWorkCompletionDeclaration;
  readonly validation?: { readonly componentId: string };
  readonly materialization?: { readonly componentId: string };
  readonly questionRoute?: AgentWorkQuestionRoute;
  readonly loopControl: { readonly requireMaterialDiscoveryChangeForSelfReevaluation: true };
}

export interface AdmittedAgentWorkDefinition {
  readonly descriptor: AgentWorkDefinitionDescriptor;
  readonly components: ReadonlyMap<string, unknown>;
}

export interface AgentWorkAdmissionGeneration {
  readonly generation: number;
  readonly definitions: readonly AdmittedAgentWorkDefinition[];
  readonly targetProviders: readonly WorkflowTargetProvider[];
  readonly readinessProviders: readonly WorkflowReadinessProvider[];
}

export interface AgentWorkAdmissionModule {
  readonly moduleId: string;
  readonly moduleVersion: string;
  readonly sourceIntegrity: `sha256:${string}`;
  readonly definitions: readonly AgentWorkDefinitionContribution[];
  readonly directTargetProviders: readonly WorkflowTargetProvider[];
  readonly directReadinessProviders: readonly WorkflowReadinessProvider[];
  readonly availableProfileKeys?: ReadonlySet<string>;
  readonly allowedToolOperationIds?: ReadonlySet<string>;
}

export interface AgentWorkAdmissionRegistry {
  readonly generation: AgentWorkAdmissionGeneration;
  admit(module: AgentWorkAdmissionModule): AgentWorkAdmissionGeneration;
  resolve(definitionId: string, definitionVersion: string): AdmittedAgentWorkDefinition;
}

export interface AgentWorkAdmissionErrorDetails { readonly reason: string; readonly definitionId?: string; readonly providerId?: string; }