import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { EmbeddingModelInfo, EmbeddingProvider } from '../../src/core/contracts/EmbeddingProvider.js';
import type { VdbResolvedConfig } from '../../src/core/config/configTypes.js';
import { EmbeddingReconciliation } from '../../src/core/embeddings/EmbeddingReconciliation.js';
import { buildEmbeddingTextForWorker } from '../../src/core/embeddings/EmbeddingWorker.js';
import { embeddingTextHash } from '../../src/core/embeddings/EmbeddingIdentity.js';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.js';

const skip = process.env.SKIP_INTEGRATION_TESTS === '1';
const namespace = `b0030_reconcile_${Date.now()}_${process.pid}`;
const VECTOR = `[${Array.from({ length: 1536 }, (_, index) => index === 0 ? 1 : 0).join(',')}]`;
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

class StubEmbeddingProvider implements EmbeddingProvider {
  readonly providerName = 'test-provider';
  async modelInfo(): Promise<EmbeddingModelInfo> {
    return { provider: 'test-provider', model: 'test-model', dimensions: 1536, supportsBatch: false };
  }
  async embed() { throw new Error('not used by reconciliation'); }
}

interface Seed {
  id: string;
  logicalId: string;
  kind: 'user' | 'system' | 'internal' | 'imported';
  current?: boolean;
  status?: 'active' | 'deleted' | 'superseded' | 'draft';
  content?: string | null;
  state?: 'pending' | 'completed' | 'failed';
  vector?: boolean;
  identity?: 'complete' | 'missing' | 'stale';
  queue?: 'pending' | 'in_progress' | 'completed' | 'failed' | 'mismatch' | 'none';
  empty?: boolean;
}

const seeds: Seed[] = [
  { id: 'complete', logicalId: 'complete-logical', kind: 'user', state: 'completed', vector: true, identity: 'complete', queue: 'completed' },
  { id: 'missing-vector', logicalId: 'missing-vector-logical', kind: 'user', state: 'completed', vector: false, identity: 'complete', queue: 'completed' },
  { id: 'missing-identity', logicalId: 'missing-identity-logical', kind: 'user', state: 'completed', vector: true, identity: 'missing', queue: 'completed' },
  { id: 'stale-identity', logicalId: 'stale-identity-logical', kind: 'user', state: 'completed', vector: true, identity: 'stale', queue: 'completed' },
  { id: 'failed-queue', logicalId: 'failed-queue-logical', kind: 'user', state: 'failed', queue: 'failed' },
  { id: 'failed-no-queue', logicalId: 'failed-no-queue-logical', kind: 'user', state: 'failed', queue: 'none' },
  { id: 'pending-no-queue', logicalId: 'pending-no-queue-logical', kind: 'user', state: 'pending', queue: 'none' },
  { id: 'queue-mismatch', logicalId: 'queue-mismatch-logical', kind: 'user', state: 'failed', queue: 'mismatch' },
  { id: 'stale-lease', logicalId: 'stale-lease-logical', kind: 'user', state: 'pending', queue: 'in_progress' },
  { id: 'excluded-system', logicalId: 'excluded-system-logical', kind: 'system', state: 'pending', queue: 'none' },
  { id: 'empty', logicalId: 'empty-logical', kind: 'user', state: 'pending', queue: 'none', empty: true },
  { id: 'historical', logicalId: 'historical-logical', kind: 'user', current: false, state: 'pending', queue: 'none' },
];

function workerText(seed: Seed): string {
  return buildEmbeddingTextForWorker({
    namespace,
    logical_id: seed.logicalId,
    record_kind: seed.kind,
    title: null,
    summary: null,
    content: seed.empty ? null : seed.content ?? `content-${seed.id}`,
    payload: null,
    tags: [],
  });
}

async function seedOne(storage: PostgresStorageProvider, seed: Seed): Promise<void> {
  const current = seed.current !== false;
  const status = seed.status ?? 'active';
  await storage.execute(
    `INSERT INTO logical_records (logical_id, namespace, logical_type, record_kind, current_record_id, latest_version, created_at, created_by, updated_at)
     VALUES ($1, $2, 'note', $3, $4, 1, NOW(), 'b0030-test', NOW())`,
    [seed.logicalId, namespace, seed.kind, seed.id],
  );
  const text = workerText(seed);
  const complete = seed.identity === 'complete';
  const stale = seed.identity === 'stale';
  const identityHash = complete ? embeddingTextHash(text) : stale ? embeddingTextHash('old text') : null;
  await storage.execute(
    `INSERT INTO record_versions
       (record_id, logical_id, namespace, logical_type, record_kind, version, is_current, status,
        title, summary, content, payload, metadata, tags, evidence_mode,
        embedding, embedding_text, embedding_text_hash, embedding_provider, embedding_model,
        embedding_dimensions, embedding_state, embedded_at, created_at, created_by)
     VALUES ($1, $2, $3, 'note', $4, 1, $5, $6, NULL, NULL, $7, NULL, '{}'::jsonb, ARRAY[]::text[],
             'none-explicit', $8::vector, $9, $10, $11, $12, $13, $14, NOW(), NOW(), 'b0030-test')`,
    [
      seed.id, seed.logicalId, namespace, seed.kind, current, status,
      seed.empty ? null : seed.content ?? `content-${seed.id}`,
      seed.vector ? VECTOR : null,
      seed.vector ? text : null,
      identityHash,
      complete || stale ? 'test-provider' : null,
      stale ? 'old-model' : complete ? 'test-model' : null,
      complete || stale ? 1536 : null,
      seed.state ?? 'pending',
    ],
  );
  if (seed.queue && seed.queue !== 'none') {
    const queueNamespace = seed.queue === 'mismatch' ? `${namespace}-wrong` : namespace;
    const claimed = seed.queue === 'in_progress';
    await storage.execute(
      `INSERT INTO embedding_queue (record_id, namespace, logical_id, status, claimed_by, claimed_at, completed_at)
       VALUES ($1, $2, $3, $4, $5, ${claimed ? "NOW() - INTERVAL '10 minutes'" : 'NULL'}, ${seed.queue === 'completed' ? 'NOW()' : 'NULL'})`,
      [seed.id, queueNamespace, seed.queue === 'mismatch' ? `${seed.logicalId}-wrong` : seed.logicalId, seed.queue === 'mismatch' ? 'pending' : seed.queue, claimed ? 'stale-worker' : null],
    );
  }
}

async function clear(storage: PostgresStorageProvider): Promise<void> {
  await storage.execute('DELETE FROM embedding_queue WHERE namespace = $1 OR namespace = $2', [namespace, `${namespace}-wrong`]);
  await storage.execute('DELETE FROM record_versions WHERE namespace = $1', [namespace]);
  await storage.execute('DELETE FROM logical_records WHERE namespace = $1', [namespace]);
}

(skip ? describe.skip : describe)('B0030 embedding reconciliation PostgreSQL owner', () => {
  let storage: PostgresStorageProvider;
  const provider = new StubEmbeddingProvider();

  beforeAll(async () => {
    storage = new PostgresStorageProvider(config);
    await storage.migrate();
    await storage.execute('INSERT INTO namespaces (name) VALUES ($1) ON CONFLICT (name) DO NOTHING', [namespace]);
  });

  beforeEach(async () => {
    await clear(storage);
    for (const seed of seeds) await seedOne(storage, seed);
  });

  afterAll(async () => {
    await clear(storage);
    await storage.execute('DELETE FROM namespaces WHERE name = $1', [namespace]);
    expect(await storage.query('SELECT name FROM namespaces WHERE name = $1', [namespace])).toEqual([]);
    await storage.close();
  });

  it('proves dry-run classification, default-policy repair, prior retention, and idempotency', async () => {
    const reconciliation = new EmbeddingReconciliation({ storage, embeddings: provider });
    const before = await storage.query<{ record_id: string; embedding: string | null; queue_status: string | null }>(
      `SELECT rv.record_id, rv.embedding::text AS embedding, q.status AS queue_status
         FROM record_versions rv LEFT JOIN embedding_queue q ON q.record_id = rv.record_id
        WHERE rv.namespace = $1 ORDER BY rv.record_id`, [namespace],
    );
    const dry = await reconciliation.reconcile({ namespaces: [namespace], dryRun: true });
    expect(dry.dryRun).toBe(true);
    expect(dry.categories).toMatchObject({
      complete: 1,
      'missing-vector': 1,
      'missing-identity': 1,
      'stale-identity': 1,
      'failed-with-queue': 1,
      'failed-without-queue': 1,
      'pending-without-queue': 1,
      'queue-record-mismatch': 1,
      'stale-lease': 1,
      'excluded-by-policy': 1,
      'empty-record': 1,
    });
    expect(dry.scanned).toBe(11);
    expect(await storage.query<{ record_id: string; embedding: string | null; queue_status: string | null }>(
      `SELECT rv.record_id, rv.embedding::text AS embedding, q.status AS queue_status
         FROM record_versions rv LEFT JOIN embedding_queue q ON q.record_id = rv.record_id
        WHERE rv.namespace = $1 ORDER BY rv.record_id`, [namespace],
    )).toEqual(before);

    const repaired = await reconciliation.reconcile({ namespaces: [namespace] });
    expect(repaired.requeued).toBe(8);
    const repairedRows = await storage.query<{ record_id: string; embedding: string | null; prior_embedding: string | null; embedding_state: string; queue_status: string | null; queue_namespace: string; queue_logical_id: string }>(
      `SELECT rv.record_id, rv.embedding::text AS embedding, rv.prior_embedding::text AS prior_embedding,
              rv.embedding_state, q.status AS queue_status, q.namespace AS queue_namespace, q.logical_id AS queue_logical_id
         FROM record_versions rv LEFT JOIN embedding_queue q ON q.record_id = rv.record_id
        WHERE rv.namespace = $1 ORDER BY rv.record_id`, [namespace],
    );
    const repairedIds = new Set(repaired.findings.filter((finding) => finding.repaired).map((finding) => finding.recordId));
    for (const row of repairedRows.filter((candidate) => repairedIds.has(candidate.record_id))) {
      expect(row.embedding_state).toBe('pending');
      expect(row.queue_status).toBe('pending');
    }
    expect(repairedRows.find((row) => row.record_id === 'missing-identity')?.prior_embedding).not.toBeNull();
    expect(repairedRows.find((row) => row.record_id === 'queue-mismatch')).toMatchObject({ queue_namespace: namespace, queue_logical_id: 'queue-mismatch-logical' });
    expect(repairedRows.find((row) => row.record_id === 'excluded-system')?.queue_status).toBeNull();
    expect(repairedRows.find((row) => row.record_id === 'historical')).toMatchObject({ embedding_state: 'pending', queue_status: null });

    const second = await reconciliation.reconcile({ namespaces: [namespace] });
    expect(second.requeued).toBe(0);
    expect(await storage.query<{ record_id: string; count: number }>(
      'SELECT record_id, COUNT(*)::int AS count FROM embedding_queue WHERE record_id IN (SELECT record_id FROM record_versions WHERE namespace = $1) GROUP BY record_id HAVING COUNT(*) > 1', [namespace],
    )).toEqual([]);
  });

  it('repairs excluded system records and historical versions only under explicit scope', async () => {
    const reconciliation = new EmbeddingReconciliation({ storage, embeddings: provider });
    const result = await reconciliation.reconcile({ namespaces: [namespace], allRecords: true, allRecordVersions: true });
    expect(result.allRecords).toBe(true);
    expect(result.allRecordVersions).toBe(true);
    expect(result.findings.some((finding) => finding.recordId === 'excluded-system' && finding.repaired)).toBe(true);
    expect(result.findings.some((finding) => finding.recordId === 'historical' && finding.repaired)).toBe(true);
    expect(await storage.query('SELECT record_id FROM embedding_queue WHERE record_id IN ($1, $2)', ['excluded-system', 'historical'])).toHaveLength(2);
  });
});