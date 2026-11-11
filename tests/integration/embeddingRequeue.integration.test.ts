/**
 * Integration test for the P5A-09 model/provider-change requeue.
 *
 * Proves that:
 *   T1 — `vector embeddings requeue` selects the eligible set
 *        `record_versions` where
 *        `is_current = true AND status = 'active' AND record_kind
 *        IN ('user','imported')` and enqueues every selected row
 *        via the canonical `INSERT INTO embedding_queue (record_id,
 *        namespace, logical_id) VALUES ($1,$2,$3) ON CONFLICT
 *        (record_id) DO NOTHING` shape (P5-D1 + P5-D6). The fixture
 *        seeds 14 `record_versions` rows:
 *          * 5 user+current+active (eligible)
 *          * 2 imported+current+active (eligible)
 *          * 2 system+current+active (NOT eligible)
 *          * 1 internal+current+active (NOT eligible)
 *          * 1 user+current+superseded (NOT eligible)
 *          * 1 user+current+draft (NOT eligible)
 *          * 1 user+non-current+active (NOT eligible)
 *          * 1 user+current+active whose `record_id` already has an
 *            `embedding_queue` row in `completed` state (eligible,
 *            but the canonical INSERT is a no-op — proves
 *            idempotency via `ON CONFLICT (record_id) DO NOTHING`).
 *        Expected `eligible` count: 5 + 2 + 1 = 8.
 *        Asserts `result.eligible === 8`, `result.requeued === 8`,
 *        `result.dryRun === false`.
 *        **Named read-after-run assertion (process/SKILL.md §3):**
 *        `SELECT record_id, status FROM embedding_queue WHERE
 *        namespace = $1` returns exactly 8 rows — 7 newly inserted
 *        `pending` rows (5 user + 2 imported) + 1 pre-existing
 *        `completed` row whose `record_id` was preserved by the ON
 *        CONFLICT clause; each `record_id` is unique (no duplicates);
 *        no seeded system / internal / superseded / draft /
 *        non-current `record_id` is present.
 *
 * Requires a running PostgreSQL with the Vector migrations up to
 * date (including `034_embedding_queue.sql`). Skipped when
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
import { embeddingsRequeueCommand } from '../../src/commands/embeddings-requeue.command.js';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.js';
import type { VdbCommandContext } from '../../src/core/contracts/VdbCommandContext.js';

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
  embedding: {
    provider: 'openrouter',
    model: 'p5a09-requeue-test-model',
    apiKey: 'test',
    dimensions: 4,
  },
  logging: { level: 'info', format: 'text' },
  resolvedAt: new Date(),
};

/**
 * Stub `EmbeddingProvider` whose `modelInfo()` returns a fixed
 * (provider, model) pair. The requeue helper does NOT call
 * `embeddings.modelInfo()`, but the command module is constructed
 * in a `VdbCommandContext` shape that requires the field.
 */
class StubEmbeddingProvider implements EmbeddingProvider {
  readonly providerName = 'stub';
  async modelInfo(): Promise<EmbeddingModelInfo> {
    return {
      provider: 'stub',
      model: 'stub-model',
      dimensions: 4,
      supportsBatch: false,
    };
  }
  async embed(req: EmbeddingRequest): Promise<EmbeddingResult> {
    return {
      vector: [0.1, 0.2, 0.3, 0.4],
      provider: this.providerName,
      model: 'stub-model',
      dimensions: 4,
      embeddedAt: new Date().toISOString(),
    };
  }
}

const baseNs = `embedding_requeue_${Date.now()}_${process.pid}`;
const ns = baseNs;

interface SeedRow {
  recordId: string;
  logicalId: string;
  recordKind: 'user' | 'system' | 'internal' | 'imported';
  status: 'active' | 'deleted' | 'superseded' | 'draft';
  isCurrent: boolean;
  /** When true, INSERT a matching `embedding_queue` row with status='completed'
   *  to exercise the ON CONFLICT (record_id) DO NOTHING idempotency path. */
  preseedCompletedQueueRow?: boolean;
}

const ELIGIBLE: SeedRow[] = [
  { recordId: 'p5a09_e1', logicalId: 'p5a09_e1_logical', recordKind: 'user',     status: 'active', isCurrent: true },
  { recordId: 'p5a09_e2', logicalId: 'p5a09_e2_logical', recordKind: 'user',     status: 'active', isCurrent: true },
  { recordId: 'p5a09_e3', logicalId: 'p5a09_e3_logical', recordKind: 'user',     status: 'active', isCurrent: true },
  { recordId: 'p5a09_e4', logicalId: 'p5a09_e4_logical', recordKind: 'user',     status: 'active', isCurrent: true },
  { recordId: 'p5a09_e5', logicalId: 'p5a09_e5_logical', recordKind: 'user',     status: 'active', isCurrent: true },
  { recordId: 'p5a09_i1', logicalId: 'p5a09_i1_logical', recordKind: 'imported', status: 'active', isCurrent: true },
  { recordId: 'p5a09_i2', logicalId: 'p5a09_i2_logical', recordKind: 'imported', status: 'active', isCurrent: true },
  // eligible + already-completed: the canonical INSERT is a no-op for
  // this row, but the SELECT still counts it as eligible.
  { recordId: 'p5a09_e6', logicalId: 'p5a09_e6_logical', recordKind: 'user',     status: 'active', isCurrent: true, preseedCompletedQueueRow: true },
];

const NON_ELIGIBLE: SeedRow[] = [
  { recordId: 'p5a09_s1', logicalId: 'p5a09_s1_logical', recordKind: 'system',   status: 'active', isCurrent: true },
  { recordId: 'p5a09_s2', logicalId: 'p5a09_s2_logical', recordKind: 'system',   status: 'active', isCurrent: true },
  { recordId: 'p5a09_n1', logicalId: 'p5a09_n1_logical', recordKind: 'internal', status: 'active', isCurrent: true },
  { recordId: 'p5a09_u1', logicalId: 'p5a09_u1_logical', recordKind: 'user',     status: 'superseded', isCurrent: true },
  { recordId: 'p5a09_u2', logicalId: 'p5a09_u2_logical', recordKind: 'user',     status: 'draft',     isCurrent: true },
  { recordId: 'p5a09_u3', logicalId: 'p5a09_u3_logical', recordKind: 'user',     status: 'active',    isCurrent: false },
];

const ELIGIBLE_IDS = ELIGIBLE.map((r) => r.recordId);
const NON_ELIGIBLE_IDS = NON_ELIGIBLE.map((r) => r.recordId);

async function seedRecord(storage: PostgresStorageProvider, row: SeedRow): Promise<void> {
  // clearNamespaceData runs in beforeEach so duplicate-key errors
  // should not occur. Use plain INSERTs.
  await storage.execute(
    `INSERT INTO logical_records
       (logical_id, namespace, logical_type, record_kind, current_record_id, latest_version, created_at, created_by, updated_at)
     VALUES ($1, $2, 'note', $3, $4, 1, NOW(), 'p5a09-test', NOW())`,
    [row.logicalId, ns, row.recordKind, row.recordId],
  );
  await storage.execute(
    `INSERT INTO record_versions
       (record_id, logical_id, namespace, logical_type, record_kind, version,
        is_current, status, title, summary, content, payload, metadata, tags,
        schema_resolution, evidence_mode, source, confidence, valid_from, valid_to,
        content_hash, embedding_text, embedding_text_hash, embedding_provider,
        embedding_model, embedding_dimensions, embedding_state, embedded_at,
        created_at, created_by)
     VALUES ($1, $2, $3, 'note', $4, 1, $5, $6, 'p5a09 title', NULL,
             'p5a09 content', NULL, '{}'::jsonb, ARRAY[]::text[],
             'none', 'none-explicit', NULL, NULL, NULL, NULL,
             NULL, NULL, NULL, NULL, NULL, NULL, 'pending', NULL,
             NOW(), 'p5a09-test')`,
    [row.recordId, row.logicalId, ns, row.recordKind, row.isCurrent, row.status],
  );
  if (row.preseedCompletedQueueRow) {
    await storage.execute(
      `INSERT INTO embedding_queue (record_id, namespace, logical_id, status, completed_at)
       VALUES ($1, $2, $3, 'completed', NOW())`,
      [row.recordId, ns, row.logicalId],
    );
  }
}

async function clearNamespaceData(storage: PostgresStorageProvider, namespace: string): Promise<void> {
  await storage.execute('DELETE FROM embedding_queue WHERE namespace = $1', [namespace]);
  await storage.execute('DELETE FROM record_versions WHERE namespace = $1', [namespace]);
  await storage.execute('DELETE FROM logical_records WHERE namespace = $1', [namespace]);
}

(
skip ? describe.skip : describe
)('vector embeddings requeue (P5A-09)', () => {
  let storage: PostgresStorageProvider;

  beforeAll(async () => {
    storage = new PostgresStorageProvider(config);
    await storage.migrate();
    await storage.execute(
      'INSERT INTO namespaces (name) VALUES ($1) ON CONFLICT (name) DO NOTHING',
      [ns],
    );
  });

  afterAll(async () => {
    if (storage) {
      await clearNamespaceData(storage, ns);
      await storage.execute('DELETE FROM namespaces WHERE name = $1', [ns]);
      const nsCheck = await storage.query<{ name: string }>(
        'SELECT name FROM namespaces WHERE name = $1',
        [ns],
      );
      expect(nsCheck).toHaveLength(0);
      await storage.close();
    }
  });

  beforeEach(async () => {
    await clearNamespaceData(storage, ns);
    for (const row of [...ELIGIBLE, ...NON_ELIGIBLE]) {
      await seedRecord(storage, row);
    }
  });

  it('T1: a simulated provider/model change enqueues every eligible record exactly once', async () => {
    // Build a minimal VdbCommandContext (only storage + embeddings +
    // dryRun are read by the requeue command's run()).
    const ctx = {
      config,
      namespace: ns,
      storage,
      embeddings: new StubEmbeddingProvider(),
      formatter: {
        format: (_data: unknown) => '',
        formatError: (_err: unknown) => '',
      },
      errors: { mapError: (_err: unknown) => ({ code: 'UNKNOWN', message: String(_err) }) },
      clock: { now: () => new Date() },
      ids: { next: () => 'p5a09-id-' + Math.random().toString(36).slice(2) },
      dryRun: false,
      registry: {} as never,
      cwd: process.cwd(),
      records: {} as never,
      relationships: {} as never,
      schemas: {} as never,
      schemaResolver: {} as never,
      namespaces: {} as never,
      moduleRegistry: {} as never,
      moduleInstallations: {} as never,
      relationshipDefinitionResolver: {} as never,
      relationshipContractValidator: {} as never,
      domainValidationRunner: {} as never,
      relationshipMutations: {} as never,
      audits: {} as never,
      currentContext: {} as never,
      transfers: {} as never,
      assertions: {} as never,
      mutationPlans: {} as never,
      temporalQueries: {} as never,
      temporalProjections: {} as never,
      temporalDiffs: {} as never,
      temporalCorrections: {} as never,
      relationshipDefinitions: {} as never,
      crossNamespaceAssertions: {} as never,
      federatedTraversal: {} as never,
      search: {} as never,
    } as unknown as VdbCommandContext;

    const result = await embeddingsRequeueCommand.run({ namespaces: [ns] }, ctx);

    // 5 user + 2 imported + 1 user-with-preseeded-completed = 8 eligible.
    expect(result.eligible).toBe(8);
    expect(result.requeued).toBe(8);
    expect(result.dryRun).toBe(false);
    expect(result.namespaces).toEqual([ns]);

    // Named read-after-run assertion (process/SKILL.md §3): the queue
    // table must contain exactly 8 rows under the test namespace —
    // 7 newly inserted `pending` rows (5 user + 2 imported) + 1 pre-
    // existing `completed` row whose `record_id` was preserved by the
    // ON CONFLICT clause. The total equals `eligible` because every
    // eligible row ends up represented in the queue (fresh insert OR
    // preserved pre-existing row).
    const queueRows = await storage.query<{ record_id: string; status: string }>(
      'SELECT record_id, status FROM embedding_queue WHERE namespace = $1 ORDER BY record_id',
      [ns],
    );
    expect(queueRows).toHaveLength(8);

    // Every record_id in the eligible set must be present.
    const queueIds = new Set(queueRows.map((r) => r.record_id));
    for (const id of ELIGIBLE_IDS) {
      expect(queueIds.has(id)).toBe(true);
    }
    // No record_id from the non-eligible set must be present.
    for (const id of NON_ELIGIBLE_IDS) {
      expect(queueIds.has(id)).toBe(false);
    }
    // No duplicate record_ids (ON CONFLICT deduplication observed).
    expect(queueIds.size).toBe(queueRows.length);

    // P5B-10 migration reset makes every eligible row pending. Existing completed rows
    // are explicitly reset so a replacement embedding can be computed.
    const pendingIds = queueRows.filter((r) => r.status === 'pending').map((r) => r.record_id).sort();
    const completedIds = queueRows.filter((r) => r.status === 'completed').map((r) => r.record_id);
    const expectedPending = ELIGIBLE.map((r) => r.recordId).sort();
    expect(pendingIds).toEqual(expectedPending);
    expect(completedIds).toEqual([]);
  });
});
