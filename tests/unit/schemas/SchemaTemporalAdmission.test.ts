import { describe, expect, it } from 'vitest';
import { SchemaService } from '../../../src/core/schemas/SchemaService.js';
import { TemporalLifecycleUnavailableError, TemporalNeverCarryError } from '../../../src/core/temporal/TemporalLifecycleService.js';

describe('SchemaService temporal admission', () => {
  it('rejects temporal schema successors before namespace lookup or transaction', async () => {
    let queries = 0; let transactions = 0;
    const storage = { query: async () => { queries += 1; return []; }, withTransaction: async () => { transactions += 1; throw new Error('unreachable'); } } as any;
    const service = new SchemaService(storage, { generate: () => 'schema', generateRecordId: () => 'schema-v1' } as any, { now: () => '2026-08-04T20:00:00.000Z' });
    const input = { namespace: 'work', targetLogicalType: 'task', jsonSchema: { type: 'object' } };
    await expect(service.register({ ...input, temporalTransition: { route: 'schema-successor', kind: 'automatic-carry', carryPolicy: 'always' } })).rejects.toThrow(TemporalLifecycleUnavailableError);
    await expect(service.register({ ...input, temporalTransition: { route: 'schema-successor', kind: 'automatic-carry', carryPolicy: 'never' } })).rejects.toThrow(TemporalNeverCarryError);
    expect({ queries, transactions }).toEqual({ queries: 0, transactions: 0 });
  });
});