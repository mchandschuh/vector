import type { Clock } from '../contracts/Clock.js';
import { DomainError } from '../contracts/DomainError.js';
import type { IdGenerator } from '../contracts/IdGenerator.js';
import type { StorageProvider, StorageProviderTx } from '../contracts/StorageProvider.js';
import { StorageUnitOfWork } from '../storage/UnitOfWork.js';
import { PostgresValidationRecordRepository } from '../relationships/postgresRepositories.js';
import type { CrossNamespaceAuthorizationPolicy, QualifiedLogicalRef } from '../relationships/crossNamespacePolicy.js';
import { resolveCrossNamespaceEndpoint } from '../relationships/crossNamespacePolicy.js';
import type { RelationshipDefinitionResolver } from '../relationships/relationshipDefinitionResolver.js';
import type { AssertionActor, AssertionInput, AssertionMutationResult, TransactionalAssertionRepository } from './contracts.js';
import { RelationshipAssertionService } from './RelationshipAssertionService.js';

/** Input for one cross-namespace relationship-assertion creation (P4-D3). */
export interface CrossNamespaceAssertionCreateInput {
  readonly predicate: string;
  readonly category: 'logical' | 'evidentiary';
  readonly source: QualifiedLogicalRef | string;
  readonly target: QualifiedLogicalRef | string;
  readonly actor: AssertionActor;
  readonly reason?: string;
  readonly confidence?: number;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface CrossNamespaceAssertionRejectedDetails {
  readonly reasonCode: 'CROSS_NAMESPACE_POLICY_DENIED' | 'DEFINITION_DENIES_CROSS_NAMESPACE' | 'SAME_NAMESPACE_PAIR';
  readonly predicate: string;
  readonly source: QualifiedLogicalRef;
  readonly target: QualifiedLogicalRef;
  readonly message?: string;
}

/** Rejected before any lock, endpoint resolution, or assertion write is committed. */
export class CrossNamespaceAssertionRejectedError extends DomainError<CrossNamespaceAssertionRejectedDetails> {
  readonly kind = 'CROSS_NAMESPACE_ASSERTION_REJECTED';
  readonly code = 'CROSS_NAMESPACE_ASSERTION_REJECTED' as const;
  constructor(details: CrossNamespaceAssertionRejectedDetails) {
    super(details.message ?? `Cross-namespace assertion for '${details.predicate}' was rejected: ${details.reasonCode}.`, details);
    this.name = 'CrossNamespaceAssertionRejectedError';
  }
}

/**
 * Core-only cross-namespace assertion write path (P4-D2/P4-D3). Qualified endpoints
 * resolve, the generic authorization policy and the governing definition's declared
 * `crossNamespace` posture are both evaluated, then the assertion is written in one
 * transaction with explicit provenance. Any rejection rolls back with no partial
 * write. No module receives this coordinator's transaction or a repository handle.
 */
export class CrossNamespaceAssertionCoordinator {
  private readonly unitOfWork: StorageUnitOfWork;

  constructor(
    storage: StorageProvider,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly policy: CrossNamespaceAuthorizationPolicy,
    private readonly definitions: RelationshipDefinitionResolver,
    private readonly assertionRepository: TransactionalAssertionRepository,
  ) {
    this.unitOfWork = new StorageUnitOfWork(storage);
  }

  async create(input: CrossNamespaceAssertionCreateInput): Promise<AssertionMutationResult> {
    const source = resolveCrossNamespaceEndpoint(input.source);
    const target = resolveCrossNamespaceEndpoint(input.target);
    if (source.namespace === target.namespace) {
      throw new CrossNamespaceAssertionRejectedError({ reasonCode: 'SAME_NAMESPACE_PAIR', predicate: input.predicate, source, target, message: 'A cross-namespace assertion must name two different endpoint namespaces; use the same-namespace write path otherwise.' });
    }
    return this.unitOfWork.run(async ({ tx }) => {
      await this.lockNamespacePair(tx, source.namespace, target.namespace);
      const records = new PostgresValidationRecordRepository(tx);
      const sourceRecord = await records.get({ namespace: source.namespace, logicalId: source.logicalId });
      const targetRecord = await records.get({ namespace: target.namespace, logicalId: target.logicalId });
      if (!sourceRecord) throw new Error(`Cross-namespace assertion source '${source.namespace}/${source.logicalId}' was not found.`);
      if (!targetRecord) throw new Error(`Cross-namespace assertion target '${target.namespace}/${target.logicalId}' was not found.`);

      const decision = await this.policy.canCreate({ predicate: input.predicate, source, target });
      if (!decision.allowed) throw new CrossNamespaceAssertionRejectedError({ reasonCode: 'CROSS_NAMESPACE_POLICY_DENIED', predicate: input.predicate, source, target, message: decision.message });

      const resolved = await this.definitions.resolve({
        namespace: source.namespace, predicate: input.predicate, category: input.category,
        source: { namespace: source.namespace, logicalId: source.logicalId }, sourceLogicalType: sourceRecord.logicalType,
        target: { namespace: target.namespace, logicalId: target.logicalId }, targetLogicalType: targetRecord.logicalType,
        operation: 'create',
      });
      if (resolved.definition.crossNamespace !== 'allow') {
        throw new CrossNamespaceAssertionRejectedError({ reasonCode: 'DEFINITION_DENIES_CROSS_NAMESPACE', predicate: input.predicate, source, target, message: `Relationship definition '${resolved.definition.logicalId}' does not explicitly permit cross-namespace use.` });
      }

      const assertionInput: AssertionInput = {
        namespace: source.namespace, predicate: input.predicate, category: input.category,
        source: { namespace: sourceRecord.namespace, logicalId: sourceRecord.logicalId, recordId: sourceRecord.recordId, version: sourceRecord.version },
        target: { namespace: targetRecord.namespace, logicalId: targetRecord.logicalId, recordId: targetRecord.recordId, version: targetRecord.version },
        definition: { kind: resolved.source.kind, namespace: resolved.source.namespace, definitionLogicalId: resolved.source.definitionLogicalId, definitionVersion: resolved.source.definitionVersion, moduleId: resolved.source.moduleId, moduleVersion: resolved.source.moduleVersion },
        actor: input.actor, reason: input.reason, confidence: input.confidence, metadata: input.metadata,
        crossNamespace: true,
      };
      const service = new RelationshipAssertionService(this.assertionRepository, this.ids, this.clock);
      return service.createInTransaction(tx, assertionInput, this.assertionRepository);
    });
  }

  /** Ascending namespace-ID lock order (independent of source/target call order) avoids cross-pair deadlock. */
  private async lockNamespacePair(tx: StorageProviderTx, first: string, second: string): Promise<void> {
    for (const namespace of [first, second].sort((left, right) => left.localeCompare(right))) {
      await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`cross-namespace-assertion:${namespace}`]);
    }
  }
}
