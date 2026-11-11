import type { RecordService } from '../storage/RecordService.js';
import type { QualifiedRecordVersionRef } from '../relationships/references.js';
import type { RelationshipService } from '../storage/RelationshipService.js';
import type { WorkflowIncomingRelationship, WorkflowTargetRecord, WorkflowTargetRecordReader } from './contracts.js';

/** Adapts the public generic record-history façade into the provider's exact read-only view. */
export class RecordServiceWorkflowTargetRecordReader implements WorkflowTargetRecordReader {
  constructor(private readonly records: Pick<RecordService, 'getHistory'>, private readonly relationships?: Pick<RelationshipService, 'listIncoming'>) {}

  async getExact(ref: QualifiedRecordVersionRef): Promise<WorkflowTargetRecord | null> {
    const record = (await this.records.getHistory(ref.logicalId, ref.namespace))
      .find((candidate) => candidate.recordId === ref.recordId && candidate.version === ref.version);
    return record ? Object.freeze({ ref: Object.freeze({ ...ref }), logicalType: record.logicalType, title: record.title, payload: record.payload ? Object.freeze({ ...record.payload }) : undefined, metadata: record.metadata ? Object.freeze({ ...record.metadata }) : undefined }) : null;
  }

  async listIncoming(ref: QualifiedRecordVersionRef): Promise<readonly WorkflowIncomingRelationship[]> {
    if (!this.relationships) return [];
    const relationships = await this.relationships.listIncoming(ref.logicalId, ref.namespace);
    const incoming: WorkflowIncomingRelationship[] = [];
    for (const relationship of relationships) {
      if (!relationship.fromLogicalId || !relationship.fromRecordId) continue;
      const source = (await this.records.getHistory(relationship.fromLogicalId, ref.namespace))
        .find((candidate) => candidate.recordId === relationship.fromRecordId);
      if (!source) continue;
      incoming.push(Object.freeze({
        predicate: relationship.relationshipType,
        ref: Object.freeze({ namespace: ref.namespace, logicalId: source.logicalId, recordId: source.recordId, version: source.version }),
      }));
    }
    return Object.freeze(incoming.sort((left, right) => `${left.predicate}:${left.ref.logicalId}:${left.ref.recordId}:${left.ref.version}`.localeCompare(`${right.predicate}:${right.ref.logicalId}:${right.ref.recordId}:${right.ref.version}`)));
  }
}
