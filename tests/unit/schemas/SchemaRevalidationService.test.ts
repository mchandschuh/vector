import { describe, expect, it, vi } from 'vitest';
import { SchemaCompatibilityError, SchemaRevalidationService } from '../../../src/core/schemas/SchemaRevalidationService.js';

const payload = { targetLogicalType: 'task', schemaFormat: 'json-schema' as const, schemaDialect: 'https://json-schema.org/draft/2020-12/schema', jsonSchema: { type: 'object', required: ['title'], properties: { title: { type: 'string' } } } };

describe('SchemaRevalidationService', () => {
  it('records a compatible report for governed current records before activation', async () => {
    const execute = vi.fn().mockResolvedValue(1);
    const query = vi.fn().mockResolvedValue([{ record_id: 'rec_task_1', logical_id: 'task-1', version: 2, title: 'Valid', summary: null, content: null, payload: {}, metadata: {}, tags: [] }]);
    const storage = { query, withTransaction: vi.fn(async (fn) => fn({ query, execute })) };
    const report = await new SchemaRevalidationService(storage as never).assertCompatible({ schemaLogicalId: 'schema_task', schemaRecordId: 'rec_schema_candidate', namespace: 'work', payload, reportedAt: '2026-07-31T12:00:00Z' });

    expect(report).toMatchObject({ scanned: 1, valid: 1, invalid: 0, outcome: 'compatible' });
    expect(execute).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO schema_revalidation_reports'), expect.arrayContaining(['compatible']));
  });

  it('persists quarantined findings then rejects incompatible activation without mutating records', async () => {
    const execute = vi.fn().mockResolvedValue(1);
    const query = vi.fn().mockResolvedValue([{ record_id: 'rec_task_1', logical_id: 'task-1', version: 2, title: 42, summary: null, content: null, payload: {}, metadata: {}, tags: [] }]);
    const storage = { query, withTransaction: vi.fn(async (fn) => fn({ query, execute })) };
    const failure = new SchemaRevalidationService(storage as never).assertCompatible({ schemaLogicalId: 'schema_task', schemaRecordId: 'rec_schema_candidate', namespace: 'work', payload, reportedAt: '2026-07-31T12:00:00Z' });

    await expect(failure).rejects.toMatchObject({ report: { outcome: 'incompatible', invalid: 1, findings: [expect.objectContaining({ recordId: 'rec_task_1' })] } } satisfies Partial<SchemaCompatibilityError>);
    expect(execute).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO schema_revalidation_reports'), expect.arrayContaining(['incompatible']));
    expect(execute).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO schema_revalidation_findings'), expect.arrayContaining(['rec_task_1']));
    expect(storage.withTransaction).toHaveBeenCalledOnce();
  });

  it('retains incompatible quarantine evidence when an explicit installation plan authorizes activation', async () => {
    const execute = vi.fn().mockResolvedValue(1);
    const query = vi.fn().mockResolvedValue([{ record_id: 'rec_task_1', logical_id: 'task-1', version: 1, title: null, summary: null, content: null, payload: {}, metadata: {}, tags: [] }]);
    const storage = { query, withTransaction: vi.fn(async (fn) => fn({ query, execute })) };
    await expect(new SchemaRevalidationService(storage as never).assertCompatible({ schemaLogicalId: 'schema_task', namespace: 'work', payload, reportedAt: '2026-07-31T12:00:00Z', allowIncompatibleWithPlan: true })).resolves.toMatchObject({ outcome: 'incompatible', invalid: 1 });
    expect(execute).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO schema_revalidation_findings'), expect.arrayContaining(['rec_task_1']));
  });
});