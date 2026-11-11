import { describe, expect, it } from 'vitest';
import { AssertionContractError, RelationshipAssertionService, type AssertionInput, type AssertionRepository, type AssertionValidationContext } from '../../../src/core/assertions/index.js';

const rows: unknown[] = [];
const input = (): AssertionInput => ({ namespace: 'work', predicate: 'supports', category: 'evidentiary', source: { namespace: 'work', logicalId: 'run', recordId: 'rec_run', version: 1 }, target: { namespace: 'work', logicalId: 'requirement', recordId: 'rec_requirement', version: 1 }, evidenceRefs: [{ namespace: 'work', logicalId: 'test', recordId: 'rec_test', version: 1 }], actor: { kind: 'service', id: 'ci' }, definition: { kind: 'namespace-exact', namespace: 'work', definitionLogicalId: 'def_supports', definitionVersion: 1, moduleId: 'demo', moduleVersion: '1.0.0' } });
const record = (ref: { namespace: string; logicalId: string; recordId: string; version: number }) => ({ ...ref, logicalType: 'artifact', recordKind: 'user' as const, isCurrent: true, status: 'active' as const, metadata: {}, tags: [], schemaResolution: 'none' as const, embeddingState: 'pending' as const, createdAt: '2026-08-03T00:00:00.000Z', createdBy: 'test' });
function context(overrides: Partial<AssertionValidationContext> = {}): AssertionValidationContext {
  const base: AssertionValidationContext = {
    getRecord: async (ref) => record(ref),
    resolveDefinition: async () => ({ definition: { logicalId: 'def_supports', predicate: 'supports', category: 'evidentiary', storageMode: 'asserted', ownerModuleId: 'demo', ownerModuleVersion: '1.0.0' }, source: input().definition, resolutionTrace: [] }),
    getModuleInstallation: async () => ({ status: 'active', version: '1.0.0' }),
    hasDuplicate: async () => false,
  };
  return { ...base, ...overrides };
}
function service(validation: AssertionValidationContext) {
  const repository: AssertionRepository = { create: async (value) => { rows.push(value); }, get: async () => null, list: async () => [] };
  return new RelationshipAssertionService(repository, { generate: () => 'assert_01' }, { now: () => '2026-08-03T00:00:00.000Z', nowDate: () => new Date('2026-08-03T00:00:00.000Z') }, validation);
}
describe('Assertion contract validation', () => {
  it('persists only a candidate with exact records, active asserted policy, and available owner', async () => {
    rows.length = 0; await service(context()).create(input()); expect(rows).toHaveLength(1);
  });
  it.each([
    ['missing exact evidence record', context({ getRecord: async (ref) => ref.logicalId === 'test' ? null : record(ref) })],
    ['non-asserted policy', context({ resolveDefinition: async () => ({ definition: { logicalId: 'def_supports', predicate: 'supports', category: 'evidentiary', storageMode: 'direct', ownerModuleId: 'demo', ownerModuleVersion: '1.0.0' }, source: input().definition, resolutionTrace: [] }) })],
    ['unavailable owner', context({ getModuleInstallation: async () => null })],
    ['duplicate', context({ hasDuplicate: async () => true })],
  ])('rejects %s before repository persistence', async (_name, validation) => {
    rows.length = 0; await expect(service(validation).create(input())).rejects.toBeInstanceOf(AssertionContractError); expect(rows).toHaveLength(0);
  });
  it('rejects protected lineage predicate before repository persistence', async () => {
    rows.length = 0; const value = { ...input(), predicate: 'revisionOf' };
    const validation = context({ resolveDefinition: async () => ({ definition: { logicalId: 'core.relationship.revision-of', predicate: 'revisionOf', category: 'evidentiary', storageMode: 'asserted', ownerModuleId: 'core', ownerModuleVersion: '1' }, source: { ...value.definition, definitionLogicalId: 'core.relationship.revision-of', moduleId: 'core', moduleVersion: '1' }, resolutionTrace: [] }) });
    await expect(service(validation).create(value)).rejects.toBeInstanceOf(AssertionContractError); expect(rows).toHaveLength(0);
  });
});