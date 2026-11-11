import { describe, expect, it } from 'vitest';
import { TemporalIncidentSegmentRepository } from '../../../src/core/temporal/TemporalIncidentSegmentRepository.js';

describe('TemporalIncidentSegmentRepository', () => {
  it('locks canonical direct segments and returns only their captured carry snapshot', async () => {
    let sql = ''; const tx = { query: async (statement: string) => { sql = statement; return [{ relationship_id: 'rel-1', logical_relationship_id: 'lrel-1', relationship_type: 'dependsOn', category: 'logical', from_logical_id: 'source-logical', to_logical_id: 'target-logical', definition_logical_id: 'def-logical', definition_source: 'namespace-exact', module_id: 'core.relationships', metadata: { persisted: true }, segment_id: 'seg-1', representation: 'direct', canonical_relationship_id: 'rel-1', source_record_id: 'old-record', target_record_id: 'other', definition_record_id: 'def-1', policy_json: { carryPolicy: 'always', effectivePolicyDigest: 'sha256:effective' }, policy_digest: 'sha256:captured', definition_policy: { ownerModuleVersion: '1.0.0' } }]; } } as any;
    await expect(new TemporalIncidentSegmentRepository().listForRecordVersionInTransaction(tx, 'ns', 'old-record')).resolves.toEqual([expect.objectContaining({ logicalRelationshipId: 'lrel-1', relationshipId: 'rel-1', effectivePolicy: 'always', effectivePolicyDigest: 'sha256:effective', moduleVersion: '1.0.0' })]);
    expect(sql).toContain('LEFT JOIN relationship_assertions'); expect(sql).toContain('FOR UPDATE OF s'); expect(sql).not.toContain('active_relationship_definitions');
  });
  it('rejects a corrupt captured policy rather than resolving a current default', async () => {
    const tx = { query: async () => [{ relationship_id: 'rel-1', logical_relationship_id: 'lrel-1', relationship_type: 'dependsOn', category: 'logical', from_logical_id: 'source-logical', to_logical_id: 'target-logical', definition_logical_id: 'def-logical', definition_source: 'namespace-exact', module_id: 'core.relationships', metadata: { persisted: true }, segment_id: 'seg-1', representation: 'direct', canonical_relationship_id: 'rel-1', source_record_id: 'old', target_record_id: 'other', definition_record_id: 'def', policy_json: { carryPolicy: 'unknown' }, policy_digest: 'sha256:captured' }] } as any;
    await expect(new TemporalIncidentSegmentRepository().listForRecordVersionInTransaction(tx, 'ns', 'old')).rejects.toThrow('TEMPORAL_INCIDENT_POLICY_INVALID:seg-1');
  });
});