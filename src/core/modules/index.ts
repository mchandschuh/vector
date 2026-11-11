export type { AgentToolDefinition, WorkflowProfileDefinition, ModuleSchemaDefinition, ModuleRelationshipDefinition, ModuleValidator, ModuleAuditProvider, ModuleCommandRuntime, VdbDomainModule } from './domainModule.js';
export { validateAgentToolDefinitions } from './agentToolDefinitions.js';
export { validateWorkflowProfileDefinitions } from './workflowProfileDefinitions.js';
export type { ModuleSourceKind, ModuleInstallationStatus, RuntimeModuleIdentity, LoadedModuleSource, InstalledModule } from './moduleIdentity.js';
export { MODULE_SOURCE_KINDS, MODULE_INSTALLATION_STATUSES, isModuleSourceKind, isModuleInstallationStatus, hasValidModuleIdentity, runtimeModuleIdentityFingerprint, sameRuntimeModuleIdentity, activeRuntimeModuleIdentity } from './moduleIdentity.js';
export type { DeclaredModuleSource, ModuleSourceTrustPolicy, ModuleSourceVerifier } from './moduleSourceVerifier.js';
export type { NodeModuleSourceVerifierOptions } from './moduleSourceVerifier.js';
export { NodeModuleSourceVerifier } from './NodeModuleSourceVerifier.js';
export type { LoadedModule, ModuleLoadDiagnostic, ModuleLoader } from './moduleLoader.js';
export { NodeModuleLoader } from './NodeModuleLoader.js';
export { ModuleDefinitionPreflight } from './ModuleDefinitionPreflight.js';
export { TrustedModuleRuntimeLoader, distinctActiveRuntimeIdentities } from './TrustedModuleRuntimeLoader.js';
export type { ModuleRegistry } from './moduleRegistry.js';
export { InMemoryModuleRegistry, ModuleRegistryConflictError } from './moduleRegistry.js';
export type { ModuleUnavailableDetails, ModuleSourceRejectedDetails, ModuleIntegrityDetails, ModuleConflictDetails, ModuleInstallationInUseDetails, ModuleUpgradeCompatibilityDetails } from './moduleErrors.js';
export { ModuleUnavailableError, ModuleSourceRejectedError, ModuleIntegrityError, ModuleConflictError, ModuleInstallationInUseError, ModuleUpgradeCompatibilityError } from './moduleErrors.js';
export type { InstallModuleInput, InstallModuleResult, ModuleUpgradeCompatibilityPlan, ValidateModuleInput, ModuleValidationReport, ModuleDiagnostic, ModuleInstallationService, ModuleInstallationCandidateResolver, TransitionModuleInstallationInput, ModuleInstallationTransitionResult, PurgeModuleInstallationInput } from './moduleInstallation.js';

export { PostgresModuleInstallationService } from './PostgresModuleInstallationService.js';
export { PostgresModuleInstallationRepository } from './PostgresModuleInstallationRepository.js';
export type { ExistingModuleInstallation, ActiveModuleInstallationWrite, ModuleInstallationDependencies, ModuleInstallationStatusTransition } from './PostgresModuleInstallationRepository.js';

export type { AgentWorkDefinitionContribution } from '../agentWork/contracts.js';
export { AgentWorkDefinitionAdmission, normalizeAgentWorkDefinition, admissionModuleFromLoadedModule, adaptLocalTargetProvider, adaptLocalReadinessProvider } from '../agentWork/index.js';
