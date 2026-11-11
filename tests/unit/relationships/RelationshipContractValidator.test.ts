import { describe, expect, it } from 'vitest';
import { DefaultRelationshipContractValidator } from '../../../src/core/relationships/index.js';
import type { DomainValidationTransaction, ProposedRelationship } from '../../../src/core/relationships/index.js';

const candidate = (overrides: Partial<ProposedRelationship> = {}): ProposedRelationship => ({ predicate: 'dependsOn', category: 'logical', source: { namespace: 'work', logicalId: 'a', recordId: 'a1', version: 1 }, sourceLogicalType: 'task', target: { namespace: 'work', logicalId: 'b', recordId: 'b1', version: 1 }, targetLogicalType: 'task', effectiveDefinition: { logicalId: 'policy', predicate: 'dependsOn', category: 'logical', ownerModuleId: 'demo', ownerModuleVersion: '1', storageMode: 'direct' }, definitionSource: { kind: 'namespace-exact', namespace: 'work', definitionLogicalId: 'policy', definitionVersion: 1, moduleId: 'demo', moduleVersion: '1' }, ...overrides });
const context = (relationships: any[] = [], installation: { version: string; status: 'active' | 'disabled' | 'unavailable' } | null = null): DomainValidationTransaction => ({ getRecord: async () => null, listRelationships: async (query) => relationships.filter((relationship) => !query.predicate || relationship.relationshipType === query.predicate).slice(0, query.limit), listAssertions: async () => [], getModuleInstallation: async () => installation });

describe('DefaultRelationshipContractValidator', () => {
  it('accepts an unconstrained direct relationship', async () => { await expect(new DefaultRelationshipContractValidator().validateCreate({ relationship: candidate() }, context())).resolves.toEqual([]); });
  it('reports generic category, endpoint, storage, cross-namespace and lineage violations', async () => {
    const relationship = candidate({ category: 'evidentiary', sourceLogicalType: 'note', target: { namespace: 'other', logicalId: 'b', recordId: 'b1', version: 1 }, effectiveDefinition: { ...candidate().effectiveDefinition, category: 'logical', source: { allowedLogicalTypes: ['task'] }, target: { allowedLogicalTypes: ['task'] }, storageMode: 'asserted', crossNamespace: 'deny' } });
    const codes = (await new DefaultRelationshipContractValidator().validateCreate({ relationship, actor: 'public' }, context())).map((violation) => violation.code);
    expect(codes).toEqual(expect.arrayContaining(['RELATIONSHIP_CATEGORY_MISMATCH', 'RELATIONSHIP_SOURCE_TYPE_INVALID', 'RELATIONSHIP_STORAGE_MODE_UNSUPPORTED', 'RELATIONSHIP_CROSS_NAMESPACE_DENIED']));
  });
  it('enforces exact endpoint pairs when a policy declares them', async () => {
    const relationship = candidate({ sourceLogicalType: 'product', targetLogicalType: 'requirement', effectiveDefinition: { ...candidate().effectiveDefinition, allowedEndpointPairs: [{ sourceLogicalType: 'product', targetLogicalType: 'requirement' }] } });
    await expect(new DefaultRelationshipContractValidator().validateCreate({ relationship }, context())).resolves.toEqual([]);
    const rejected = candidate({ sourceLogicalType: 'product', targetLogicalType: 'work-item', effectiveDefinition: { ...relationship.effectiveDefinition } });
    await expect(new DefaultRelationshipContractValidator().validateCreate({ relationship: rejected }, context())).resolves.toEqual(expect.arrayContaining([expect.objectContaining({ code: 'RELATIONSHIP_ENDPOINT_PAIR_INVALID' })]));
  });
  it('rejects public authoring of protected lineage', async () => {
    const relationship = candidate({ predicate: 'revisionOf', category: 'lineage', effectiveDefinition: { ...candidate().effectiveDefinition, logicalId: 'revision', predicate: 'revisionOf', category: 'lineage', ownerModuleId: 'core', ownerModuleVersion: '1' } });
    await expect(new DefaultRelationshipContractValidator().validateCreate({ relationship, actor: 'public' }, context())).resolves.toEqual(expect.arrayContaining([expect.objectContaining({ code: 'PROTECTED_LINEAGE', severity: 'error' })]));
  });
  it('rejects an installed module policy when its status or version cannot govern the selected definition', async () => {
    await expect(new DefaultRelationshipContractValidator().validateCreate({ relationship: candidate() }, context([], { version: '1', status: 'disabled' }))).resolves.toEqual(expect.arrayContaining([expect.objectContaining({ code: 'RELATIONSHIP_MODULE_UNAVAILABLE' })]));
    await expect(new DefaultRelationshipContractValidator().validateCreate({ relationship: candidate() }, context([], { version: '2', status: 'active' }))).resolves.toEqual(expect.arrayContaining([expect.objectContaining({ code: 'RELATIONSHIP_MODULE_UNAVAILABLE' })]));
  });
  it('reports duplicates, cardinality, cycles, and required relationship severity', async () => {
    const existing = [{ relationshipType: 'dependsOn', fromRefId: 'a', toRefId: 'b' }];
    const relationship = candidate({ effectiveDefinition: { ...candidate().effectiveDefinition, cardinality: { ruleId: 'one', source: 'one', target: 'one' }, acyclic: true, required: { ruleId: 'required', direction: 'source', predicate: 'approvedBy', enforcement: 'warning' } } });
    const violations = await new DefaultRelationshipContractValidator().validateCreate({ relationship }, context(existing));
    expect(violations.map((violation) => violation.code)).toEqual(expect.arrayContaining(['RELATIONSHIP_DUPLICATE', 'RELATIONSHIP_SOURCE_CARDINALITY', 'RELATIONSHIP_TARGET_CARDINALITY', 'RELATIONSHIP_REQUIRED_MISSING']));
    expect(violations.find((violation) => violation.code === 'RELATIONSHIP_REQUIRED_MISSING')?.severity).toBe('warning');
  });
  it('detects a transaction-visible cycle iteratively and fails closed when its edge budget is exceeded', async () => {
    const cycle = candidate({ effectiveDefinition: { ...candidate().effectiveDefinition, acyclic: true } });
    const cyclic = [{ relationshipType: 'dependsOn', fromRefId: 'b', toRefId: 'c' }, { relationshipType: 'dependsOn', fromRefId: 'c', toRefId: 'a' }];
    await expect(new DefaultRelationshipContractValidator().validateCreate({ relationship: cycle }, context(cyclic))).resolves.toEqual(expect.arrayContaining([expect.objectContaining({ code: 'RELATIONSHIP_CYCLE_DETECTED' })]));
    const oversized = Array.from({ length: 1_001 }, (_, index) => ({ relationshipType: 'dependsOn', fromRefId: `n${index}`, toRefId: `n${index + 1}` }));
    await expect(new DefaultRelationshipContractValidator().validateCreate({ relationship: cycle }, context(oversized))).resolves.toEqual(expect.arrayContaining([expect.objectContaining({ code: 'RELATIONSHIP_CYCLE_CHECK_BUDGET_EXHAUSTED' })]));
  });
});
