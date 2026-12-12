import { describe, expect, it, vi } from 'vitest';
import { RelationshipService } from '../../../src/core/storage/RelationshipService.js';

describe('RelationshipService direct relationship persistence', () => {
  it('writes captured endpoint and definition provenance through the caller transaction', async () => {
    const execute = vi.fn().mockResolvedValue(1);
    const service = new RelationshipService(
      { withTransaction: vi.fn(), query: vi.fn(), execute: vi.fn(), migrate: vi.fn(), healthCheck: vi.fn(), close: vi.fn() } as never,
      { generateRelationshipId: () => 'relationship-1', generateLogicalRelationshipId: () => 'logical-relationship-1' } as never,
      { now: () => '2026-08-01T00:00:00.000Z' },
    );
    const tx = { query: vi.fn(), execute };

    const relationship = await service.createDirectInTransaction(tx, {
      category: 'logical', relationshipType: 'covers', fromRefType: 'record', fromRefId: 'artifact', toRefType: 'record', toRefId: 'item',
      fromLogicalId: 'artifact', toLogicalId: 'item', fromRecordId: 'artifact-v2', toRecordId: 'item-v3',
      definitionLogicalId: 'policy_covers', definitionRecordId: 'policy-record-v4', definitionSource: 'namespace-exact', moduleId: 'sample', endpointResolution: 'resolved',
    }, 'work', 'tester');

    expect(execute).toHaveBeenCalledOnce();
    expect(execute.mock.calls[0][1]).toEqual(expect.arrayContaining(['artifact-v2', 'item-v3', 'policy_covers', 'policy-record-v4', 'sample', 'resolved']));
    expect(relationship).toMatchObject({ fromRecordId: 'artifact-v2', toRecordId: 'item-v3', definitionLogicalId: 'policy_covers', definitionRecordId: 'policy-record-v4', moduleId: 'sample', endpointResolution: 'resolved', logicalRelationshipId: 'logical-relationship-1' });
  });

  it('persists a core-supplied logical identity and immediate physical predecessor for a successor version', async () => {
    const execute = vi.fn().mockResolvedValue(1);
    const service = new RelationshipService({} as never, { generateRelationshipId: () => 'relationship-v2', generateLogicalRelationshipId: () => 'unexpected' } as never, { now: () => '2026-08-01T00:00:00.000Z' });
    const relationship = await service.createDirectInTransaction({ query: vi.fn(), execute }, {
      category: 'logical', relationshipType: 'covers', fromRefType: 'record', fromRefId: 'artifact', toRefType: 'record', toRefId: 'item', fromLogicalId: 'artifact', toLogicalId: 'item', fromRecordId: 'artifact-v3', toRecordId: 'item-v3', definitionLogicalId: 'policy_covers', definitionRecordId: 'policy-record-v4', definitionSource: 'namespace-exact', moduleId: 'sample', endpointResolution: 'resolved', logicalRelationshipId: 'logical-relationship-1', predecessorRelationshipId: 'relationship-v1',
    }, 'work');
    expect(execute.mock.calls[0][1]).toEqual(expect.arrayContaining(['logical-relationship-1', 'relationship-v1']));
    expect(relationship).toMatchObject({ relationshipId: 'relationship-v2', logicalRelationshipId: 'logical-relationship-1', predecessorRelationshipId: 'relationship-v1' });
  });

  it('marks only the captured endpoint as version-stale without changing logical navigation', async () => {
    const storage = { withTransaction: vi.fn(), query: vi.fn().mockResolvedValue([{
      relationship_id: 'rel_direct_1', namespace: 'work', category: 'logical', relationship_type: 'covers',
      from_ref_type: 'record', from_ref_id: 'artifact', to_ref_type: 'record', to_ref_id: 'item', system_managed: false,
      reason: null, metadata: {}, created_at: '2026-08-01T00:00:00.000Z', created_by: 'tester',
      from_logical_id: 'artifact', to_logical_id: 'item', from_record_id: 'artifact-v2', to_record_id: 'item-v3',
      endpoint_resolution: 'resolved', from_current_record_id: 'artifact-v3', to_current_record_id: 'item-v3', inverse_relationship_type: 'coveredBy',
    }]), execute: vi.fn(), migrate: vi.fn(), healthCheck: vi.fn(), close: vi.fn() };
    const service = new RelationshipService(storage as never, { generateRelationshipId: () => 'unused', generateLogicalRelationshipId: () => 'unused-logical' } as never, { now: () => 'unused' });

    await expect(service.listByRecord('artifact', 'work')).resolves.toEqual([expect.objectContaining({
      fromRefId: 'artifact', toRefId: 'item', fromRecordId: 'artifact-v2', toRecordId: 'item-v3',
      endpointVersions: { source: { logicalId: 'artifact', capturedRecordId: 'artifact-v2', currentRecordId: 'artifact-v3', status: 'version-stale' }, target: { logicalId: 'item', capturedRecordId: 'item-v3', currentRecordId: 'item-v3', status: 'current' } },
      inverseRelationshipType: 'coveredBy',
    })]);
    expect(storage.query.mock.calls[0][0]).toContain("definition.policy ->> 'inversePredicate'");
  });
});