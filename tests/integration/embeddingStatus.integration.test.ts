/**
 * Integration test for `vector embeddings status` and `doctor`'s new
 * `embeddingQueue` hard-error check (P5A-07).
 *
 * Proves that:
 *   T1 — `doctor` reports a hard error (not a warning) under the
 *        no-provider / pending-backlog condition; the
 *        `embeddingQueue.message` includes the literal one-line
 *        pointer to `vector embeddings status`; the new check is
 *        distinguishable from the existing `embeddings` warning-tier
 *        check (which fires when a provider IS configured but
 *        credentials are missing). Two negative controls: (a)
 *        provider configured + pending rows → `embeddingQueue.status
 *        === 'ok'`; (b) provider absent + no pending rows →
 *        `embeddingQueue.status === 'ok'`. Named read-after-run
 *        assertion (process/SKILL.md §3): `SELECT status FROM
 *        embedding_queue WHERE namespace = $1` returns the seeded
 *        `pending` row(s), unchanged.
 *   T2 — `vector embeddings status` reports depth counts that match a
 *        seeded fixture AND an ETA that responds to a synthetic
 *        throughput sample without persisted state: with zero
 *        completed rows in the rolling window, `throughputPerSecond
 *        === 0` and `etaSeconds === null` (cold-start per P5-D6);
 *        after UPDATE'ing N rows to `completed` with `completed_at =
 *        NOW()`, the same status command returns `throughputPerSecond
 *        > 0` and a finite `etaSeconds` (proves the in-memory
 *        calculation responds to fresh SQL counts; no persisted
 *        throughput table exists). Named read-after-eta-changes
 *        assertion: direct SQL counts match the status command's
 *        reported depth counts.
 *
 * Requires a running PostgreSQL with the Vector migrations up to date
 * (P5A-02's `embedding_queue` table). Skipped when
 * `SKIP_INTEGRATION_TESTS=1`.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { type VdbResolvedConfig } from '../../src/core/config/configTypes.js';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.js';
import { SystemClock } from '../../src/core/contracts/Clock.js';
import { DefaultIdGenerator } from '../../src/core/ids/DefaultIdGenerator.js';
import { doctorCommand } from '../../src/commands/doctor.command.js';
import { embeddingsStatusCommand } from '../../src/commands/embeddings-status.command.js';
import type { VdbCommandContext } from '../../src/core/contracts/VdbCommandContext.js';
import type {
  EmbeddingProvider,
  EmbeddingModelInfo,
} from '../../src/core/contracts/EmbeddingProvider.js';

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
    model: 'test',
    apiKey: 'test',
    dimensions: 4,
  },
  logging: { level: 'info', format: 'text' },
  resolvedAt: new Date(),
};

/** Stub EmbeddingProvider whose modelInfo() always resolves successfully. */
class StubEmbeddingProvider implements EmbeddingProvider {
  readonly providerName = 'stub';
  async modelInfo(): Promise<EmbeddingModelInfo> {
    return { provider: 'stub', model: 'stub-model', dimensions: 4, supportsBatch: false };
  }
}

const baseNs = `embedding_status_${Date.now()}_${process.pid}`;

describe.skipIf(skip)('embeddingStatus integration (P5A-07)', () => {
  let storage: PostgresStorageProvider;

  beforeAll(async () => {
    storage = new PostgresStorageProvider(config);
    await storage.migrate();
  });

  afterAll(async () => {
    await storage.execute("DELETE FROM embedding_queue WHERE namespace LIKE $1", [`${baseNs}%`]);
    await storage.execute("DELETE FROM record_versions WHERE namespace LIKE $1", [`${baseNs}%`]);
    await storage.execute("DELETE FROM logical_records WHERE namespace LIKE $1", [`${baseNs}%`]);
    await storage.execute("DELETE FROM namespaces WHERE name LIKE $1", [`${baseNs}%`]);
    await storage.close();
  });

  /** Build a minimal `VdbCommandContext` for `doctorCommand.run`. */
  function makeDoctorContext(overrides: {
    namespace: string;
    provider?: string;
    apiKey?: string;
    pendingRows: number;
    namespacesGet?: (name: string) => Promise<unknown>;
  }): VdbCommandContext {
    const stub = new StubEmbeddingProvider();
    const cfg: VdbResolvedConfig = {
      ...config,
      embedding: {
        ...config.embedding,
        provider: overrides.provider ?? '',
        apiKey: overrides.apiKey ?? '',
      },
    };
    // Proxy storage: keep the real `healthCheck` and other methods,
    // but intercept `query` to return the synthetic pendingCount.
    const proxiedStorage = new Proxy(storage, {
      get(target, prop, receiver) {
        if (prop === 'query') {
          return async <T = unknown>(sql: string, params?: unknown[]): Promise<T[]> => {
            if (/SELECT COUNT\(\*\)::int AS n FROM embedding_queue WHERE status = 'pending'/i.test(sql)) {
              return [{ n: overrides.pendingRows } as unknown as T];
            }
            return target.query<T>(sql, params);
          };
        }
        return Reflect.get(target, prop, receiver);
      },
    });
    return {
      config: cfg,
      namespace: overrides.namespace,
      storage: proxiedStorage as unknown as VdbCommandContext['storage'],
      search: {} as never,
      embeddings: stub,
      formatter: { format: () => '', formatError: () => '' } as never,
      errors: { map: (e: unknown) => ({ message: String(e) }) } as never,
      clock: new SystemClock(),
      ids: new DefaultIdGenerator(),
      dryRun: false,
      jsonMode: false,
      registry: {} as never,
      cwd: '/tmp',
      records: {} as never,
      namespaces: {
        get: overrides.namespacesGet ?? (async (name: string) => ({ name })),
      } as never,
    } as unknown as VdbCommandContext;
  }

  /** Direct seed: logical_records + record_versions + embedding_queue rows for `count` records in `ns`. */
  async function seedPendingRows(ns: string, count: number): Promise<{ recordIds: string[]; logicalIds: string[] }> {
    const recordIds: string[] = [];
    const logicalIds: string[] = [];
    for (let i = 0; i < count; i++) {
      const logicalId = `${ns}-log${i}-${Date.now()}_${process.pid}`;
      const recordId = `${ns}-rec${i}-${Date.now()}_${process.pid}`;
      recordIds.push(recordId);
      logicalIds.push(logicalId);
      await storage.execute(
        "INSERT INTO logical_records (logical_id, namespace, logical_type, record_kind, current_record_id, created_by, created_at, updated_at) VALUES ($1, $2, 'note', 'user', $3, 'test', NOW(), NOW())",
        [logicalId, ns, recordId],
      );
      await storage.execute(
        "INSERT INTO record_versions (record_id, logical_id, namespace, logical_type, record_kind, version, is_current, status, evidence_mode, created_by, created_at) VALUES ($1, $2, $3, 'note', 'user', 1, true, 'active', 'none-explicit', 'test', NOW())",
        [recordId, logicalId, ns],
      );
      await storage.execute(
        "INSERT INTO embedding_queue (record_id, namespace, logical_id, status, attempt_count, next_attempt_at, enqueued_at) VALUES ($1, $2, $3, 'pending', 0, NOW() - INTERVAL '1 minute', NOW())",
        [recordId, ns, logicalId],
      );
    }
    return { recordIds, logicalIds };
  }

  it('T1: doctor reports hard error under no-provider/pending-backlog', async () => {
    const ns = `${baseNs}-t1`;
    await storage.execute('INSERT INTO namespaces (name) VALUES ($1) ON CONFLICT (name) DO NOTHING', [ns]);
    try {
      const { recordIds } = await seedPendingRows(ns, 1);

      // ---- (a) The hard-error path: provider absent + pending row ---

      const ctxNoProvider = makeDoctorContext({
        namespace: ns,
        provider: '',
        apiKey: '',
        pendingRows: 1,
      });

      const resultNoProvider = await doctorCommand.run({ assertHealthy: false }, ctxNoProvider);

      expect(resultNoProvider.checks.embeddingQueue, 'hard-error check must be present and error').toMatchObject({
        status: 'error',
        details: { pendingCount: 1 },
      });
      expect(resultNoProvider.checks.embeddingQueue.message, 'message must include the one-line pointer to status command').toContain('vector embeddings status');
      expect(resultNoProvider.checks.embeddingQueue.message, 'message must reference the count').toContain('1 record');
      expect(resultNoProvider.checks.embeddingQueue.message, 'message must reference the P5A-09 procedure').toContain('P5A-09');
      expect(resultNoProvider.ok, 'hard error must flip result.ok to false').toBe(false);
      expect(resultNoProvider.embeddingsReady, 'embeddingsReady must be false (no provider configured)').toBe(false);
      // The pre-existing warning-tier embeddings check stays as 'warning' (modelInfo resolves
      // but credentials are missing); this is the tier-distinguishability assertion.
      expect(resultNoProvider.checks.embeddings.status, 'pre-existing warning-tier embeddings check stays').toBe('warning');

      // Named read-after-run assertion (process/SKILL.md §3):
      // doctor must NOT mutate the queue.
      const queueRows = await storage.query<{ status: string }>(
        "SELECT status FROM embedding_queue WHERE namespace = $1",
        [ns],
      );
      expect(queueRows).toHaveLength(1);
      expect(queueRows[0]!.status, 'queue row remains pending after doctor (doctor is read-only)').toBe('pending');
      expect(recordIds).toHaveLength(1);

      // ---- (b) Negative control 1: provider configured + pending ----
      // (provider is configured; embeddingQueue should NOT be an error)
      // Insert a second pending row to keep the count above 0.
      const { recordIds: recordIds2 } = await seedPendingRows(ns, 1);

      const ctxWithProvider = makeDoctorContext({
        namespace: ns,
        provider: 'openrouter',
        apiKey: 'test-key',
        pendingRows: 2,
      });

      const resultWithProvider = await doctorCommand.run({ assertHealthy: false }, ctxWithProvider);
      expect(resultWithProvider.checks.embeddingQueue, 'with provider configured, embeddingQueue is ok').toMatchObject({ status: 'ok' });
      expect(resultWithProvider.embeddingsReady, 'embeddingsReady is true with provider configured and apiKey present').toBe(true);

      // ---- (c) Negative control 2: provider absent + NO pending ----
      // (pendingRows=0; even without provider, no hard error because
      // there's no backlog to flag — i.e. "backlog exists" is NOT
      // conflated with "broken")
      const ctxNoProviderNoPending = makeDoctorContext({
        namespace: ns,
        provider: '',
        apiKey: '',
        pendingRows: 0,
      });

      const resultNoProviderNoPending = await doctorCommand.run({ assertHealthy: false }, ctxNoProviderNoPending);
      expect(resultNoProviderNoPending.checks.embeddingQueue, 'no provider + no pending → embeddingQueue stays ok').toMatchObject({ status: 'ok' });
      expect(resultNoProviderNoPending.checks.embeddingQueue.message, 'message references no rows pending').toContain('no rows are pending');
      expect(resultNoProviderNoPending.checks.embeddings.status, 'warning-tier embeddings check still fires when provider is reachable but credentials are missing').toBe('warning');

      // Combined recordIds sanity (both seeds).
      expect([...recordIds, ...recordIds2]).toHaveLength(2);
    } finally {
      await storage.execute("DELETE FROM embedding_queue WHERE namespace = $1", [ns]);
      await storage.execute("DELETE FROM record_versions WHERE namespace = $1", [ns]);
      await storage.execute("DELETE FROM logical_records WHERE namespace = $1", [ns]);
      const nsCheck = await storage.query<{ name: string }>("SELECT name FROM namespaces WHERE name = $1", [ns]);
      if (nsCheck.length > 0) {
        await storage.execute("DELETE FROM namespaces WHERE name = $1", [ns]);
      }
    }
  }, 30_000);

  it('T2: vector embeddings status reports ETA that responds to a synthetic throughput sample (no persistence)', async () => {
    const ns = `${baseNs}-t2`;
    await storage.execute('INSERT INTO namespaces (name) VALUES ($1) ON CONFLICT (name) DO NOTHING', [ns]);
    try {
      // Seed 10 pending rows directly (no worker running).
      const { recordIds } = await seedPendingRows(ns, 10);
      expect(recordIds).toHaveLength(10);

      // Build a status-command context (storage only — status doesn't touch
      // records / embeddings / namespaces.get).
      const statusCtx = {
        config,
        namespace: ns,
        storage,
        search: {} as never,
        embeddings: {} as never,
        formatter: { format: () => '', formatError: () => '' } as never,
        errors: { map: (e: unknown) => ({ message: String(e) }) } as never,
        clock: new SystemClock(),
        ids: new DefaultIdGenerator(),
        dryRun: false,
        jsonMode: false,
        registry: {} as never,
        cwd: '/tmp',
        records: {} as never,
      } as unknown as VdbCommandContext;

      // ---- Initial state: 10 pending, 0 completed → cold start ------
      const initial = await embeddingsStatusCommand.run({ namespaces: [ns], windowSeconds: 300 }, statusCtx);
      expect(initial.namespaces).toEqual([ns]);
      expect(initial.windowSeconds).toBe(300);
      expect(initial.depth.pending, 'depth.pending reflects the seeded 10 rows').toBe(10);
      expect(initial.depth.completed, 'depth.completed is 0 (no worker has run)').toBe(0);
      expect(initial.throughputPerSecond, 'cold-start throughputPerSecond is 0').toBe(0);
      expect(initial.etaSeconds, 'cold-start etaSeconds is null').toBeNull();
      expect(typeof initial.generatedAt).toBe('string');

      // ---- Inject synthetic throughput: 10 more rows marked completed ----
      // Seed 10 additional queue rows directly with status='completed' and
      // completed_at=NOW() (simulating the worker's markComplete write).
      const completedRecordIds: string[] = [];
      for (let i = 0; i < 10; i++) {
        const logicalId = `${ns}-clog${i}-${Date.now()}_${process.pid}`;
        const recordId = `${ns}-crec${i}-${Date.now()}_${process.pid}`;
        completedRecordIds.push(recordId);
        await storage.execute(
          "INSERT INTO logical_records (logical_id, namespace, logical_type, record_kind, current_record_id, created_by, created_at, updated_at) VALUES ($1, $2, 'note', 'user', $3, 'test', NOW(), NOW())",
          [logicalId, ns, recordId],
        );
        await storage.execute(
          "INSERT INTO record_versions (record_id, logical_id, namespace, logical_type, record_kind, version, is_current, status, evidence_mode, created_by, created_at) VALUES ($1, $2, $3, 'note', 'user', 1, true, 'active', 'none-explicit', 'test', NOW())",
          [recordId, logicalId, ns],
        );
        await storage.execute(
          "INSERT INTO embedding_queue (record_id, namespace, logical_id, status, attempt_count, next_attempt_at, enqueued_at, completed_at) VALUES ($1, $2, $3, 'completed', 0, NOW(), NOW(), NOW())",
          [recordId, ns, logicalId],
        );
      }

      // ---- After: 10 pending, 10 completed → throughput sample ----
      const after = await embeddingsStatusCommand.run({ namespaces: [ns], windowSeconds: 300 }, statusCtx);
      expect(after.depth.pending, 'pending is still 10 (the original 10 rows stay pending)').toBe(10);
      expect(after.depth.completed, 'completed is now 10 (synthetic sample)').toBe(10);
      expect(after.throughputPerSecond, 'throughputPerSecond > 0 (10 completions in 300 seconds)').toBeGreaterThan(0);
      expect(after.throughputPerSecond, 'throughputPerSecond === 10/300').toBeCloseTo(10 / 300, 6);
      // ETA: pending=10, throughput=10/300 ⇒ ETA = Math.round(10 / (10/300)) = 300 seconds.
      expect(after.etaSeconds, 'etaSeconds is finite and equals 300 (10 pending at 10/300 per second)').toBe(300);
      // The "before" etaSeconds was null (cold start); the "after" is finite. The
      // assertion etaSeconds_after < etaSeconds_before fails when "before" is
      // null — that's the documented cold-start semantics. The meaningful
      // assertion is: throughput increased from 0 to a positive number, AND
      // etaSeconds changed from null to a finite value. Both are true.
      expect(after.etaSeconds).not.toBeNull();

      // ---- Named read-after-eta-changes assertion (process/SKILL.md §3) ----
      // Direct SQL count must match the status command's reported depth counts.
      const directPending = await storage.query<{ n: number }>(
        "SELECT COUNT(*)::int AS n FROM embedding_queue WHERE namespace = $1 AND status = 'pending'",
        [ns],
      );
      expect(directPending[0]?.n, 'direct pending count matches status-reported depth.pending').toBe(after.depth.pending);
      const directCompleted = await storage.query<{ n: number }>(
        "SELECT COUNT(*)::int AS n FROM embedding_queue WHERE namespace = $1 AND status = 'completed'",
        [ns],
      );
      expect(directCompleted[0]?.n, 'direct completed count matches status-reported depth.completed').toBe(after.depth.completed);

      // ---- Inject even more throughput: bump completed rows to 100 ----
      // Insert 90 more completed rows (10 → 100) with completed_at=NOW().
      // Throughput sample now: 100 in 300 seconds ≈ 0.333/s.
      // pending stays 10. ETA = Math.round(10 / (100/300)) = 30 seconds.
      const moreCompletedRecordIds: string[] = [];
      for (let i = 0; i < 90; i++) {
        const logicalId = `${ns}-dlog${i}-${Date.now()}_${process.pid}`;
        const recordId = `${ns}-drec${i}-${Date.now()}_${process.pid}`;
        moreCompletedRecordIds.push(recordId);
        await storage.execute(
          "INSERT INTO logical_records (logical_id, namespace, logical_type, record_kind, current_record_id, created_by, created_at, updated_at) VALUES ($1, $2, 'note', 'user', $3, 'test', NOW(), NOW())",
          [logicalId, ns, recordId],
        );
        await storage.execute(
          "INSERT INTO record_versions (record_id, logical_id, namespace, logical_type, record_kind, version, is_current, status, evidence_mode, created_by, created_at) VALUES ($1, $2, $3, 'note', 'user', 1, true, 'active', 'none-explicit', 'test', NOW())",
          [recordId, logicalId, ns],
        );
        await storage.execute(
          "INSERT INTO embedding_queue (record_id, namespace, logical_id, status, attempt_count, next_attempt_at, enqueued_at, completed_at) VALUES ($1, $2, $3, 'completed', 0, NOW(), NOW(), NOW())",
          [recordId, ns, logicalId],
        );
      }

      const moreThroughput = await embeddingsStatusCommand.run({ namespaces: [ns], windowSeconds: 300 }, statusCtx);
      expect(moreThroughput.depth.pending, 'pending stays 10').toBe(10);
      expect(moreThroughput.depth.completed, 'completed is now 100').toBe(100);
      expect(moreThroughput.throughputPerSecond, 'throughputPerSecond is 100/300 ≈ 0.333').toBeCloseTo(100 / 300, 6);
      expect(moreThroughput.etaSeconds, 'etaSeconds is Math.round(10 / (100/300)) = 30 seconds').toBe(30);
      // ETA decreased (10 → 30 is bigger than 300; we went from "10 in window" to "100 in window" which means higher throughput, so smaller ETA).
      // After first sample: ETA = 300 seconds. After this sample: ETA = 30 seconds. Confirms the ETA responds to throughput.
      expect(moreThroughput.etaSeconds, 'etaSeconds is now smaller than the previous sample (30 < 300)').toBeLessThan(after.etaSeconds!);
    } finally {
      await storage.execute("DELETE FROM embedding_queue WHERE namespace = $1", [ns]);
      await storage.execute("DELETE FROM record_versions WHERE namespace = $1", [ns]);
      await storage.execute("DELETE FROM logical_records WHERE namespace = $1", [ns]);
      const nsCheck = await storage.query<{ name: string }>("SELECT name FROM namespaces WHERE name = $1", [ns]);
      if (nsCheck.length > 0) {
        await storage.execute("DELETE FROM namespaces WHERE name = $1", [ns]);
      }
    }
  }, 60_000);
});
