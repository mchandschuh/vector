import { describe, expect, it, vi } from 'vitest';
import { PostgresRelationshipDefinitionResolver } from '../../../src/core/relationships/PostgresRelationshipDefinitionResolver.js';
import { InvalidActiveRelationshipDefinitionError } from '../../../src/core/relationships/relationshipDefinitionResolver.js';

const input = { namespace: 'team', predicate: 'blocks', category: 'logical' as const, source: { namespace: 'team', logicalId: 'a' }, sourceLogicalType: 'thing', target: { namespace: 'team', logicalId: 'b' }, targetLogicalType: 'thing', operation: 'create' as const };
const row = (definition: Record<string, unknown>, version = 1) => ({ namespace: 'team', definition_logical_id: definition.logicalId, definition_record_id: `rec-${version}`, definition_version: version, module_id: definition.ownerModuleId, module_version: definition.ownerModuleVersion, policy: definition });
const exact = { logicalId: 'exact-blocks', predicate: 'blocks', category: 'logical', ownerModuleId: 'demo', ownerModuleVersion: '1.0.0' };
const local = { logicalId: 'local-default', isDefault: true, category: 'logical', ownerModuleId: 'demo', ownerModuleVersion: '1.0.0' };
const core = { logicalId: 'core-default', isDefault: true, category: 'logical', ownerModuleId: 'core', ownerModuleVersion: '1.0.0' };

describe('PostgresRelationshipDefinitionResolver', () => {
  it('selects exact, namespace default, then protected core default and returns projection provenance', async () => {
    const query = vi.fn()
      .mockResolvedValueOnce([row(exact, 2)])
      .mockResolvedValueOnce([]).mockResolvedValueOnce([row(local, 3)])
      .mockResolvedValueOnce([]).mockResolvedValueOnce([]).mockResolvedValueOnce([row(core, 4)]);
    const resolver = new PostgresRelationshipDefinitionResolver({ withTransaction: (fn: (tx: never) => Promise<unknown>) => fn({ query } as never) } as never);

    await expect(resolver.resolve(input)).resolves.toMatchObject({ definition: exact, source: { kind: 'namespace-exact', definitionVersion: 2, moduleId: 'demo' } });
    await expect(resolver.resolve({ ...input, predicate: 'unknown' })).resolves.toMatchObject({ definition: local, source: { kind: 'namespace-default', definitionVersion: 3 } });
    await expect(resolver.resolve({ ...input, predicate: 'missing' })).resolves.toMatchObject({ definition: core, source: { kind: 'core-default', definitionVersion: 4, moduleId: 'core' } });
  });

  it('uses a stable selector cache and refreshes only the invalidated namespace', async () => {
    const query = vi.fn().mockResolvedValueOnce([row(exact, 1)]).mockResolvedValueOnce([row({ ...exact, ownerModuleVersion: '2.0.0' }, 2)]);
    const storage = { withTransaction: vi.fn((fn: (tx: never) => Promise<unknown>) => fn({ query } as never)) };
    const resolver = new PostgresRelationshipDefinitionResolver(storage as never);
    await resolver.resolve(input); await resolver.resolve({ ...input, operation: 'validate' });
    expect(storage.withTransaction).toHaveBeenCalledOnce();
    resolver.invalidate('other'); await resolver.resolve(input);
    expect(storage.withTransaction).toHaveBeenCalledOnce();
    resolver.invalidate('team');
    await expect(resolver.resolve(input)).resolves.toMatchObject({ source: { definitionVersion: 2, moduleVersion: '2.0.0' } });
    expect(storage.withTransaction).toHaveBeenCalledTimes(2);
  });

  it('fails closed on a malformed matching exact projection rather than falling back', async () => {
    const query = vi.fn().mockResolvedValue([row({ ...exact, predicate: 'not a predicate' })]);
    const resolver = new PostgresRelationshipDefinitionResolver({ withTransaction: (fn: (tx: never) => Promise<unknown>) => fn({ query } as never) } as never);
    await expect(resolver.resolve(input)).rejects.toBeInstanceOf(InvalidActiveRelationshipDefinitionError);
    expect(query).toHaveBeenCalledOnce();
  });
});