import { describe, expect, it } from 'vitest';
import { RelationshipLintService, type RelationshipLintRepository } from '../../../src/core/relationships/RelationshipLintService.js';
import type { RelationshipTypeDefinition } from '../../../src/core/relationships/relationshipDefinition.js';

const policy = (predicate: string, overrides: Partial<RelationshipTypeDefinition> = {}): RelationshipTypeDefinition => ({ logicalId: `relationship_${predicate}`, predicate, category: 'logical', ownerModuleId: 'demo', ownerModuleVersion: '1', source: { allowedLogicalTypes: ['code-artifact'] }, target: { allowedLogicalTypes: ['requirement'] }, ...overrides });

describe('RelationshipLintService', () => {
  it('reports unregistered, legacy, invalid provenance, and compatible generic alternatives without writing', async () => {
    let reads = 0;
    const repository: RelationshipLintRepository = {
      listEdges: async () => { reads++; return [{ relationshipId: 'rel_1', category: 'logical', predicate: 'related', sourceLogicalId: 'code_1', targetLogicalId: 'req_1', sourceLogicalType: 'code-artifact', targetLogicalType: 'requirement', endpointResolution: 'unresolved-legacy', definitionLogicalId: 'old_policy' }]; },
      listActiveDefinitions: async () => { reads++; return [policy('implements')]; }, listCurrentRecords: async () => { reads++; return []; },
    };
    const report = await new RelationshipLintService(repository).lint('team');
    expect(report.findings.map((item) => item.code)).toEqual(['UNREGISTERED_PREDICATE', 'LEGACY_ENDPOINT_UNRESOLVED', 'RELATIONSHIP_POLICY_PROVENANCE_INVALID', 'GENERIC_RELATIONSHIP_LINT']);
    expect(report.findings.at(-1)?.details).toEqual({ suggestedPredicates: ['implements'] });
    expect(reads).toBe(3);
  });

  it('reports warning-only required links and does not emit a missing finding when a compatible edge exists', async () => {
    const definition = policy('implements', { required: { ruleId: 'demo.implements', direction: 'source', enforcement: 'warning', counterpart: { allowedLogicalTypes: ['requirement'] } } });
    const repository: RelationshipLintRepository = { listActiveDefinitions: async () => [definition], listCurrentRecords: async () => [{ logicalId: 'code_missing', logicalType: 'code-artifact' }, { logicalId: 'code_ok', logicalType: 'code-artifact' }], listEdges: async () => [{ relationshipId: 'rel_ok', category: 'logical', predicate: 'implements', sourceLogicalId: 'code_ok', targetLogicalId: 'req_1', sourceLogicalType: 'code-artifact', targetLogicalType: 'requirement', endpointResolution: 'resolved', definitionLogicalId: definition.logicalId }] };
    const report = await new RelationshipLintService(repository).lint('team');
    expect(report.findings).toEqual([expect.objectContaining({ code: 'REQUIRED_RELATIONSHIP_MISSING', recordLogicalId: 'code_missing' })]);
  });

  it('does not suggest a semantic link when endpoint types do not match an active policy', async () => {
    const repository: RelationshipLintRepository = { listActiveDefinitions: async () => [policy('implements')], listCurrentRecords: async () => [], listEdges: async () => [{ relationshipId: 'rel_1', category: 'logical', predicate: 'relatedTo', sourceLogicalType: 'decision', targetLogicalType: 'decision', endpointResolution: 'resolved' }] };
    const report = await new RelationshipLintService(repository).lint('team');
    expect(report.findings.map((item) => item.code)).toEqual(['UNREGISTERED_PREDICATE']);
  });
});