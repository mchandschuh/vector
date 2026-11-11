import { describe, expect, it, vi } from 'vitest';
import { PostgresActiveRelationshipDefinitionRepository } from '../../../src/core/relationships/postgresRepositories.js';
import type { StorageProviderTx } from '../../../src/core/contracts/StorageProvider.js';

const definition = { logicalId: 'definition_demo', predicate: 'blocks', category: 'logical' as const, ownerModuleId: 'demo', ownerModuleVersion: '1.0.0' };

describe('PostgresActiveRelationshipDefinitionRepository', () => {
  it('maps exact projection reads with deterministic source provenance', async () => {
    const tx: StorageProviderTx = { execute: vi.fn(), query: vi.fn().mockResolvedValue([{ namespace: 'team', definition_logical_id: 'definition_demo', definition_record_id: 'rec_definition', definition_version: 2, module_id: 'demo', module_version: '1.0.0', policy: definition }]) };
    await expect(new PostgresActiveRelationshipDefinitionRepository(tx).findExact('team', 'blocks')).resolves.toMatchObject({ definitionRecordId: 'rec_definition', definitionVersion: 2, source: { kind: 'namespace-exact', moduleId: 'demo' } });
  });

  it('locks the caller transaction selector and replaces its projection with serialized policy', async () => {
    const tx: StorageProviderTx = { execute: vi.fn().mockResolvedValue(1), query: vi.fn().mockResolvedValue([{ definition_logical_id: 'definition_demo', module_id: 'demo', module_version: '1.0.0' }]) };
    const repository = new PostgresActiveRelationshipDefinitionRepository(tx);
    await expect(repository.lockSelectorOwner('team', definition)).resolves.toEqual({ logicalId: 'definition_demo', moduleId: 'demo', moduleVersion: '1.0.0' });
    await repository.replace({ namespace: 'team', definition, recordId: 'rec_definition', version: 2, watermark: '2026-01-01T00:00:00.000Z' });
    expect(tx.query).toHaveBeenNthCalledWith(1, expect.stringContaining('pg_advisory_xact_lock'), ['relationship-definition:team:predicate:blocks']);
    expect(tx.execute).toHaveBeenNthCalledWith(1, expect.stringContaining('DELETE FROM active_relationship_definitions'), expect.any(Array));
    expect(tx.execute).toHaveBeenNthCalledWith(2, expect.stringContaining('INSERT INTO active_relationship_definitions'), expect.arrayContaining([JSON.stringify(definition)]));
  });
});