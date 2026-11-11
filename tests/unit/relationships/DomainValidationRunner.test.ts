import { describe, expect, it } from 'vitest';
import { RegistryDomainValidationRunner } from '../../../src/core/relationships/index.js';
import type { DomainValidationTransaction, ProposedMutation } from '../../../src/core/relationships/index.js';
const context = { getRecord: async () => null, listRelationships: async () => [], listAssertions: async () => [], getModuleInstallation: async () => null } as DomainValidationTransaction;
const mutation = { operation: 'record-create', actorId: 'a', namespace: 'work', dryRun: false, record: { logical: { namespace: 'work', logicalId: 'x' }, logicalType: 'task', changedFields: [] } } as ProposedMutation;
const loaded = (id: string, validators: any[]) => ({ module: { id, version: '1', apiVersion: 1, describe: id, commands: [], schemas: [], relationshipDefinitions: [], validators }, source: { moduleId: id } });
describe('RegistryDomainValidationRunner', () => {
  it('runs validators in deterministic module/id order and aggregates warnings/errors', async () => {
    const registry = { getAll: () => [loaded('z', [{ moduleId: 'z', id: 'b', validateMutation: async () => [{ severity: 'warning', code: 'Z', message: 'z' }] }]), loaded('a', [{ moduleId: 'a', id: 'a', validateMutation: async () => [{ severity: 'error', code: 'A', message: 'a' }] }])] } as any;
    const result = await new RegistryDomainValidationRunner(registry).validateMutation(context, mutation);
    expect(result.executedValidatorIds).toEqual(['a/a', 'z/b']); expect(result.hasBlockingViolations).toBe(true);
  });
  it('converts module exceptions to stable blocking violations', async () => {
    const registry = { getAll: () => [loaded('bad', [{ moduleId: 'bad', id: 'throws', validateMutation: async () => { throw new Error('boom'); } }])] } as any;
    await expect(new RegistryDomainValidationRunner(registry).validateMutation(context, mutation)).resolves.toMatchObject({ hasBlockingViolations: true, violations: [{ code: 'DOMAIN_VALIDATOR_FAILED' }] });
  });
  it('selects only matching logical-type, predicate, namespace, and operation validators', () => {
    const validator = (id: string, appliesTo: any) => ({ moduleId: 'demo', id, appliesTo, validateMutation: async () => [] });
    const registry = { getAll: () => [loaded('demo', [validator('record-match', { logicalTypes: ['task'], namespaces: ['work'], operations: ['record-create'] }), validator('record-type-miss', { logicalTypes: ['note'] }), validator('relationship-only', { predicates: ['dependsOn'] }), validator('unscoped', undefined)])] } as any;
    expect(new RegistryDomainValidationRunner(registry).selectValidators(mutation).map((item) => item.id)).toEqual(['record-match', 'unscoped']);
  });
  it('restricts relationship validation to the selected definition owner, predicate, and endpoint namespaces', () => {
    const validator = (moduleId: string, id: string, appliesTo?: any) => ({ moduleId, id, appliesTo, validateMutation: async () => [] });
    const relationshipMutation = { operation: 'relationship-create', actorId: 'a', namespace: 'work', dryRun: false, relationship: { predicate: 'dependsOn', source: { namespace: 'work' }, target: { namespace: 'partner' }, effectiveDefinition: { ownerModuleId: 'owner' } } } as ProposedMutation;
    const registry = { getAll: () => [loaded('other', [validator('other', 'other')]), loaded('owner', [validator('owner', 'matching', { predicates: ['dependsOn'], namespaces: ['work'] }), validator('owner', 'predicate-miss', { predicates: ['blocks'] }), validator('owner', 'namespace-miss', { namespaces: ['other'] }), validator('owner', 'global')])] } as any;
    expect(new RegistryDomainValidationRunner(registry).selectValidators(relationshipMutation).map((item) => item.id)).toEqual(['global', 'matching']);
  });
  it('passes validators only the read-only transaction facade', async () => {
    let observed: unknown;
    const registry = { getAll: () => [loaded('demo', [{ moduleId: 'demo', id: 'read-only', validateMutation: async (tx: unknown) => { observed = tx; return []; } }])] } as any;
    await new RegistryDomainValidationRunner(registry).validateMutation(context, mutation);
    expect(observed).toEqual(context);
    expect(observed).not.toHaveProperty('execute');
    expect(observed).not.toHaveProperty('withTransaction');
  });
});
