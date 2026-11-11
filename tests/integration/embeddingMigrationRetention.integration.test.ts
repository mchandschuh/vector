import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { EmbeddingWorker } from '../../src/core/embeddings/EmbeddingWorker.js';
import type { VdbResolvedConfig } from '../../src/core/config/configTypes.js';
import { EmbeddingRequeue } from '../../src/core/embeddings/EmbeddingRequeue.js';
import { embeddingsMigrationFinalizeCommand } from '../../src/commands/embeddings-migration-finalize.command.js';
import { PostgresSearchProvider } from '../../src/core/search/PostgresSearchProvider.js';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.js';

const skip = process.env.SKIP_INTEGRATION_TESTS === '1';
const namespace = `embedding-migration-${Date.now()}_${process.pid}`;
const recordId = `${namespace}-record-v1`;
const config: VdbResolvedConfig = { provider: 'postgresql', database: { host: process.env.VDB_DB_HOST || 'localhost', port: Number(process.env.VDB_DB_PORT || 5432), database: process.env.VDB_DB_NAME || 'vdb_test', user: process.env.VDB_DB_USER || 'postgres', password: process.env.VDB_DB_PASSWORD || '', ssl: process.env.VDB_DB_SSL === 'true' }, embedding: { provider: 'openrouter', model: 'test', apiKey: 'test', dimensions: 1536 }, logging: { level: 'info', format: 'text' }, resolvedAt: new Date() };
const vector = (index: number) => Array.from({ length: 1536 }, (_, current) => current === index ? 1 : 0);

(skip ? describe.skip : describe)('embedding migration prior-vector continuity (P5B-10)', () => {
  let storage: PostgresStorageProvider;
  async function clear() { await storage.execute('DELETE FROM embedding_queue WHERE namespace = $1', [namespace]); await storage.execute('DELETE FROM record_versions WHERE namespace = $1', [namespace]); await storage.execute('DELETE FROM logical_records WHERE namespace = $1', [namespace]); }
  beforeAll(async () => { storage = new PostgresStorageProvider(config); await storage.migrate(); await storage.execute('INSERT INTO namespaces (name) VALUES ($1)', [namespace]); });
  afterAll(async () => { await clear(); await storage.execute('DELETE FROM namespaces WHERE name = $1', [namespace]); expect(await storage.query('SELECT name FROM namespaces WHERE name = $1', [namespace])).toEqual([]); await storage.close(); });
  beforeEach(async () => {
    await clear();
    await storage.execute(`INSERT INTO logical_records (logical_id, namespace, logical_type, record_kind, current_record_id, latest_version, created_at, created_by, updated_at) VALUES ('record',$1,'note','user',$2,1,NOW(),'test',NOW())`, [namespace, recordId]);
    await storage.execute(`INSERT INTO record_versions (record_id, logical_id, namespace, logical_type, record_kind, version, is_current, status, metadata, tags, evidence_mode, embedding, embedding_text, embedding_text_hash, embedding_provider, embedding_model, embedding_dimensions, embedding_state, embedded_at, created_at, created_by) VALUES ($2,'record',$1,'note','user',1,true,'active','{}','{}','none-explicit',$3::vector,'old text','sha256:old','old-provider','old-model',1536,'completed',NOW(),NOW(),'test')`, [namespace, recordId, `[${vector(0).join(',')}]`]);
    await storage.execute(`INSERT INTO embedding_queue (record_id, namespace, logical_id, status, completed_at) VALUES ($1,$2,'record','completed',NOW())`, [recordId, namespace]);
  });

  it('keeps search available through the retained old vector until the worker commits its replacement', async () => {
    await new EmbeddingRequeue({ storage }).requeueAllEligible({ namespaces: [namespace] });
    const during = await storage.query<{ embedding: string | null; prior_embedding: string | null; embedding_state: string; status: string }>(`SELECT rv.embedding::text AS embedding, rv.prior_embedding::text AS prior_embedding, rv.embedding_state, q.status FROM record_versions rv JOIN embedding_queue q ON q.record_id = rv.record_id WHERE rv.record_id = $1`, [recordId]);
    expect(during, 'read after migration requeue').toEqual([expect.objectContaining({ embedding: null, prior_embedding: '[1,0,0,0' + ',0'.repeat(1532) + ']', embedding_state: 'pending', status: 'pending' })]);
    expect(await new PostgresSearchProvider(storage).vectorSearch({ query: vector(0), namespace }), 'search while replacement is pending uses prior vector').toEqual([expect.objectContaining({ recordId })]);

    const worker = new EmbeddingWorker({ storage, embeddings: { modelInfo: async () => ({ provider: 'new-provider', model: 'new-model', supportsBatch: false }), embed: async () => ({ vector: vector(1), provider: 'new-provider', model: 'new-model', dimensions: 1536, embeddedAt: '2026-09-14T00:00:00.000Z' }) }, workerId: 'migration-worker' });
    const [claimed] = await worker.claimBatch({ namespaces: [namespace], limit: 1, workerId: 'migration-worker' });
    await worker.markComplete({ workerId: 'migration-worker', row: claimed!, result: { vector: vector(1), provider: 'new-provider', model: 'new-model', dimensions: 1536, embeddedAt: '2026-09-14T00:00:00.000Z' }, text: 'new text' });
    expect(await storage.query<{ embedding: string | null; prior_embedding: string | null; embedding_model: string; embedding_state: string }>('SELECT embedding::text AS embedding, prior_embedding::text AS prior_embedding, embedding_model, embedding_state FROM record_versions WHERE record_id = $1', [recordId]), 'read after replacement completion retains old/new comparison vectors').toEqual([expect.objectContaining({ embedding: '[0,1,0,0' + ',0'.repeat(1532) + ']', prior_embedding: '[1,0,0,0' + ',0'.repeat(1532) + ']', embedding_model: 'new-model', embedding_state: 'completed' })]);
    const search = new PostgresSearchProvider(storage);
    expect(await search.vectorSearch({ query: vector(0), namespace, vectorSource: 'prior' }), 'prior comparison search remains available after replacement').toEqual([expect.objectContaining({ recordId })]);
    expect(await search.vectorSearch({ query: vector(1), namespace, vectorSource: 'current' }), 'current comparison search uses replacement vector').toEqual([expect.objectContaining({ recordId })]);
    await embeddingsMigrationFinalizeCommand.run({ namespaces: [namespace] }, { dryRun: false, storage } as never);
    expect(await storage.query('SELECT record_id FROM record_versions WHERE record_id = $1 AND prior_embedding IS NOT NULL', [recordId]), 'read after explicit finalization').toEqual([]);
    expect(await search.vectorSearch({ query: vector(0), namespace, vectorSource: 'prior' }), 'prior source unavailable after explicit finalization').toEqual([]);
  });
});