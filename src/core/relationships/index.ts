export type { QualifiedLogicalRecordRef, QualifiedRecordVersionRef } from './references.js';
export { sameQualifiedLogicalRecordRef, sameQualifiedRecordVersionRef } from './references.js';
export type {
  QualifiedLogicalRef,
  CrossNamespaceEndpointDetails,
  PolicyDecision,
  CrossNamespaceRelationshipInput,
  TraversalAuthorizationInput,
  CrossNamespaceAuthorizationPolicy,
} from './crossNamespacePolicy.js';
export {
  isQualifiedLogicalRef,
  CrossNamespaceEndpointError,
  resolveCrossNamespaceEndpoint,
  DenyAllCrossNamespacePolicy,
} from './crossNamespacePolicy.js';
export type {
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
  EndpointTypePair,
  RelationshipDefinitionSource,
  RelationshipTypeDefinition,
  RelationshipDefinitionValidationIssue,
} from './relationshipDefinition.js';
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
  isEndpointTypePairAllowed,
  isModuleRelationshipDefinition,
  isPermittedRelationshipDefinitionOwnership,
  validateRelationshipTypeDefinition,
} from './relationshipDefinition.js';
export type {
  RelationshipDefinitionResolutionOperation,
  ResolveRelationshipDefinitionInput,
  ResolvedRelationshipDefinition,
  RelationshipDefinitionResolver,
  RelationshipDefinitionResolutionOutcome,
  RelationshipDefinitionResolutionTraceEntry,
} from './relationshipDefinitionResolver.js';
export { InvalidActiveRelationshipDefinitionError } from './relationshipDefinitionResolver.js';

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
  ProposedRecordUpdateTransitionMutation,
  ProposedRecordDeleteMutation,
  ProposedRecordRestoreMutation,
  ProposedRelationshipCreateMutation,
  ProposedRelationshipDeleteMutation,
  ProposedMutation,
  DomainValidationTransaction,
  DomainValidationTransactionFactory,
  DomainViolationSeverity,
  DomainViolation,
} from './validation.js';
export { DOMAIN_VIOLATION_SEVERITIES, isDomainViolationSeverity, createProposedRecordUpdateTransitionMutation } from './validation.js';
export type {
  ValidatedRelationshipInput,
  RelationshipContractValidator,
  DomainValidator,
  DomainValidationRunner,
  DomainValidationResult,
} from './validators.js';
export { sortDomainValidators, hasBlockingDomainViolations } from './validators.js';
export type {
  RelationshipMutationActor,
  RelationshipMutationAuthorizationInput,
  RelationshipMutationAuthorizationDecision,
} from './lineagePolicy.js';
export {
  PROTECTED_LINEAGE_PREDICATE,
  PROTECTED_LINEAGE_INVERSE_PREDICATE,
  PROTECTED_LINEAGE_OWNER_MODULE_ID,
  RELATIONSHIP_MUTATION_ACTORS,
  PROTECTED_REVISION_OF_DEFINITION,
  authorizeRelationshipMutation,
  isRelationshipMutationActor,
} from './lineagePolicy.js';

export type { ActiveRelationshipDefinition, ActiveDefinitionOwner, ActiveDefinitionProjectionWrite } from './postgresRepositories.js';
export { PostgresActiveRelationshipDefinitionRepository, PostgresValidationRecordRepository, PostgresValidationRelationshipRepository, PostgresDomainValidationTransactionFactory } from './postgresRepositories.js';

export type { InstallRelationshipDefinitionInput, InstalledRelationshipDefinition, RestoreRelationshipDefinitionInput, RestoredRelationshipDefinition } from './relationshipDefinitionService.js';
export { RelationshipDefinitionService, RelationshipDefinitionValidationError, ProtectedRelationshipDefinitionError, PROTECTED_CORE_DEFAULT_RELATIONSHIP_DEFINITION, PROTECTED_CORE_EVIDENTIARY_DEFAULT_RELATIONSHIP_DEFINITION } from './relationshipDefinitionService.js';
export type { DefinitionOwnershipPolicy } from './DefinitionOwnershipPolicy.js';
export { rejectDefinitionOwnershipTransfer } from './DefinitionOwnershipPolicy.js';
export { PostgresRelationshipDefinitionResolver } from './PostgresRelationshipDefinitionResolver.js';

export { DefaultRelationshipContractValidator, RelationshipContractValidationError } from './RelationshipContractValidator.js';
export type { RelationshipContractDetails, DomainValidationDetails } from './domainErrors.js';
export { RelationshipContractError, DomainValidationError } from './domainErrors.js';

export { RegistryDomainValidationRunner } from './DomainValidationRunner.js';

export type { GovernedRelationshipCreateInput, GovernedRelationshipCreateResult } from './RelationshipMutationCoordinator.js';
export { RelationshipMutationCoordinator } from './RelationshipMutationCoordinator.js';

export type { RelationshipLintCode, RelationshipLintFinding, RelationshipLintReport, RelationshipLintEdge, RelationshipLintRecord, RelationshipLintRepository } from './RelationshipLintService.js';
export { RELATIONSHIP_LINT_CODES, RelationshipLintService, PostgresRelationshipLintRepository } from './RelationshipLintService.js';
