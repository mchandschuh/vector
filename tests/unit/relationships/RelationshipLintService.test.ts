import { describe, expect, it } from 'vitest';
import { RelationshipLintService, type RelationshipLintRepository } from '../../../src/core/relationships/RelationshipLintService.js';
import type { RelationshipTypeDefinition } from '../../../src/core/relationships/relationshipDefinition.js';

const policy = (predicate: string, overrides: Partial<RelationshipTypeDefinition> = {}): RelationshipTypeDefinition => ({ logicalId: `relationship_${predicate}`, predicate, category: 'logical', ownerModuleId: 'demo', ownerModuleVersion: '1', source: { allowedLogicalTypes: ['asset'] }, target: { allowedLogicalTypes: ['item'] }, ...overrides });

describe('RelationshipLintService', () => {
  it('reports unregistered, legacy, invalid provenance, and compatible generic alternatives without writing', async () => {
    let reads = 0;
    const repository: RelationshipLintRepository = {
      listEdges: async () => { reads++; return [{ relationshipId: 'rel_1', category: 'logical', predicate: 'related', sourceLogicalId: 'code_1', targetLogicalId: 'item_1', sourceLogicalType: 'asset', targetLogicalType: 'item', endpointResolution: 'unresolved-legacy', definitionLogicalId: 'old_policy' }]; },
      listActiveDefinitions: async () => { reads++; return [policy('covers')]; }, listCurrentRecords: async () => { reads++; return []; },
    };
    const report = await new RelationshipLintService(repository).lint('team');
    expect(report.findings.map((item) => item.code)).toEqual(['UNREGISTERED_PREDICATE', 'LEGACY_ENDPOINT_UNRESOLVED', 'RELATIONSHIP_POLICY_PROVENANCE_INVALID', 'GENERIC_RELATIONSHIP_LINT']);
    expect(report.findings.at(-1)?.details).toEqual({ suggestedPredicates: ['covers'] });
    expect(reads).toBe(3);
  });

  it('reports warning-only required links and does not emit a missing finding when a compatible edge exists', async () => {
    const definition = policy('covers', { required: { ruleId: 'demo.covers', direction: 'source', enforcement: 'warning', counterpart: { allowedLogicalTypes: ['item'] } } });
    const repository: RelationshipLintRepository = { listActiveDefinitions: async () => [definition], listCurrentRecords: async () => [{ logicalId: 'code_missing', logicalType: 'asset' }, { logicalId: 'code_ok', logicalType: 'asset' }], listEdges: async () => [{ relationshipId: 'rel_ok', category: 'logical', predicate: 'covers', sourceLogicalId: 'code_ok', targetLogicalId: 'item_1', sourceLogicalType: 'asset', targetLogicalType: 'item', endpointResolution: 'resolved', definitionLogicalId: definition.logicalId }] };
    const report = await new RelationshipLintService(repository).lint('team');
    expect(report.findings).toEqual([expect.objectContaining({ code: 'REQUIRED_RELATIONSHIP_MISSING', recordLogicalId: 'code_missing' })]);
  });

  it('does not suggest a semantic link when endpoint types do not match an active policy', async () => {
    const repository: RelationshipLintRepository = { listActiveDefinitions: async () => [policy('covers')], listCurrentRecords: async () => [], listEdges: async () => [{ relationshipId: 'rel_1', category: 'logical', predicate: 'relatedTo', sourceLogicalType: 'rule', targetLogicalType: 'rule', endpointResolution: 'resolved' }] };
    const report = await new RelationshipLintService(repository).lint('team');
    expect(report.findings.map((item) => item.code)).toEqual(['UNREGISTERED_PREDICATE']);
  });
});