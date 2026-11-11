import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import type { VdbResolvedConfig } from '../../src/core/config/configTypes.js';
import { DefaultIdGenerator } from '../../src/core/ids/DefaultIdGenerator.js';
import { RetrievalEvaluationService, type RetrievalEvaluationInput } from '../../src/core/retrieval/RetrievalEvaluationService.js';
import { RecordService } from '../../src/core/storage/RecordService.js';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.js';

const skip = process.env.SKIP_INTEGRATION_TESTS === '1'; const namespace = `retrieval-evaluation-${Date.now()}_${process.pid}`;
const config: VdbResolvedConfig = { provider: 'postgresql', database: { host: process.env.VDB_DB_HOST || 'localhost', port: Number(process.env.VDB_DB_PORT || 5432), database: process.env.VDB_DB_NAME || 'vdb_test', user: process.env.VDB_DB_USER || 'postgres', password: process.env.VDB_DB_PASSWORD || '', ssl: process.env.VDB_DB_SSL === 'true' }, embedding: { provider: 'openrouter', model: 'test', apiKey: 'test', dimensions: 1536 }, logging: { level: 'info', format: 'text' }, resolvedAt: new Date() };
(skip ? describe.skip : describe)('retrieval evaluation persistence (P5B-11)', () => {
  let storage: PostgresStorageProvider;
  beforeAll(async () => { storage = new PostgresStorageProvider(config); await storage.migrate(); await storage.execute('INSERT INTO namespaces (name) VALUES ($1)', [namespace]); });
  afterAll(async () => { await storage.execute('DELETE FROM record_versions WHERE namespace = $1', [namespace]); await storage.execute('DELETE FROM logical_records WHERE namespace = $1', [namespace]); await storage.execute('DELETE FROM namespaces WHERE name = $1', [namespace]); expect(await storage.query('SELECT name FROM namespaces WHERE name = $1', [namespace])).toEqual([]); await storage.close(); });
  it('repeats fixed gold metrics and persists exact configuration', async () => {
    const fixture = JSON.parse(await readFile(new URL('../fixtures/retrieval/evaluation-gold.json', import.meta.url), 'utf8')) as Omit<RetrievalEvaluationInput, 'namespace'>;
    const service = new RetrievalEvaluationService(new RecordService(storage, new DefaultIdGenerator(), { now: () => '2026-09-14T00:00:00.000Z' }), new DefaultIdGenerator(), () => '2026-09-14T00:00:00.000Z');
    const first = await service.run({ ...fixture, namespace }); const second = await service.run({ ...fixture, namespace });
    expect(first.metrics).toEqual(second.metrics);
    const rows = await storage.query<{ payload: { configuration: unknown; metrics: unknown } }>('SELECT payload FROM record_versions WHERE record_id = $1', [first.record!.recordId]);
    expect(rows).toEqual([{ payload: expect.objectContaining({ configuration: fixture.configuration, metrics: first.metrics }) }]);
  });
});