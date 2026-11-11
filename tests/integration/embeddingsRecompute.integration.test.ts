import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type {
  EmbeddingModelInfo,
  EmbeddingProvider,
  EmbeddingRequest,
  EmbeddingResult,
} from '../../src/core/contracts/EmbeddingProvider.js';
import type { VdbResolvedConfig } from '../../src/core/config/configTypes.js';
import type { VdbCommandContext } from '../../src/core/contracts/VdbCommandContext.js';
import { embeddingsRecomputeCommand } from '../../src/commands/embeddings-recompute.command.js';
import { buildEmbeddingTextForWorker } from '../../src/core/embeddings/EmbeddingWorker.js';
import { embeddingTextHash } from '../../src/core/embeddings/EmbeddingIdentity.js';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.js';

const skip = process.env.SKIP_INTEGRATION_TESTS === '1';
const targetNamespace = `b0030_recompute_${Date.now()}_${process.pid}`;
const otherNamespace = `${targetNamespace}_other`;
const vector = `[${Array.from({ length: 1536 }, (_, index) => index === 0 ? 1 : 0).join(',')}]`;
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
  embedding: { provider: 'test-provider', model: 'test-model', apiKey: 'test', dimensions: 1536 },
  logging: { level: 'info', format: 'text' },
  resolvedAt: new Date(),
  cwd: process.cwd(),
  modules: { trustedLocalRoots: [], allowPackageResolution: false, requiredIntegrity: true, installCandidates: [] },
};

class FakeEmbeddingProvider implements EmbeddingProvider {
  readonly providerName = 'test-provider';
  readonly failures = new Set<string>();

  async modelInfo(): Promise<EmbeddingModelInfo> {
    return { provider: 'test-provider', model: 'test-model', dimensions: 1536, supportsBatch: false };
  }

  async embed(request: EmbeddingRequest): Promise<EmbeddingResult> {
    const logicalId = request.input.match(/(?:^|\n)logical_id: ([^\n]+)/)?.[1];
    if (logicalId && this.failures.has(logicalId)) throw new Error('Authorization: Bearer fake-secret provider failed');
    return {
      vector: Array.from({ length: 1536 }, (_, index) => index === 0 ? 1 : 0),
      provider: 'test-provider',
      model: 'test-model',
      dimensions: 1536,
      embeddedAt: '2026-09-30T00:00:00.000Z',
    };
  }
}

interface Seed {
  readonly recordId: string;
  readonly logicalId: string;
  readonly namespace?: string;
  readonly kind?: 'user' | 'system' | 'internal' | 'imported';
  readonly current?: boolean;
  readonly state?: 'pending' | 'completed' | 'failed';
  readonly withVector?: boolean;
  readonly identity?: 'complete' | 'stale' | 'missing';
  readonly queue?: 'pending' | 'completed' | 'none';
}

const seeds: readonly Seed[] = [
  { recordId: 'recompute-stale', logicalId: 'recompute-stale-logical', state: 'completed', withVector: true, identity: 'stale', queue: 'completed' },
  { recordId: 'recompute-missing', logicalId: 'recompute-missing-logical', kind: 'imported', state: 'completed', withVector: false, identity: 'complete', queue: 'none' },
  { recordId: 'recompute-failed', logicalId: 'recompute-failed-logical', state: 'failed', withVector: false, identity: 'missing', queue: 'none' },
  { recordId: 'recompute-system', logicalId: 'recompute-system-logical', kind: 'system', state: 'pending', withVector: false, identity: 'missing', queue: 'none' },
  { recordId: 'recompute-history', logicalId: 'recompute-history-logical', current: false, state: 'pending', withVector: false, identity: 'missing', queue: 'none' },
  { recordId: 'recompute-other', logicalId: 'recompute-other-logical', namespace: otherNamespace, state: 'pending', withVector: false, identity: 'missing', queue: 'pending' },
];

function rowText(seed: Seed): string {
  return buildEmbeddingTextForWorker({
    namespace: seed.namespace ?? targetNamespace,
    logical_id: seed.logicalId,
    record_kind: seed.kind ?? 'user',
    title: null,
    summary: null,
    content: `content-${seed.recordId}`,
    payload: null,
    tags: [],
  });
}

async function seedOne(storage: PostgresStorageProvider, seed: Seed): Promise<void> {
  const namespace = seed.namespace ?? targetNamespace;
  const current = seed.current !== false;
  const kind = seed.kind ?? 'user';
  const complete = seed.identity === 'complete';
  const stale = seed.identity === 'stale';
  const text = rowText(seed);
  await storage.execute(
    `INSERT INTO logical_records (logical_id, namespace, logical_type, record_kind, current_record_id, latest_version, created_at, created_by, updated_at)
     VALUES ($1, $2, 'note', $3, $4, 1, NOW(), 'b0030-recompute', NOW())`,
    [seed.logicalId, namespace, kind, seed.recordId],
  );
  await storage.execute(
    `INSERT INTO record_versions
       (record_id, logical_id, namespace, logical_type, record_kind, version, is_current, status,
        title, summary, content, payload, metadata, tags, evidence_mode,
        embedding, embedding_text, embedding_text_hash, embedding_provider, embedding_model,
        embedding_dimensions, embedding_state, embedded_at, created_at, created_by)
     VALUES ($1, $2, $3, 'note', $4, 1, $5, 'active', NULL, NULL, $6, NULL, '{}'::jsonb, ARRAY[]::text[],
             'none-explicit', $7::vector, $8, $9, $10, $11, $12, $13, NOW(), NOW(), 'b0030-recompute')`,
    [
      seed.recordId, seed.logicalId, namespace, kind, current, `content-${seed.recordId}`,
      seed.withVector ? vector : null,
      seed.withVector ? text : null,
      complete ? embeddingTextHash(text) : stale ? embeddingTextHash('old text') : null,
      complete || stale ? 'test-provider' : null,
      stale ? 'old-model' : complete ? 'test-model' : null,
      complete || stale ? 1536 : null,
      seed.state ?? 'pending',
    ],
  );
  if (seed.queue && seed.queue !== 'none') {
    await storage.execute(
      `INSERT INTO embedding_queue (record_id, namespace, logical_id, status, completed_at)
       VALUES ($1, $2, $3, $4, ${seed.queue === 'completed' ? 'NOW()' : 'NULL'})`,
      [seed.recordId, namespace, seed.logicalId, seed.queue],
    );
  }
}

async function clear(storage: PostgresStorageProvider): Promise<void> {
  await storage.execute('DELETE FROM embedding_queue WHERE namespace = ANY($1::text[])', [[targetNamespace, otherNamespace]]);
  await storage.execute('DELETE FROM record_versions WHERE namespace = ANY($1::text[])', [[targetNamespace, otherNamespace]]);
  await storage.execute('DELETE FROM logical_records WHERE namespace = ANY($1::text[])', [[targetNamespace, otherNamespace]]);
}

function commandContext(storage: PostgresStorageProvider, embeddings: FakeEmbeddingProvider, dryRun: boolean): VdbCommandContext {
  return { storage, embeddings, dryRun } as unknown as VdbCommandContext;
}

(skip ? describe.skip : describe)('B0030 embeddings recompute PostgreSQL owner', () => {
  let storage: PostgresStorageProvider;
  let embeddings: FakeEmbeddingProvider;

  beforeAll(async () => {
    storage = new PostgresStorageProvider(config);
    await storage.migrate();
    await storage.execute('INSERT INTO namespaces (name) VALUES ($1), ($2) ON CONFLICT (name) DO NOTHING', [targetNamespace, otherNamespace]);
  });

  beforeEach(async () => {
    await clear(storage);
    embeddings = new FakeEmbeddingProvider();
    for (const seed of seeds) await seedOne(storage, seed);
  });

  afterAll(async () => {
    await clear(storage);
    await storage.execute('DELETE FROM namespaces WHERE name = ANY($1::text[])', [[targetNamespace, otherNamespace]]);
    expect(await storage.query('SELECT name FROM namespaces WHERE name = ANY($1::text[])', [[targetNamespace, otherNamespace]])).toEqual([]);
    await storage.close();
  });

  it('proves dry-run no mutation and real completion counts with prior-vector retention', async () => {
    const context = commandContext(storage, embeddings, true);
    const before = await storage.query(`SELECT rv.record_id, rv.embedding_state, rv.embedding::text AS embedding, q.status AS queue_status
      FROM record_versions rv LEFT JOIN embedding_queue q ON q.record_id = rv.record_id WHERE rv.namespace = $1 ORDER BY rv.record_id`, [targetNamespace]);
    const dry = await embeddingsRecomputeCommand.run({ namespaces: [targetNamespace] }, context);
    expect(dry).toMatchObject({ dryRun: true, candidates: 3, requeued: 0, processed: 0, completed: 0, remaining: 3, excluded: 1 });
    expect(await storage.query(`SELECT rv.record_id, rv.embedding_state, rv.embedding::text AS embedding, q.status AS queue_status
      FROM record_versions rv LEFT JOIN embedding_queue q ON q.record_id = rv.record_id WHERE rv.namespace = $1 ORDER BY rv.record_id`, [targetNamespace])).toEqual(before);

    const result = await embeddingsRecomputeCommand.run({ namespaces: [targetNamespace], batchSize: 2, claimLimit: 2 }, commandContext(storage, embeddings, false));
    expect(result).toMatchObject({ dryRun: false, candidates: 3, requeued: 3, processed: 3, completed: 3, retryQueued: 0, failed: 0, excluded: 1, remaining: 0 });
    expect(embeddingsRecomputeCommand.exitCode?.({}, result)).toBeUndefined();
    expect(await storage.query<{ embedding_state: string; queue_status: string }>(
      `SELECT rv.embedding_state, q.status AS queue_status FROM record_versions rv JOIN embedding_queue q ON q.record_id = rv.record_id
       WHERE rv.record_id IN ('recompute-stale', 'recompute-missing', 'recompute-failed') ORDER BY rv.record_id`,
    )).toEqual([
      { embedding_state: 'completed', queue_status: 'completed' },
      { embedding_state: 'completed', queue_status: 'completed' },
      { embedding_state: 'completed', queue_status: 'completed' },
    ]);
    expect(await storage.query<{ prior_embedding: string | null; prior_embedding_model: string | null }>(
      `SELECT prior_embedding::text AS prior_embedding, prior_embedding_model FROM record_versions WHERE record_id = 'recompute-stale'`,
    )).toEqual([{ prior_embedding: expect.stringContaining('[1,0,0'), prior_embedding_model: 'old-model' }]);
    expect(await storage.query<{ status: string }>('SELECT status FROM embedding_queue WHERE record_id = $1', ['recompute-other'])).toEqual([{ status: 'pending' }]);
  });

  it('requires explicit all-record and all-version scope and returns non-zero for incomplete provider work', async () => {
    const context = commandContext(storage, embeddings, false);
    const defaultResult = await embeddingsRecomputeCommand.run({ namespaces: [targetNamespace] }, context);
    expect(defaultResult.categories['excluded-by-policy']).toBe(1);
    expect(defaultResult.remaining).toBe(0);
    expect(await storage.query('SELECT record_id FROM embedding_queue WHERE record_id = $1', ['recompute-system'])).toEqual([]);
    expect(await storage.query('SELECT record_id FROM embedding_queue WHERE record_id = $1', ['recompute-history'])).toEqual([]);

    await clear(storage);
    for (const seed of seeds) await seedOne(storage, seed);
    const scoped = await embeddingsRecomputeCommand.run({ namespaces: [targetNamespace], allRecords: true, allRecordVersions: true }, context);
    expect(scoped).toMatchObject({ candidates: 5, requeued: 5, processed: 5, completed: 5, remaining: 0, excluded: 0 });
    expect(await storage.query('SELECT record_id FROM embedding_queue WHERE record_id IN ($1, $2) ORDER BY record_id', ['recompute-history', 'recompute-system'])).toHaveLength(2);

    await clear(storage);
    for (const seed of seeds) await seedOne(storage, seed);
    embeddings.failures.add('recompute-failed-logical');
    const failed = await embeddingsRecomputeCommand.run({ namespaces: [targetNamespace] }, context);
    expect(failed.retryQueued).toBe(1);
    expect(failed.failed).toBe(0);
    expect(failed.remaining).toBe(1);
    expect(embeddingsRecomputeCommand.exitCode?.({}, failed)).toBe(1);
    const queueFailure = await storage.query<{ status: string; last_error: string }>('SELECT status, last_error FROM embedding_queue WHERE record_id = $1', ['recompute-failed']);
    expect(queueFailure[0]?.status).toBe('pending');
    expect(queueFailure[0]?.last_error).not.toContain('fake-secret');
  });
});