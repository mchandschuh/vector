import type { VdbResolvedConfig } from '../config/configTypes.js';
import type { StorageProvider } from './StorageProvider.js';
import type { SearchProvider } from './SearchProvider.js';
import type { EmbeddingProvider } from './EmbeddingProvider.js';
import type { OutputFormatter } from './OutputFormatter.js';
import type { ErrorMapper, MappedError } from './ErrorMapper.js';
import type { Clock } from './Clock.js';
import type { IdGenerator } from './IdGenerator.js';
import type { CommandRegistry } from '../cli/commandRegistry.js';
import type { RecordService } from '../storage/RecordService.js';
import type { RelationshipService } from '../storage/RelationshipService.js';
import type { SchemaService } from '../schemas/SchemaService.js';
import type { SchemaResolver } from '../schemas/SchemaResolver.js';
import type { NamespaceService } from '../namespaces/NamespaceService.js';
import type { ModuleRegistry } from '../modules/moduleRegistry.js';
import type { ModuleInstallationService } from '../modules/moduleInstallation.js';
import type { RelationshipDefinitionResolver } from '../relationships/relationshipDefinitionResolver.js';
import type { RelationshipContractValidator, DomainValidationRunner } from '../relationships/validators.js';
import type { RelationshipMutationCoordinator } from '../relationships/RelationshipMutationCoordinator.js';
import type { AuditService } from '../audits/AuditService.js';
import type { CurrentContextService } from '../context/CurrentContextService.js';
import type { JsonlTransferService } from '../storage/JsonlTransferService.js';
import type { RelationshipAssertionFacade } from '../assertions/contracts.js';
import type { MutationPlanService } from '../mutations/MutationPlanService.js';
import type { TemporalQueryService } from '../temporal/TemporalQueryService.js';
import type { TemporalProjectionService } from '../temporal/TemporalProjectionService.js';
import type { TemporalDiffService } from '../temporal/TemporalDiffService.js';
import type { TemporalCorrectionService } from '../temporal/TemporalCorrectionService.js';
import type { RelationshipDefinitionService } from '../relationships/relationshipDefinitionService.js';
import type { CrossNamespaceAssertionCoordinator } from '../assertions/CrossNamespaceAssertionCoordinator.js';
import type { WorkflowCandidateFacade, WorkflowReadinessFacade, WorkflowReconciliationFacade, WorkflowTargetFacade, WorkflowWaitFacade } from '../workflow/contracts.js';
import type { FederatedTraversalService } from '../traversal/FederatedTraversalService.js';
import type { DerivedRetrievalDocumentFacade } from '../retrieval/contracts.js';
import type { DerivedStructureFacade } from '../retrieval/DerivedStructureService.js';
import type { SemanticLinkProposalService } from '../retrieval/SemanticLinkProposalService.js';
import type { RetrievalEvaluationService } from '../retrieval/RetrievalEvaluationService.js';

/**
 * Context passed to all command executions.
 * Provides access to all services and configuration.
 */
export interface VdbCommandContext {
  /**
   * Resolved configuration for vdb.
   */
  readonly config: VdbResolvedConfig;

  /** Namespace selected by CLI flag, VDB_NAMESPACE, or the built-in fallback. */
  readonly namespace: string;

  /**
   * Storage provider for database operations.
   */
  readonly storage: StorageProvider;

  /**
   * Search provider for vector and keyword search.
   */
  readonly search: SearchProvider;

  /**
   * Embedding provider for generating embeddings.
   */
  readonly embeddings: EmbeddingProvider;

  /**
   * Output formatter for human-readable or JSON output.
   */
  readonly formatter: OutputFormatter;

  /**
   * Error mapper for translating errors to user-friendly messages.
   */
  readonly errors: ErrorMapper;

  /**
   * Clock for time-related operations.
   */
  readonly clock: Clock;

  /**
   * ID generator for creating unique identifiers.
   */
  readonly ids: IdGenerator;

  /**
   * Whether to output JSON instead of human-readable format.
   */
  readonly jsonMode: boolean;

  /**
   * Whether to perform a dry run (no actual changes).
   */
  readonly dryRun: boolean;

  /**
   * Command registry for looking up available commands.
   */
  readonly registry: CommandRegistry;

  /**
   * Current working directory.
   */
  readonly cwd: string;

  /**
   * Record service for record CRUD operations.
   */
  readonly records: RecordService;

  /**
   * Relationship service for managing record relationships.
   */
  readonly relationships: RelationshipService;

  /**
   * Schema service for schema CRUD/history/validation operations.
   */
  readonly schemas: SchemaService;

  /**
   * Schema resolver for namespace-aware schema lookup.
   */
  readonly schemaResolver: SchemaResolver;

  /**
   * Namespace service for namespace lifecycle and lookup operations.
   */
  readonly namespaces: NamespaceService;
  /** Verified runtime domain modules, their installer, and relationship-governance services. */
  readonly moduleRegistry: ModuleRegistry;
  readonly moduleInstallations: ModuleInstallationService;
  readonly relationshipDefinitionResolver: RelationshipDefinitionResolver;
  readonly relationshipContractValidator: RelationshipContractValidator;
  readonly domainValidationRunner: DomainValidationRunner;
  readonly relationshipMutations: RelationshipMutationCoordinator;
  /** Generic read-only audit orchestration over loaded domain module providers. */
  readonly audits: AuditService;
  /** Generic read-only current-state context traversal. */
  readonly currentContext: CurrentContextService;
  /** Generic deterministic Phase 2 JSONL transfer façade, including assertions. */
  readonly transfers: JsonlTransferService;
  /** Generic append-only assertion façade. It exposes DTO operations, never a repository or transaction. */
  readonly assertions: RelationshipAssertionFacade;
  /** Generic atomic mutation-plan façade. Modules submit plans, never transaction-bound operation adapters. */
  readonly mutationPlans: MutationPlanService;
  /** Generic bounded canonical temporal read façade. */
  readonly temporalQueries: TemporalQueryService;
  /** Generic rebuild/verification façade for disposable temporal projections. */
  readonly temporalProjections: TemporalProjectionService;
  /** Generic bounded canonical temporal scope comparator. */
  readonly temporalDiffs: TemporalDiffService;
  /** Core-owned append-only temporal correction façade. */
  readonly temporalCorrections: TemporalCorrectionService;
  /** Core-owned immutable relationship-policy definition lifecycle façade. */
  readonly relationshipDefinitions: RelationshipDefinitionService;
  /**
   * Core-only cross-namespace relationship-assertion write path (P4-02/P4-04/P4-06).
   * Resolves qualified endpoints, evaluates the generic cross-namespace authorization
   * policy and the governing definition's declared posture, then writes one assertion
   * in a single transaction. No module receives this coordinator directly.
   */
  readonly crossNamespaceAssertions: CrossNamespaceAssertionCoordinator;
  /**
   * Core-only federated traversal authorization/disclosure façade (P4-D5/P4-07).
   * Wraps `traverseGraph` with `CrossNamespacePolicy.canTraverse`, returning
   * structured denied/unavailable/present statuses per node with no content beyond
   * a denied/unavailable node's status envelope.
   */
  readonly federatedTraversal: FederatedTraversalService;
  /** Generic disposable relationship-context retrieval accelerators; never evidence assertions. */
  readonly derivedRetrievalDocuments: DerivedRetrievalDocumentFacade;
  /** Process-local generic cache for derived navigation structures; never canonical proof. */
  readonly derivedStructures: DerivedStructureFacade;
  /** Generic operator-reviewed semantic-link proposal lifecycle; similarity never creates an assertion by itself. */
  readonly semanticLinkProposals: SemanticLinkProposalService;
  readonly retrievalEvaluations: RetrievalEvaluationService;
  /** Generic durable Workflow target-registration façade; modules never receive its repository or transaction. */
  readonly workflowTargets: WorkflowTargetFacade;
  /** Generic read-only Workflow readiness façade; durable readiness projection is deferred to P6-05. */
  readonly workflowReadiness: WorkflowReadinessFacade;
  /** Generic durable opaque-condition wait lifecycle façade. */
  readonly workflowWaits: WorkflowWaitFacade;
  /** Generic bounded reconciliation façade; it owns readiness projection and queue eligibility. */
  readonly workflowReconciliation: WorkflowReconciliationFacade;
  /** Generic token-fenced observed-candidate façade; it exposes no storage capability. */
  readonly workflowCandidates: WorkflowCandidateFacade;
  /** Present only for the minimal recovery runtime after full module activation failed. */
  readonly moduleStartupFailure?: MappedError;
}
