import { describe, expect, it } from 'vitest';
import { RelationshipDefinitionService } from '../../../src/core/relationships/relationshipDefinitionService.js';
import type { StorageProvider } from '../../../src/core/contracts/StorageProvider.js';
import { TemporalLifecycleUnavailableError, TemporalNeverCarryError } from '../../../src/core/temporal/TemporalLifecycleService.js';

describe('RelationshipDefinitionService temporal admission', () => {
  it('rejects temporal successor installation before opening a legacy transaction', async () => {
    let transactions = 0;
    const storage = { withTransaction: async () => { transactions += 1; throw new Error('unreachable'); } } as unknown as StorageProvider;
    const service = new RelationshipDefinitionService(storage, { generateRecordId: () => 'definition-v1' }, { now: () => '2026-08-04T20:00:00.000Z' });
    const input = { namespace: 'work', installedBy: 'test', definition: { logicalId: 'definition', predicate: 'supports', category: 'logical' as const, ownerModuleId: 'demo', ownerModuleVersion: '1', storageMode: 'direct' as const } };
    await expect(service.install({ ...input, temporalTransition: { route: 'relationship-definition-successor', kind: 'automatic-carry', carryPolicy: 'always' } })).rejects.toThrow(TemporalLifecycleUnavailableError);
    await expect(service.install({ ...input, temporalTransition: { route: 'relationship-definition-successor', kind: 'automatic-carry', carryPolicy: 'never' } })).rejects.toThrow(TemporalNeverCarryError);
    expect(transactions).toBe(0);
  });
});