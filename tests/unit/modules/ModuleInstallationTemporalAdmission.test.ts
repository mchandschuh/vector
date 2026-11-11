import { describe, expect, it } from 'vitest';
import { PostgresModuleInstallationService } from '../../../src/core/modules/PostgresModuleInstallationService.js';
import { TemporalLifecycleUnavailableError, TemporalNeverCarryError } from '../../../src/core/temporal/TemporalLifecycleService.js';

describe('PostgresModuleInstallationService temporal admission', () => {
  it('rejects temporal module/schema successors before resolving a module or opening storage', async () => {
    let transactions = 0; let lookups = 0;
    const storage = { withTransaction: async () => { transactions += 1; throw new Error('unreachable'); } } as any;
    const registry = { get: () => { lookups += 1; return undefined; } } as any;
    const service = new PostgresModuleInstallationService(storage, registry, {} as any, {} as any);
    const input = { namespace: 'work', moduleId: 'demo' };
    await expect(service.install({ ...input, temporalTransition: { route: 'module-schema-successor', kind: 'automatic-carry', carryPolicy: 'always' } })).rejects.toThrow(TemporalLifecycleUnavailableError);
    await expect(service.install({ ...input, temporalTransition: { route: 'module-schema-successor', kind: 'automatic-carry', carryPolicy: 'never' } })).rejects.toThrow(TemporalNeverCarryError);
    expect({ transactions, lookups }).toEqual({ transactions: 0, lookups: 0 });
  });
});