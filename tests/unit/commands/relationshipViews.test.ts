import { describe, expect, it } from 'vitest';
import { groupRelationships } from '../../../src/commands/relationshipViews.js';
import type { Relationship } from '../../../src/core/storage/RelationshipService.js';

const base: Relationship = {
  relationshipId: 'rel_1', namespace: 'project-alpha', category: 'logical', relationshipType: 'depends-on',
  fromRefType: 'record', fromRefId: 'log_source', toRefType: 'record', toRefId: 'log_target',
  systemManaged: false, metadata: {}, createdAt: '2024-01-01T00:00:00.000Z', createdBy: 'cli',
};

describe('groupRelationships', () => {
  it('groups categories and describes both incoming and outgoing counterparts', () => {
    const incoming: Relationship = { ...base, relationshipId: 'rel_2', category: 'evidentiary', fromRefId: 'log_evidence', toRefId: 'log_source' };
    const grouped = groupRelationships('log_source', [base, incoming], true);

    expect(grouped.logical[0]).toMatchObject({ direction: 'outgoing', counterpartRef: { namespace: 'project-alpha', logicalId: 'log_target' } });
    expect(grouped.evidentiary[0]).toMatchObject({ direction: 'incoming', counterpartRef: { namespace: 'project-alpha', logicalId: 'log_evidence' } });
    expect(grouped.lineage).toEqual([]);
  });

  it('excludes lineage only when requested', () => {
    const lineage: Relationship = { ...base, relationshipId: 'rel_3', category: 'lineage' };
    expect(groupRelationships('log_source', [lineage], false).lineage).toEqual([]);
    expect(groupRelationships('log_source', [lineage], true).lineage).toHaveLength(1);
  });

  it('retains logical navigation while exposing captured endpoint-version staleness', () => {
    const stale: Relationship = { ...base, fromLogicalId: 'log_source', toLogicalId: 'log_target', fromRecordId: 'source-v1', toRecordId: 'target-v1', endpointResolution: 'resolved', endpointVersions: { source: { logicalId: 'log_source', capturedRecordId: 'source-v1', currentRecordId: 'source-v2', status: 'version-stale' }, target: { logicalId: 'log_target', capturedRecordId: 'target-v1', currentRecordId: 'target-v1', status: 'current' } } };
    const view = groupRelationships('log_source', [stale], true).logical[0];
    expect(view.counterpartRef).toMatchObject({ logicalId: 'log_target' });
    expect(view).toMatchObject({ endpointVersions: stale.endpointVersions });
  });

  it('exposes captured policy provenance without inferring a replacement policy', () => {
    const governed: Relationship = { ...base, definitionLogicalId: 'relationship_depends_on', definitionRecordId: 'rec_policy_2', definitionSource: 'namespace-exact', moduleId: 'planning' };
    expect(groupRelationships('log_source', [governed], true).logical[0].definition).toEqual({ logicalId: 'relationship_depends_on', recordId: 'rec_policy_2', source: 'namespace-exact', moduleId: 'planning' });
  });

  it('exposes a configured inverse label only on incoming reads without creating another edge', () => {
    const canonical: Relationship = { ...base, relationshipType: 'implements', inverseRelationshipType: 'implementedBy' };
    const outgoing = groupRelationships('log_source', [canonical], true).logical;
    const incoming = groupRelationships('log_target', [canonical], true).logical;
    expect(outgoing).toEqual([expect.objectContaining({ relationshipId: 'rel_1', relationshipType: 'implements', direction: 'outgoing' })]);
    expect(incoming).toEqual([expect.objectContaining({ relationshipId: 'rel_1', relationshipType: 'implementedBy', direction: 'incoming' })]);
    expect([...outgoing, ...incoming].map((view) => view.relationshipId)).toEqual(['rel_1', 'rel_1']);
  });
});