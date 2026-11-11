import type { RelationshipAssertionService } from '../assertions/RelationshipAssertionService.js';
import type { TransactionalAssertionRepository } from '../assertions/contracts.js';
import type { StorageProviderTx } from '../contracts/StorageProvider.js';
import type { RelationshipMutationCoordinator } from '../relationships/RelationshipMutationCoordinator.js';
import type { RecordService, UpdateRecordInput } from '../storage/RecordService.js';
import type { MutationPlanOperationExecutor, MutationPlanPreparedRecordReference, ResolvedAssertionPlanInput, ResolvedDirectRelationshipPlanInput } from './contracts.js';

/** @internal Generic PostgreSQL operation adapter; modules submit plans, never this port. */
export class PostgresMutationPlanOperationExecutor implements MutationPlanOperationExecutor {
  constructor(
    private readonly records: RecordService,
    private readonly relationships: RelationshipMutationCoordinator,
    private readonly assertions: RelationshipAssertionService,
    private readonly assertionRepository: TransactionalAssertionRepository,
  ) {}

  prepareCreateRecord(input: Parameters<RecordService['prepareCreateReference']>[0]): MutationPlanPreparedRecordReference {
    return this.records.prepareCreateReference(input);
  }

  createRecord(tx: StorageProviderTx, input: Parameters<RecordService['createInTransaction']>[1], prepared: MutationPlanPreparedRecordReference) {
    return this.records.createInTransaction(tx, input, prepared.namespace, prepared.logicalType, false, { logicalId: prepared.logicalId, recordId: prepared.recordId });
  }

  updateRecord(tx: StorageProviderTx, logicalId: string, input: UpdateRecordInput, namespace: string) {
    return this.records.updateInTransaction(tx, logicalId, input, namespace, false);
  }

  async createDirectRelationship(tx: StorageProviderTx, input: ResolvedDirectRelationshipPlanInput): Promise<{ readonly relationshipId: string }> {
    const result = await this.relationships.createInTransaction(tx, {
      namespace: input.namespace, predicate: input.predicate, category: input.category,
      fromLogicalId: input.source.logicalId, toLogicalId: input.target.logicalId,
      actorId: input.actorId, reason: input.reason, metadata: input.metadata,
    });
    return Object.freeze({ relationshipId: result.relationship.relationshipId });
  }

  createAssertion(tx: StorageProviderTx, input: ResolvedAssertionPlanInput) {
    return this.assertions.createInTransaction(tx, input, this.assertionRepository);
  }
}