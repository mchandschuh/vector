import type { VdbCommandModule } from '../contracts/VdbCommandModule.js';
import type { RelationshipTypeDefinition } from '../relationships/relationshipDefinition.js';
import type { DomainValidator } from '../relationships/validators.js';
import type { ModuleSourceKind } from './moduleIdentity.js';
import type { AuditFinding, AuditProviderInput } from '../audits/AuditService.js';
import type { EvidenceApplicabilityProvider } from '../applicability/contracts.js';
import type { VdbResolvedConfig } from '../config/configTypes.js';
import type { WorkflowContextProvider, WorkflowProfileAgentSettings, WorkflowReadinessProvider, WorkflowTargetProvider } from '../workflow/contracts.js';
import type { AgentWorkDefinitionContribution } from '../agentWork/contracts.js';

export interface AgentToolDefinition {
  readonly operationId: string;
  readonly descriptorApiVersion: 1;
  readonly moduleId: string;
  readonly moduleVersion: string;
  /** Optional declaration echo; trusted loading binds the verified source integrity. */
  readonly sourceIntegrity?: `sha256:${string}`;
  readonly profileId: string;
  readonly profileDeclarationVersion: number;
  readonly requiredCapabilityIds: readonly string[];
  readonly requestSchema: Readonly<Record<string, unknown>>;
  readonly resultSchema: Readonly<Record<string, unknown>>;
  readonly mutability: 'read-only' | 'mutating';
  readonly redactionPolicy: { readonly maxInputBytes: number; readonly maxOutputBytes: number; readonly redactKeys: readonly string[] };
  readonly executorFactoryId: string;
  readonly description: string;
  /** Static, bounded, secret-free model-facing tool guidance. */
  readonly systemPromptFragment: string;
  /** Structured, bounded model-facing operation documentation. */
  readonly documentation: AgentToolDocumentation;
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

export interface AgentToolDocumentation {
  readonly apiVersion: 1;
  readonly summary: string;
  readonly usages: readonly string[];
  readonly whenToUse: string;
  readonly whenNotToUse?: string;
  readonly relatedOperationIds: readonly string[];
}

/** Immutable module policy metadata for a generic Workflow profile contribution. */
export interface WorkflowProfileDefinition {
  readonly profileId: string;
  readonly declarationVersion: number;
  readonly moduleId: string;
  readonly moduleVersion: string;
  readonly roleId: string;
  readonly capabilityIds: readonly string[];
  readonly allowedToolOperationIds: readonly string[];
  readonly agentSettings: WorkflowProfileAgentSettings;
  readonly runnerConstraints: Readonly<Record<string, unknown>>;
  readonly filesystemPosture: string;
  readonly networkPosture: string;
  readonly outputContractId: string;
  readonly deniedAuthority: Readonly<Record<string, boolean>>;
  readonly successorPackagePolicy: {
    readonly predecessorLogicalTypes: readonly string[];
    readonly successorLogicalTypes: readonly string[];
    readonly requiredExactReferences: readonly string[];
    readonly dispositions: readonly string[];
    readonly humanAnswerRequired: boolean;
    readonly silentRetargetAllowed: boolean;
  };
  readonly descriptorDigest: `sha256:${string}`;
}

/** A module-owned, installable record-schema contribution. */
export interface ModuleSchemaDefinition {
  readonly logicalId: string;
  readonly targetLogicalType: string;
  readonly title: string;
  readonly summary: string;
  readonly content: string;
  readonly jsonSchema: Readonly<Record<string, unknown>>;
  readonly artifactPath: string;
  readonly moduleId: string;
  readonly moduleVersion: string;
  readonly sourceKind?: ModuleSourceKind;
  readonly metadata: Readonly<Record<string, unknown>>;
}

/** Typed policy contribution; relationship identity lives only in its definition. */
export interface ModuleRelationshipDefinition {
  readonly definition: RelationshipTypeDefinition;
  readonly artifactPath: string;
}

/** Alias preserves the module contribution vocabulary while sharing the sole validation API. */
export type ModuleValidator = DomainValidator;

export interface ModuleAuditProvider {
  readonly id: string;
  audit(input: AuditProviderInput): Promise<readonly AuditFinding[]>;
}

/** Startup facts supplied to a verified module while it constructs private command dependencies. */
export interface ModuleCommandRuntime {
  readonly moduleId: string;
  readonly moduleVersion: string;
  /** Verified canonical module source location; module-local services derive paths from it. */
  readonly moduleRoot: string;
  readonly config: VdbResolvedConfig;
}

/** Executable and declarative contributions from one trusted domain module release. */
export interface VdbDomainModule {
  readonly apiVersion: 1;
  readonly id: string;
  readonly version: string;
  readonly describe: string;
  readonly commands: readonly VdbCommandModule[];
  /**
   * Optional one-time command factory. It may construct module-private dependencies
   * and return normal command modules; invocation still receives only generic context.
   */
  createCommands?(runtime: ModuleCommandRuntime): Promise<readonly VdbCommandModule[]> | readonly VdbCommandModule[];
  readonly schemas: readonly ModuleSchemaDefinition[];
  readonly relationshipDefinitions: readonly ModuleRelationshipDefinition[];
  readonly validators?: readonly ModuleValidator[];
  readonly auditProviders?: readonly ModuleAuditProvider[];
  readonly applicabilityProviders?: readonly EvidenceApplicabilityProvider[];
  /** Optional generic Workflow target semantics contributed by this trusted domain module. */
  readonly workflowTargetProviders?: readonly WorkflowTargetProvider[];
  /** Optional generic Workflow readiness and invalidation semantics contributed by this trusted domain module. */
  readonly workflowReadinessProviders?: readonly WorkflowReadinessProvider[];
  /** Optional generic Workflow finalized-context semantics contributed by this trusted domain module. */
  readonly workflowContextProviders?: readonly WorkflowContextProvider[];
  /** Trusted declarative DTO tool contracts; admission never invokes an executor. */
  readonly agentToolDefinitions?: readonly AgentToolDefinition[];
  /** Trusted generic Workflow profile policy; admission never persists or activates it. */
  readonly workflowProfileDefinitions?: readonly WorkflowProfileDefinition[];
  /** Bundled descriptor plus trusted local AgentWork components. */
  readonly agentWorkDefinitions?: readonly AgentWorkDefinitionContribution[];
}
