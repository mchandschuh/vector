/**
 * Integration test for the P5A-08 JSONL import embedding
 * reconciliation.
 *
 * Proves that:
 *   T1 — A JSONL import whose declared
 *        `embedding_provider`/`embedding_model` match the currently
 *        configured embedding provider/model does NOT enqueue a
 *        `embedding_queue` row for the imported record (the imported
 *        `embedding_state` is trusted as final). The named
 *        read-after-run assertion verifies `SELECT * FROM
 *        embedding_queue WHERE record_id = $1` returns zero rows.
 *   T2 — A JSONL import whose declared
 *        `embedding_provider`/`embedding_model` either (a) mismatch
 *        the current provider/model or (b) are absent (`null`) does
 *        enqueue a `embedding_queue` row (P5-D1 reconciliation), and
 *        the import itself completes without blocking on the enqueue
 *        decision. Two sub-cases are exercised: T2a `user`-kind with
 *        a mismatched model; T2b `imported`-kind with `null`/`null`
 *        declared. The named read-after-run assertion verifies
 *        `SELECT * FROM embedding_queue WHERE record_id = $1` returns
 *        exactly one row per sub-case with `status='pending'`.
 *
 * Requires a running PostgreSQL with the Vector migrations up to date
 * (including `034_embedding_queue.sql`). Skipped when
 * `SKIP_INTEGRATION_TESTS=1`.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import type { VdbResolvedConfig } from '../../src/core/config/configTypes.js';
import type {
  EmbeddingModelInfo,
  EmbeddingProvider,
  EmbeddingRequest,
  EmbeddingResult,
} from '../../src/core/contracts/EmbeddingProvider.js';
import { JsonlTransferService } from '../../src/core/storage/JsonlTransferService.js';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.js';

const skip = process.env.SKIP_INTEGRATION_TESTS === '1';
const config: VdbResolvedConfig = {
  provider: 'postgresql',
  database: {
    host: process.env.VDB_DB_HOST || 'localhost',
    port: Number(process.env.VDB_DB_PORT || 5432),
    database: process.env.VDB_DB_NAME || 'vdb_test',
    user: process.env.VDB_DB_USER || 'postgres',
    password: process.env.VDB_DB_PASSWORD || '',
    ssl: process.env.VDB_DB_SSL === 'true',
  },
  embedding: { provider: 'openrouter', model: 'test', apiKey: 'test', dimensions: 1536 },
  logging: { level: 'info', format: 'text' },
  resolvedAt: new Date(),
};

/**
 * Programmable `EmbeddingProvider` whose `modelInfo()` returns the
 * (provider, model) pair set via `setModelInfo`. Defined inline for
 * zero coupling to other test files' helpers. `embed()` is unused
 * by the P5A-08 reconciliation step (the worker, not the import
 * path, performs embeddings).
 */
class ProgrammableEmbeddingProvider implements EmbeddingProvider {
  readonly providerName = 'programmable';
  private currentProvider = 'openrouter';
  private currentModel = 'text-embedding-3-small';

  setModelInfo(provider: string, model: string): void {
    this.currentProvider = provider;
    this.currentModel = model;
  }

  async modelInfo(): Promise<EmbeddingModelInfo> {
    return {
      provider: this.currentProvider,
      model: this.currentModel,
      dimensions: 4,
      supportsBatch: false,
    };
  }

  async embed(req: EmbeddingRequest): Promise<EmbeddingResult> {
    // Unused by P5A-08; returns a deterministic vector.
    return {
      vector: [0.1, 0.2, 0.3, 0.4],
      provider: this.currentProvider,
      model: this.currentModel,
      dimensions: 4,
      embeddedAt: new Date().toISOString(),
    };
  }
}

/**
 * Build a phase-2 JSONL document carrying a single record row with
 * the supplied embedding-related fields. The record uses a fixed
 * logical/record ID prefix so multiple test rows can coexist without
 * collision.
 */
function buildImportLines(
  namespace: string,
  recordId: string,
  logicalId: string,
  recordKind: 'user' | 'imported' | 'system' | 'internal',
  declaredProvider: string | null,
  declaredModel: string | null,
  declaredState: 'pending' | 'completed' | 'failed',
): readonly string[] {
  const header = JSON.stringify({
    kind: 'header',
    format: 'vector.phase2.jsonl',
    version: 2,
    namespace,
  });
  const record = JSON.stringify({
    kind: 'record',
    value: {
      record_id: recordId,
      logical_id: logicalId,
      namespace,
      logical_type: 'note',
      record_kind: recordKind,
      version: 1,
      is_current: true,
      status: 'active',
      title: 'P5A-08 reconciliation fixture',
      summary: null,
      content: 'matching content',
      payload: null,
      metadata: {},
      tags: [],
      schema_logical_id: null,
      schema_record_id: null,
      schema_version: null,
      schema_namespace: null,
      schema_resolution: 'none',
      previous_version_id: null,
      change_reason: null,
      evidence_mode: 'none-explicit',
      source: null,
      confidence: null,
      valid_from: null,
      valid_to: null,
      content_hash: null,
      embedding_text: null,
      embedding_text_hash: null,
      embedding_provider: declaredProvider,
      embedding_model: declaredModel,
      embedding_dimensions: declaredProvider !== null ? 4 : null,
      embedding_state: declaredState,
      embedded_at: declaredState === 'completed' ? '2026-01-01T00:00:00Z' : null,
      created_at: '2026-01-01T00:00:00Z',
      created_by: 'p5a08-test',
    },
  });
  return [header, record];
}

(skip ? describe.skip : describe)('JsonlTransferService P5A-08 reconciliation', () => {
  let storage: PostgresStorageProvider;
  const baseNs = `jsonl-imp-emb-${Date.now()}_${process.pid}`;
  const namespaceA = `${baseNs}-a`;
  const namespaceB = `${baseNs}-b`;
  const namespaceC = `${baseNs}-c`;

  beforeAll(async () => {
    storage = new PostgresStorageProvider(config);
    await storage.migrate();
    for (const ns of [namespaceA, namespaceB, namespaceC]) {
      await storage.execute('INSERT INTO namespaces (name) VALUES ($1) ON CONFLICT (name) DO NOTHING', [ns]);
    }
  });

  afterAll(async () => {
    if (storage) {
      for (const ns of [namespaceA, namespaceB, namespaceC]) {
        await storage.execute('DELETE FROM namespaces WHERE name = $1', [ns]);
      }
      await storage.close();
    }
  });

  beforeEach(async () => {
    for (const ns of [namespaceA, namespaceB, namespaceC]) {
      await storage.execute('DELETE FROM embedding_queue WHERE namespace = $1', [ns]);
      await storage.execute('DELETE FROM record_versions WHERE namespace = $1', [ns]);
      await storage.execute('DELETE FROM logical_records WHERE namespace = $1', [ns]);
    }
  });

  it('T1: an imported row with a matching declared provider/model is not re-queued', async () => {
    const recordId = 'p5a08_t1_record';
    const logicalId = 'p5a08_t1_logical';
    const lines = buildImportLines(
      namespaceA,
      recordId,
      logicalId,
      'user',
      'openrouter',
      'text-embedding-3-small',
      'completed',
    );
    const embeddings = new ProgrammableEmbeddingProvider();
    embeddings.setModelInfo('openrouter', 'text-embedding-3-small');

    const service = new JsonlTransferService(storage, embeddings);
    const result = await service.import({ lines });

    expect(result.records).toBe(1);

    // Named read-after-run assertion (process/SKILL.md §3): the queue
    // must have zero rows for this record_id — the matching declared
    // provider/model was trusted.
    const rows = await storage.query<{ record_id: string }>(
      'SELECT record_id FROM embedding_queue WHERE record_id = $1',
      [recordId],
    );
    expect(rows).toHaveLength(0);

    // Sanity check: the record_versions row was imported with the
    // declared state carried through (the pass-through behavior
    // P5A-08 reconciles, not removes).
    const rvRows = await storage.query<{ embedding_state: string; embedding_provider: string }>(
      "SELECT embedding_state, embedding_provider FROM record_versions WHERE record_id = $1 AND logical_id = $2 AND namespace = $3",
      [recordId, logicalId, namespaceA],
    );
    expect(rvRows).toHaveLength(1);
    expect(rvRows[0]!.embedding_state).toBe('completed');
    expect(rvRows[0]!.embedding_provider).toBe('openrouter');
  });

  it('T2a: an imported user row with a mismatched declared model is enqueued, import non-blocking', async () => {
    const recordId = 'p5a08_t2a_record';
    const logicalId = 'p5a08_t2a_logical';
    const lines = buildImportLines(
      namespaceB,
      recordId,
      logicalId,
      'user',
      'openrouter',
      'text-embedding-3-small',
      'completed',
    );
    const embeddings = new ProgrammableEmbeddingProvider();
    embeddings.setModelInfo('openrouter', 'text-embedding-ada-002');

    const service = new JsonlTransferService(storage, embeddings);
    const result = await service.import({ lines });

    expect(result.records).toBe(1);

    // Named read-after-run assertion: exactly one queue row inserted,
    // status='pending', referencing the imported record.
    const rows = await storage.query<{ record_id: string; status: string; namespace: string; logical_id: string }>(
      'SELECT record_id, status, namespace, logical_id FROM embedding_queue WHERE record_id = $1',
      [recordId],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.status).toBe('pending');
    expect(rows[0]!.namespace).toBe(namespaceB);
    expect(rows[0]!.logical_id).toBe(logicalId);
  });

  it('T2b: an imported row with absent (null) declared provider/model is enqueued, import non-blocking', async () => {
    const recordId = 'p5a08_t2b_record';
    const logicalId = 'p5a08_t2b_logical';
    const lines = buildImportLines(
      namespaceC,
      recordId,
      logicalId,
      'imported',
      null,
      null,
      'completed',
    );
    const embeddings = new ProgrammableEmbeddingProvider();
    embeddings.setModelInfo('openrouter', 'text-embedding-3-small');

    const service = new JsonlTransferService(storage, embeddings);
    const result = await service.import({ lines });

    expect(result.records).toBe(1);

    // Named read-after-run assertion: exactly one queue row inserted
    // (absent declaration is a mismatch trigger per the step file).
    const rows = await storage.query<{ record_id: string; status: string; namespace: string; logical_id: string }>(
      'SELECT record_id, status, namespace, logical_id FROM embedding_queue WHERE record_id = $1',
      [recordId],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.status).toBe('pending');
    expect(rows[0]!.namespace).toBe(namespaceC);
    expect(rows[0]!.logical_id).toBe(logicalId);
  });
});
