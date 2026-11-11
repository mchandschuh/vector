// Core contracts and interfaces for vdb

// Command module
export type { VdbCommandModule } from './VdbCommandModule.js';
export { BaseCommandModule } from './VdbCommandModule.js';

// Command context
export type { VdbCommandContext } from './VdbCommandContext.js';

// Storage provider
export type { StorageProvider, StorageProviderTx, HealthReport } from './StorageProvider.js';

// Generic assertion contracts
export type { AssertionState, AssertionActorKind, AssertionActor, AssertionInput, RelationshipAssertion, AssertionMutationReceipt, AssertionMutationResult, RelationshipAssertionQuery, AssertionRepository, RelationshipAssertionFacade, AssertionValidationContext } from '../assertions/index.js';
export { ASSERTION_STATES, ASSERTION_ACTOR_KINDS, AssertionContractError, AssertionNotFoundError, RelationshipAssertionService } from '../assertions/index.js';
export type { CrossNamespaceAssertionCreateInput, CrossNamespaceAssertionRejectedDetails } from '../assertions/index.js';
export { CrossNamespaceAssertionCoordinator, CrossNamespaceAssertionRejectedError } from '../assertions/index.js';

// Generic declarative compound mutation plans
export type { MutationPlanRecordAlias, MutationPlanRecordReference, CreateDirectRelationshipPlanInput, CreateAssertionPlanInput, MutationPlanOperation, MutationPlan, MutationPlanPreview, MutationPlanOperationReceipt, MutationPlanReceipt, MutationPlanIdempotency } from '../mutations/index.js';
export { MutationPlanConflictError, MutationPlanValidationError, MutationPlanService } from '../mutations/index.js';

// Generic module-owned evidence applicability protocol
export type { EvidenceApplicabilityState, EvidenceApplicabilityReason, EvidenceApplicabilityRequest, EvidenceApplicabilityDecision, EvidenceApplicabilityProvider } from '../applicability/index.js';
export { EVIDENCE_APPLICABILITY_STATES, EvidenceApplicabilityService } from '../applicability/index.js';

// Generic Workflow profile, target registration, readiness, and invalidation protocols
export type { WorkflowProfileLifecycle, WorkflowProfileInstructionArtifact, WorkflowProfileDeclaration, DeclareWorkflowProfileRequest, WorkflowProfileReceipt, WorkflowProfileLifecycleRequest, WorkflowProfileFacade } from '../workflow/index.js';
export { WorkflowProfileService, WorkflowProfileContractError, WorkflowProfileSourceConflictError, WorkflowProfileActiveConflictError, WorkflowProfileUnavailableError } from '../workflow/index.js';
export type { WorkflowExecutionRequirement, WorkflowWorkerRegistrationLifecycle, WorkflowWorkerProfileReference, WorkflowWorkerRegistration, RegisterWorkflowWorkerRequest, RenewWorkflowWorkerRequest, RevokeWorkflowWorkerRequest, WorkflowWorkerRegistrationFacade } from '../workflow/index.js';
export { WorkflowWorkerService, WorkflowWorkerContractError, WorkflowWorkerConflictError, WorkflowWorkerUnavailableError } from '../workflow/index.js';
export type { WorkflowWaitState, WorkflowConditionReference, WorkflowWait, EnterWorkflowWaitRequest, SatisfyWorkflowWaitRequest, CancelWorkflowWaitRequest, WorkflowWaitFacade } from '../workflow/index.js';
export { WorkflowWaitService, WorkflowWaitContractError, WorkflowWaitConflictError, WorkflowWaitUnavailableError } from '../workflow/index.js';
export type { ReconcileWorkflowBatchRequest, WorkflowReconcileItem, WorkflowReconcileBatchReceipt, WorkflowReconciliationFacade, WorkflowConditionSatisfiedRequest, WorkflowConditionNotificationReceipt, WorkflowConditionNotificationRepository } from '../workflow/index.js';
export type { WorkflowRunnerControlFacade, WorkflowRunnerClaimReceipt, WorkflowRunnerAttemptReceipt, WorkflowRunnerTargetReceipt } from '../workflow/WorkflowRunnerControlService.js';
export { WorkflowRunnerControlService } from '../workflow/index.js';
export type { WorkflowAttemptManifest, WorkflowToolManifestEntry, AssembleWorkflowAttemptManifestRequest } from '../workflow/WorkflowAttemptManifestService.js';
export { WorkflowAttemptManifestService } from '../workflow/WorkflowAttemptManifestService.js';
export type { GraphChangeKind, GraphChangeCausation, GraphChangeInput, GraphChange, ReadContiguousRequest, ReadContiguousResult, GraphChangeJournalEmitter, GraphChangeJournalReader } from '../journal/index.js';
export { PostgresGraphChangeJournal } from '../journal/index.js';
export type { WorkflowTarget, WorkflowTargetRecord, WorkflowIncomingRelationship, WorkflowTargetRecordReader, WorkflowTargetProvider, RegisterWorkflowTargetRequest, WorkflowTargetRegistration, WorkflowTargetRegistrationReceipt, WorkflowTargetFacade, WorkflowReadinessReason, WorkflowReadinessInference, WorkflowReadinessOutcome, WorkflowReadinessDecision, WorkflowDirtyTargetNotification, WorkflowReadinessProvider, WorkflowReadinessFacade, WorkflowCandidateFacade } from '../workflow/index.js';
export { WorkflowTargetService, WorkflowTargetProviderRegistry, WorkflowReadinessService, WorkflowReadinessProviderRegistry, WorkflowTargetContractError, WorkflowTargetRegistrationConflictError, WorkflowCapabilityUnavailableError } from '../workflow/index.js';

// Search provider
export type {
  SearchProvider,
  VectorSearchInput,
  VectorSearchHit,
  KeywordSearchInput,
  KeywordSearchHit,
  HybridSearchInput,
  HybridSearchHit,
} from './SearchProvider.js';

// Embedding provider
export type {
  EmbeddingProvider,
  EmbeddingModelInfo,
  EmbeddingRequest,
  EmbeddingResult,
  EmbeddingBatchRequest,
  EmbeddingBatchResult,
} from './EmbeddingProvider.js';

// Output formatter
export type { OutputFormatter } from './OutputFormatter.js';
export { JsonOutputFormatter, HumanOutputFormatter } from './OutputFormatter.js';

// Error mapper
export type { ErrorMapper, MappedError, VdbErrorCode, PostgresErrorClassification } from './ErrorMapper.js';
export { DefaultErrorMapper, classifyPostgresError, isRetryablePostgresError } from './ErrorMapper.js';
export { VdbErrorCode as ErrorCodes } from './ErrorMapper.js';

// Clock
export type { Clock } from './Clock.js';
export { SystemClock } from './Clock.js';

// ID Generator
export type { IdGenerator } from './IdGenerator.js';
export { DomainError } from './DomainError.js';
export type { RegistryCollisionKind, RegistryCollisionParticipant, RegistryCollisionDetails } from './RegistryCollisionError.js';
export { REGISTRY_COLLISION_KINDS, RegistryCollisionError } from './RegistryCollisionError.js';
// Stable protocol IDs and projection identities
export type { StableIdentifier, ModuleId, DefinitionLogicalId, SchemaLogicalId, PredicateKey, AuditRuleId, InstalledModuleProjectionId, ActiveDefinitionProjectionId } from './stableIds.js';
export { isStableIdentifier, isModuleId, isPredicateKey, isAuditRuleId, installedModuleProjectionKey, activeDefinitionProjectionKey } from './stableIds.js';
// Domain module platform contracts
export type {
  ModuleSchemaDefinition,
  WorkflowProfileDefinition,
  ModuleRelationshipDefinition,
  ModuleValidator,
  ModuleAuditProvider,
  VdbDomainModule,
  ModuleCommandRuntime,
  ModuleSourceKind,
  ModuleInstallationStatus,
  RuntimeModuleIdentity,
  LoadedModuleSource,
  InstalledModule,
  DeclaredModuleSource,
  ModuleSourceTrustPolicy,
  ModuleSourceVerifier,
  NodeModuleSourceVerifierOptions,
  LoadedModule,
  ModuleLoadDiagnostic,
  ModuleLoader,
  ModuleRegistry,
  InstallModuleInput,
  InstallModuleResult,
  ModuleUpgradeCompatibilityPlan,
  ValidateModuleInput,
  ModuleValidationReport,
  ModuleDiagnostic,
  ModuleInstallationService,
  ModuleUnavailableDetails,
  ModuleSourceRejectedDetails,
  ModuleIntegrityDetails,
  ModuleConflictDetails,
  ModuleInstallationInUseDetails,
  ModuleUpgradeCompatibilityDetails,
} from '../modules/index.js';
export {
  MODULE_SOURCE_KINDS,
  MODULE_INSTALLATION_STATUSES,
  isModuleSourceKind,
  isModuleInstallationStatus,
  hasValidModuleIdentity,
  runtimeModuleIdentityFingerprint,
  sameRuntimeModuleIdentity,
  activeRuntimeModuleIdentity,
  InMemoryModuleRegistry,
  ModuleRegistryConflictError,
  ModuleUnavailableError,
  ModuleSourceRejectedError,
  ModuleIntegrityError,
  ModuleConflictError,
  ModuleInstallationInUseError,
  ModuleUpgradeCompatibilityError,
  NodeModuleSourceVerifier,
  NodeModuleLoader,
} from '../modules/index.js';

// Relationship policy and resolution contracts
export type {
  QualifiedLogicalRecordRef,
  QualifiedRecordVersionRef,
  QualifiedLogicalRef,
  CrossNamespaceEndpointDetails,
  PolicyDecision,
  CrossNamespaceRelationshipInput,
  TraversalAuthorizationInput,
  CrossNamespaceAuthorizationPolicy,
  RelationshipCategory,
  RelationshipDefinitionSourceKind,
  RelationshipCardinality,
  CardinalityRule,
  RequiredRelationshipEnforcement,
  RequiredRelationshipRule,
  RelationshipStorageMode,
  CrossNamespacePolicy,
  CarryPolicy,
  EndpointTypeRule,
  RelationshipDefinitionSource,
  RelationshipTypeDefinition,
  RelationshipDefinitionValidationIssue,
  ActiveDefinitionOwner,
  DefinitionOwnershipPolicy,
  RelationshipDefinitionResolutionOperation,
  ResolveRelationshipDefinitionInput,
  ResolvedRelationshipDefinition,
  RelationshipDefinitionResolver,
  RelationshipDefinitionResolutionOutcome,
  RelationshipDefinitionResolutionTraceEntry,
} from '../relationships/index.js';
export { InvalidActiveRelationshipDefinitionError } from '../relationships/index.js';
export {
  RELATIONSHIP_CATEGORIES,
  RELATIONSHIP_DEFINITION_SOURCE_KINDS,
  RELATIONSHIP_CARDINALITIES,
  REQUIRED_RELATIONSHIP_ENFORCEMENTS,
  RELATIONSHIP_STORAGE_MODES,
  CROSS_NAMESPACE_POLICIES,
  CARRY_POLICIES,
  isRelationshipCategory,
  isRelationshipDefinitionSourceKind,
  isRelationshipCardinality,
  isRequiredRelationshipEnforcement,
  isRelationshipStorageMode,
  isCrossNamespacePolicy,
  isCarryPolicy,
  isLogicalTypeAllowed,
  isModuleRelationshipDefinition,
  isPermittedRelationshipDefinitionOwnership,
  validateRelationshipTypeDefinition,
  rejectDefinitionOwnershipTransfer,
  sameQualifiedLogicalRecordRef,
  sameQualifiedRecordVersionRef,
  isQualifiedLogicalRef,
  CrossNamespaceEndpointError,
  resolveCrossNamespaceEndpoint,
  DenyAllCrossNamespacePolicy,
} from '../relationships/index.js';

export type {
  RelationshipQueryScope,
  RelationshipEndpointMatch,
  RelationshipQuery,
  AssertionQuery,
  RelationshipAssertionSummary,
  ProposedRelationship,
  ProposedRecordChange,
  ProposedRecordCreateMutation,
  ProposedRecordUpdateMutation,
  ProposedRecordDeleteMutation,
  ProposedRelationshipCreateMutation,
  ProposedRelationshipDeleteMutation,
  ProposedMutation,
  DomainValidationTransaction,
  DomainValidationTransactionFactory,
  DomainViolationSeverity,
  DomainViolation,
} from '../relationships/index.js';
export { DOMAIN_VIOLATION_SEVERITIES, isDomainViolationSeverity } from '../relationships/index.js';
export type {
  ValidatedRelationshipInput,
  RelationshipContractValidator,
  DomainValidator,
  DomainValidationRunner,
  DomainValidationResult,
  RelationshipMutationActor,
  RelationshipMutationAuthorizationInput,
  RelationshipMutationAuthorizationDecision,
} from '../relationships/index.js';
export {
  sortDomainValidators,
  hasBlockingDomainViolations,
  PROTECTED_LINEAGE_PREDICATE,
  PROTECTED_LINEAGE_INVERSE_PREDICATE,
  PROTECTED_LINEAGE_OWNER_MODULE_ID,
  RELATIONSHIP_MUTATION_ACTORS,
  PROTECTED_REVISION_OF_DEFINITION,
  authorizeRelationshipMutation,
  isRelationshipMutationActor,
} from '../relationships/index.js';

export type { ActiveRelationshipDefinition } from '../relationships/index.js';
export { PostgresActiveRelationshipDefinitionRepository, PostgresValidationRecordRepository, PostgresValidationRelationshipRepository, PostgresDomainValidationTransactionFactory } from '../relationships/index.js';

export type { InstallRelationshipDefinitionInput, InstalledRelationshipDefinition } from '../relationships/index.js';
export { RelationshipDefinitionService, RelationshipDefinitionValidationError, ProtectedRelationshipDefinitionError, PROTECTED_CORE_DEFAULT_RELATIONSHIP_DEFINITION, PostgresRelationshipDefinitionResolver } from '../relationships/index.js';

export { PostgresModuleInstallationService } from '../modules/index.js';

export type { AgentWorkDefinitionActivation, AgentWorkCursor, AgentWorkBootstrapPolicy, AgentWorkDisableMode, ActivateAgentWorkDefinitionRequest } from '../agentWork/index.js';
export { AgentWorkActivationService, AgentWorkActivationError, AgentWorkActivationConflictError, AgentWorkActivationUnavailableError, PostgresAgentWorkActivationRepository, PostgresAgentWorkReleaseResolver } from '../agentWork/index.js';
export type { AgentWorkDiscoveryBatchPlan, AgentWorkDiscoveryBatchReceipt, AgentWorkDiscoveryTargetIntent } from '../agentWork/index.js';
export { AgentWorkBatchContractError, AgentWorkDiscoveryPlanner, AgentWorkBatchCoordinator, PostgresAgentWorkTransactionRecordReader } from '../agentWork/index.js';
export type { AgentWorkPreparedContext, AgentWorkContextAdapterRequest, AgentWorkPromptPlan } from '../agentWork/index.js';
export { AgentWorkContextError, AgentWorkContextAdapter, AgentWorkPromptPlanner } from '../agentWork/index.js';
export type { AgentSessionRawFinalContent, AgentSessionRawCompletion, AgentSessionTransportStatus, AgentSessionFinalOutput, NormalizeAgentSessionOutputRequest, AgentWorkFinalOutputReceipt, AgentWorkFinalOutputReceiptRepository } from '../agentWork/index.js';
export { AgentWorkFinalOutputError, AgentWorkFinalOutputNormalizer, PostgresAgentWorkFinalOutputReceiptRepository } from '../agentWork/index.js';
export type { AgentWorkValidatedOutput, AgentWorkMaterializationFacade, AgentWorkQuestionRouter, AgentWorkMaterializationReceipt, AgentWorkReceiptStore, AgentWorkMaterializationRequest } from '../agentWork/index.js';
export { AgentWorkMaterializationError, AgentWorkFinalOutputService, PostgresAgentWorkMaterializationReceiptStore } from '../agentWork/index.js';

export { DefaultRelationshipContractValidator, RelationshipContractValidationError, RegistryDomainValidationRunner } from '../relationships/index.js';
export type { RelationshipContractDetails, DomainValidationDetails } from '../relationships/index.js';
export { RelationshipContractError, DomainValidationError } from '../relationships/index.js';

export { RelationshipMutationCoordinator } from '../relationships/index.js';
