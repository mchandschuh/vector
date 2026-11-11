/**
 * Context factory.
 *
 * Constructs a VdbCommandContext from resolved configuration by wiring up the
 * storage provider, embedding provider, search provider, formatter, error
 * mapper, clock, id generator, and command registry.
 */

import type { VdbResolvedConfig } from '../config/configTypes.js';
import type { VdbCommandContext } from '../contracts/VdbCommandContext.js';
import type { StorageProvider } from '../contracts/StorageProvider.js';
import type { EmbeddingProvider } from '../contracts/EmbeddingProvider.js';
import type { SearchProvider } from '../contracts/SearchProvider.js';
import type { CommandRegistry } from './commandRegistry.js';
import type { ModuleInstallationCandidateResolver, ModuleRegistry, ModuleInstallationService } from '../modules/index.js';
import type { RelationshipDefinitionResolver } from '../relationships/relationshipDefinitionResolver.js';
import type { DomainValidationRunner, RelationshipContractValidator } from '../relationships/validators.js';

import { PostgresStorageProvider } from '../storage/postgres/PostgresStorageProvider.js';
import { createOpenRouterEmbeddingProvider } from '../embeddings/OpenRouterEmbeddingProvider.js';
import { PostgresSearchProvider } from '../search/PostgresSearchProvider.js';
import { RecordService } from '../storage/RecordService.js';
import { RelationshipService } from '../storage/RelationshipService.js';
import { PostgresGraphChangeJournal } from '../journal/GraphChangeJournal.js';
import { SchemaResolver } from '../schemas/SchemaResolver.js';
import { SchemaService } from '../schemas/SchemaService.js';
import { loadTrustedCoreCommonTypes, SchemaValidator } from '../schemas/SchemaValidator.js';
import { NamespaceService } from '../namespaces/NamespaceService.js';
import {
  JsonOutputFormatter,
  HumanOutputFormatter,
  type OutputFormatter,
} from '../contracts/OutputFormatter.js';
import { DefaultErrorMapper } from '../contracts/ErrorMapper.js';
import { SystemClock } from '../contracts/Clock.js';
import { DefaultIdGenerator } from '../ids/DefaultIdGenerator.js';
import { InMemoryCommandRegistry } from './commandRegistry.js';
import { InMemoryModuleRegistry, PostgresModuleInstallationService } from '../modules/index.js';
import { DefaultRelationshipContractValidator, PostgresRelationshipDefinitionResolver, RegistryDomainValidationRunner, RelationshipMutationCoordinator } from '../relationships/index.js';
import { RelationshipDefinitionService } from '../relationships/relationshipDefinitionService.js';
import { PostgresRelationshipLintRepository, RelationshipLintService } from '../relationships/RelationshipLintService.js';
import { AuditService, PostgresAuditRecordTypeRepository } from '../audits/AuditService.js';
import { CurrentContextService, PostgresCurrentContextRepository } from '../context/CurrentContextService.js';
import { JsonlTransferService } from '../storage/JsonlTransferService.js';
import { PostgresAssertionValidationContext, PostgresRelationshipAssertionRepository, RelationshipAssertionService, CrossNamespaceAssertionCoordinator } from '../assertions/index.js';
import { DenyAllCrossNamespacePolicy, type CrossNamespaceAuthorizationPolicy } from '../relationships/crossNamespacePolicy.js';
import { FederatedTraversalService } from '../traversal/FederatedTraversalService.js';
import { PostgresFederatedTraversalRepository } from '../traversal/PostgresFederatedTraversalRepository.js';
import { MutationPlanService, PostgresMutationPlanIdempotencyRepository, PostgresMutationPlanOperationExecutor } from '../mutations/index.js';
import { DerivedRetrievalDocumentService, DerivedStructureService, PostgresDerivedRetrievalDocumentRepository, SemanticLinkProposalService, RetrievalEvaluationService } from '../retrieval/index.js';
import { TemporalQueryService } from '../temporal/TemporalQueryService.js';
import { TemporalProjectionService } from '../temporal/TemporalProjectionService.js';
import { TemporalDiffService } from '../temporal/TemporalDiffService.js';
import { TemporalCorrectionService } from '../temporal/TemporalCorrectionService.js';
import { PostgresWorkflowCandidateRepository, PostgresWorkflowProjectionRepository, PostgresWorkflowTargetRegistrationRepository, PostgresWorkflowWaitRepository, RecordServiceWorkflowTargetRecordReader, WorkflowCandidateService, WorkflowReadinessProviderRegistry, WorkflowReadinessService, WorkflowReconciliationService, WorkflowTargetProviderRegistry, WorkflowTargetService, WorkflowWaitService } from '../workflow/index.js';

/**
 * Runtime options that influence context construction.
 */
export interface ContextFactoryOptions {
  /** Resolved vdb configuration. */
  config: VdbResolvedConfig;
  /** Emit machine-readable JSON output. */
  jsonMode?: boolean;
  /** Perform a dry run (no mutations). */
  dryRun?: boolean;
  /** Namespace selected for the command invocation. */
  namespace?: string;
  /** Command registry to expose on the context. */
  registry?: CommandRegistry;
  /** Override the storage provider (useful for testing). */
  storage?: StorageProvider;
  /** Override the embedding provider (useful for testing). */
  embeddings?: EmbeddingProvider;
  /** Override the search provider (useful for testing). */
  search?: SearchProvider;
  /** Verified runtime module registry. A supplied registry is shared by default module services. */
  moduleRegistry?: ModuleRegistry;
  /** Override persisted module installation behavior. */
  moduleInstallations?: ModuleInstallationService;
  /** Resolves an explicitly configured module only when `module install` requests it. */
  moduleInstallationCandidates?: ModuleInstallationCandidateResolver;
  /** Override active relationship-policy resolution. */
  relationshipDefinitionResolver?: RelationshipDefinitionResolver;
  /** Override core relationship contract validation. */
  relationshipContractValidator?: RelationshipContractValidator;
  /** Override deterministic module-domain validation. */
  domainValidationRunner?: DomainValidationRunner;
  /** Override the governed relationship mutation facade. */
  relationshipMutations?: RelationshipMutationCoordinator;
  /** Override the generic cross-namespace authorization policy (defaults to fail-closed deny-all). */
  crossNamespacePolicy?: CrossNamespaceAuthorizationPolicy;
}

/**
 * Build a VdbCommandContext and the underlying providers it owns.
 *
 * The caller is responsible for closing the context (which closes storage)
 * once the command has finished executing.
 */
export interface BuiltContext {
  context: VdbCommandContext;
  /** Release all resources (closes the storage provider). */
  close(): Promise<void>;
}

/**
 * Create a fully-wired command context from resolved config.
 */
export function createContext(options: ContextFactoryOptions): BuiltContext {
  const { config } = options;
  const jsonMode = options.jsonMode ?? false;
  const dryRun = options.dryRun ?? false;

  const storage: StorageProvider = options.storage ?? new PostgresStorageProvider(config);
  const embeddings: EmbeddingProvider =
    options.embeddings ?? createOpenRouterEmbeddingProvider(config);
  const search: SearchProvider = options.search ?? new PostgresSearchProvider(storage, embeddings);

  // Create services that depend on core providers
  const ids = new DefaultIdGenerator();
  const clock = new SystemClock();
  const journal = new PostgresGraphChangeJournal(storage);
  const relationships = new RelationshipService(storage, ids, clock, journal);
  const moduleRegistry = options.moduleRegistry ?? new InMemoryModuleRegistry();
  const relationshipDefinitionResolver = options.relationshipDefinitionResolver ?? new PostgresRelationshipDefinitionResolver(storage);
  const moduleInstallations = options.moduleInstallations ?? new PostgresModuleInstallationService(storage, moduleRegistry, ids, clock, undefined, undefined, relationshipDefinitionResolver, options.moduleInstallationCandidates);
  const relationshipContractValidator = options.relationshipContractValidator ?? new DefaultRelationshipContractValidator();
  const domainValidationRunner = options.domainValidationRunner ?? new RegistryDomainValidationRunner(moduleRegistry);
  const relationshipMutations = options.relationshipMutations ?? new RelationshipMutationCoordinator(storage, ids, clock, relationshipContractValidator, domainValidationRunner, undefined, journal);
  const audits = new AuditService(moduleRegistry, new RelationshipLintService(new PostgresRelationshipLintRepository(storage)), new PostgresAuditRecordTypeRepository(storage));
  const schemas = new SchemaService(storage, ids, clock);
  const namespaces = new NamespaceService(storage);
  const schemaResolver = new SchemaResolver(schemas, new SchemaValidator({ trustedSchemas: [loadTrustedCoreCommonTypes(`${config.cwd}/modules`)] }));
  const records = new RecordService(storage, ids, clock, embeddings, relationships, schemaResolver, domainValidationRunner, undefined, journal);
  const transfers = new JsonlTransferService(storage, embeddings);
  const assertionRepository = new PostgresRelationshipAssertionRepository(storage);
  const assertions = new RelationshipAssertionService(assertionRepository, ids, clock, new PostgresAssertionValidationContext(storage, relationshipDefinitionResolver, assertionRepository));
  const derivedStructures = new DerivedStructureService();
  const semanticLinkProposals = new SemanticLinkProposalService(storage, records, assertions, assertionRepository, relationshipDefinitionResolver, ids, () => clock.now());
  const retrievalEvaluations = new RetrievalEvaluationService(records, ids, () => clock.now());
  const mutationPlans = new MutationPlanService(storage, new PostgresMutationPlanOperationExecutor(records, relationshipMutations, assertions, assertionRepository), new PostgresMutationPlanIdempotencyRepository());
  const temporalQueries = new TemporalQueryService(storage);
  const temporalProjections = new TemporalProjectionService(storage);
  const temporalDiffs = new TemporalDiffService(storage);
  const temporalCorrections = new TemporalCorrectionService(storage, ids, clock);
  const relationshipDefinitions = new RelationshipDefinitionService(storage, ids, clock, undefined, relationshipDefinitionResolver);
  const crossNamespacePolicy = options.crossNamespacePolicy ?? new DenyAllCrossNamespacePolicy(moduleRegistry);
  const currentContext = new CurrentContextService(new PostgresCurrentContextRepository(storage), crossNamespacePolicy);
  const derivedRetrievalDocuments = new DerivedRetrievalDocumentService(storage, assertions, new PostgresDerivedRetrievalDocumentRepository(storage), ids, clock, crossNamespacePolicy);
  const crossNamespaceAssertions = new CrossNamespaceAssertionCoordinator(storage, ids, clock, crossNamespacePolicy, relationshipDefinitionResolver, assertionRepository);
  const federatedTraversal = new FederatedTraversalService(new PostgresFederatedTraversalRepository(storage), crossNamespacePolicy);
  const workflowRecords = new RecordServiceWorkflowTargetRecordReader(records, relationships);
  const workflowTargets = new WorkflowTargetService(new WorkflowTargetProviderRegistry(moduleRegistry), new PostgresWorkflowTargetRegistrationRepository(storage), workflowRecords);
  const workflowReadiness = new WorkflowReadinessService(new WorkflowReadinessProviderRegistry(moduleRegistry), workflowRecords);
  const workflowWaits = new WorkflowWaitService(new PostgresWorkflowWaitRepository(storage));
  const workflowReconciliation = new WorkflowReconciliationService(new PostgresWorkflowTargetRegistrationRepository(storage), workflowReadiness, new PostgresWorkflowProjectionRepository(storage));
  const workflowCandidates = new WorkflowCandidateService(new PostgresWorkflowCandidateRepository(storage));

  const formatter: OutputFormatter = jsonMode
    ? new JsonOutputFormatter()
    : new HumanOutputFormatter();

  const context: VdbCommandContext = {
    config,
    namespace: options.namespace ?? 'default',
    storage,
    search,
    embeddings,
    formatter,
    errors: new DefaultErrorMapper(),
    clock,
    ids,
    records,
    relationships,
    schemas,
    schemaResolver,
    namespaces,
    moduleRegistry,
    moduleInstallations,
    relationshipDefinitionResolver,
    relationshipContractValidator,
    domainValidationRunner,
    relationshipMutations,
    audits,
    currentContext,
    transfers,
    assertions,
    mutationPlans,
    temporalQueries,
    temporalProjections,
    temporalDiffs,
    temporalCorrections,
    relationshipDefinitions,
    crossNamespaceAssertions,
    federatedTraversal,
    derivedRetrievalDocuments,
    derivedStructures,
    semanticLinkProposals,
    retrievalEvaluations,
    workflowTargets,
    workflowReadiness,
    workflowWaits,
    workflowReconciliation,
    workflowCandidates,
    jsonMode,
    dryRun,
    registry: options.registry ?? new InMemoryCommandRegistry(),
    cwd: config.cwd,
  };

  return {
    context,
    async close() {
      await storage.close();
    },
  };
}
