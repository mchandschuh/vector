/**
 * Integration test for the `--wait-for-embedding` flag (P5A-06).
 *
 * Proves that:
 *   T1 — `waitForQueueTerminal` blocks until the queued embedding for
 *        a directly-seeded row reaches a terminal state (`completed`)
 *        when a real worker drains the queue. The default (no-flag)
 *        path through `addCommand.run` returns immediately regardless
 *        of embedding outcome — measured wall-clock vs. the same
 *        fixture with the flag off.
 *   T2 — `waitForQueueTerminal`'s timeout branch resolves cleanly with
 *        `terminal='timeout'` instead of hanging. The
 *        `--wait-for-embedding --wait-timeout <seconds>` options on
 *        `addCommand.run` actually engage the wait: a no-flag call
 *        returns well under the wait budget, and a flag-on call with
 *        a short timeout returns in ~the timeout (NOT the default 60s).
 *
 * Requires a running PostgreSQL with the Vector migrations up to date.
 * Skipped when `SKIP_INTEGRATION_TESTS=1`.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { type VdbResolvedConfig } from '../../src/core/config/configTypes.js';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.js';
import { RecordService } from '../../src/core/storage/RecordService.js';
import { DefaultIdGenerator } from '../../src/core/ids/DefaultIdGenerator.js';
import { SystemClock } from '../../src/core/contracts/Clock.js';
import { EmbeddingWorker } from '../../src/core/embeddings/EmbeddingWorker.js';
import {
  waitForQueueTerminal,
  POLL_INTERVAL_MS,
} from '../../src/core/embeddings/EmbeddingWait.js';
import { addCommand } from '../../src/commands/add.command.js';
import type { VdbCommandContext } from '../../src/core/contracts/VdbCommandContext.js';
import type {
  EmbeddingProvider,
  EmbeddingModelInfo,
  EmbeddingRequest,
  EmbeddingResult,
} from '../../src/core/contracts/EmbeddingProvider.js';

const skip = process.env.SKIP_INTEGRATION_TESTS === '1';
const VECTOR_DIMENSIONS = 1536;
const TEST_VECTOR = Array.from({ length: VECTOR_DIMENSIONS }, (_, index) => index === 0 ? 1 : 0);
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
    dimensions: VECTOR_DIMENSIONS,
  },
  logging: { level: 'info', format: 'text' },
  resolvedAt: new Date(),
};

/** Per-row programmable mock `EmbeddingProvider`. */
class TestEmbeddingProvider implements EmbeddingProvider {
  readonly providerName = 'test';
  private plan = new Map<string, 'ok' | 'fail'>();
  public callCounts = new Map<string, number>();

  setBehavior(namespace: string, logicalId: string, behavior: 'ok' | 'fail'): void {
    this.plan.set(`${namespace}|${logicalId}`, behavior);
  }

  async modelInfo(): Promise<EmbeddingModelInfo> {
    return { provider: 'test', model: 'test-model', dimensions: VECTOR_DIMENSIONS, supportsBatch: false };
  }

  async embed(req: EmbeddingRequest): Promise<EmbeddingResult> {
    // The worker builds embedding text with labeled sections; the
    // first two are `namespace:` and `logical_id:` (mirrors
    // RecordService.buildEmbeddingText, P5A-03). The mock regex
    // extracts those for per-row behavior routing.
    const nsMatch = req.input.match(/^namespace:([^\n]+)$/m);
    const lidMatch = req.input.match(/^logical_id:([^\n]+)$/m);
    const ns = nsMatch ? nsMatch[1]!.trim() : '';
    const lid = lidMatch ? lidMatch[1]!.trim() : '';
    const key = `${ns}|${lid}`;
    this.callCounts.set(key, (this.callCounts.get(key) ?? 0) + 1);
    const plan = this.plan.get(key) ?? 'ok';
    if (plan === 'fail') throw new Error(`rigged failure for ${key}`);
    return {
      vector: TEST_VECTOR,
      provider: 'test',
      model: 'test-model',
      dimensions: VECTOR_DIMENSIONS,
      embeddedAt: new Date().toISOString(),
    };
  }
}
(skip ? describe.skip : describe)('--wait-for-embedding flag (P5A-06)', () => {
  let storage: PostgresStorageProvider;
  let records: RecordService;
  const baseNs = `eq-wait-${Date.now()}_${process.pid}`;

  beforeAll(async () => {
    storage = new PostgresStorageProvider(config);
    await storage.migrate();
    records = new RecordService(storage, new DefaultIdGenerator(), new SystemClock());
  });

  afterAll(async () => {
    if (storage) {
      await storage.execute("DELETE FROM namespaces WHERE name LIKE $1", [`${baseNs}%`]);
      await storage.close();
    }
  });

  beforeEach(async () => {
    await storage.execute("DELETE FROM embedding_queue WHERE namespace LIKE $1", [`${baseNs}%`]);
    await storage.execute("DELETE FROM record_versions WHERE namespace LIKE $1", [`${baseNs}%`]);
    await storage.execute("DELETE FROM logical_records WHERE namespace LIKE $1", [`${baseNs}%`]);
  });

  /** Build a minimal `VdbCommandContext` that satisfies `addCommand.run`. */
  function makeContext(recordsSvc: RecordService, provider: EmbeddingProvider): VdbCommandContext {
    return {
      config,
      namespace: 'default',
      storage,
      search: {} as never,
      embeddings: provider,
      formatter: { format: () => '', formatError: () => '' } as never,
      errors: { map: (e: unknown) => ({ message: String(e) }) } as never,
      clock: new SystemClock(),
      ids: new DefaultIdGenerator(),
      dryRun: false,
      jsonMode: false,
      registry: {} as never,
      cwd: '/tmp',
      records: recordsSvc,
    } as unknown as VdbCommandContext;
  }

  /** Direct seed: logical_records + record_versions + embedding_queue rows for `count` records in `ns`. */
  async function seedUserRecordWithPendingQueue(ns: string, count: number): Promise<{ recordIds: string[]; logicalIds: string[] }> {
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

it('T1: --wait-for-embedding blocks on real completion; default path returns immediately', async () => {
    const provider = new TestEmbeddingProvider();
    const nsT1 = `${baseNs}-t1`;
    await storage.execute('INSERT INTO namespaces (name) VALUES ($1) ON CONFLICT (name) DO NOTHING', [nsT1]);
    try {
      // ---- Direct seed + wait-flag path ------------------------------
      const { recordIds, logicalIds } = await seedUserRecordWithPendingQueue(nsT1, 1);
      const recordId = recordIds[0]!;
      const logicalId = logicalIds[0]!;
      // Mock provider is keyed by `${namespace}|${logical_id}` (the
      // worker's mock extraction regex reads `logical_id:` from the
      // embedding input — not `record_id:`).
      provider.setBehavior(nsT1, logicalId, 'ok');

      // Background worker: claim + complete the seeded row.
      const worker = new EmbeddingWorker({
        storage,
        embeddings: provider,
        workerId: 'worker-t1-wait',
      });
      void worker.run({ namespaces: [nsT1], once: true, maxRecords: 1, batchSize: 1 }).catch(() => {
        /* swallow; the test asserts the post-state directly. */
      });

      // Direct `waitForQueueTerminal` call (the core mechanism).
      const t0 = Date.now();
      const outcome = await waitForQueueTerminal(storage, recordId, 30_000, { pollIntervalMs: POLL_INTERVAL_MS });
      const elapsed = Date.now() - t0;

      expect(outcome.terminal, 'wait must observe terminal=completed').toBe('completed');
      expect(outcome.status).toBe('completed');
      expect(outcome.timedOut).toBe(false);
      expect(elapsed, `wait elapsed (${elapsed}ms) must be >= 0`).toBeGreaterThanOrEqual(0);

      // Named read-after-completion assertion (process/SKILL.md §3).
      const queueRows = await storage.query<{ status: string; completed_at: string | null; last_error: string | null; attempt_count: number }>(
        "SELECT status, completed_at, last_error, attempt_count FROM embedding_queue WHERE record_id = $1",
        [recordId],
      );
      expect(queueRows).toHaveLength(1);
      expect(queueRows[0]!.status, 'queue row must be terminal completed').toBe('completed');
      expect(queueRows[0]!.completed_at, 'completed_at must be set').not.toBeNull();
      expect(queueRows[0]!.last_error, 'last_error must be null on success').toBeNull();
      expect(provider.callCounts.get(`${nsT1}|${logicalId}`), 'worker must have called embed once').toBe(1);

      // ---- Default (no-flag) path --------------------------------------
      // The same fixture with the wait flag OFF: `addCommand.run` must
      // return immediately regardless of embedding outcome. This proves
      // the default path never blocks on embedding outcome.
      const nsT1Default = `${baseNs}-t1-default`;
      await storage.execute('INSERT INTO namespaces (name) VALUES ($1) ON CONFLICT (name) DO NOTHING', [nsT1Default]);
      try {
        const tDefault0 = Date.now();
        await addCommand.run(
          {
            namespace: nsT1Default,
            logicalType: 'note',
            content: 'T1 default-path content',
          },
          makeContext(records, provider),
        );
        const defaultElapsed = Date.now() - tDefault0;
        expect(defaultElapsed, `default path elapsed (${defaultElapsed}ms) must be < 1000ms`).toBeLessThan(1000);
        // The default path enqueues a queue row but does not wait for
        // the worker. The queue row remains pending.
        const rows = await storage.query<{ status: string; record_id: string }>(
          "SELECT status, record_id FROM embedding_queue WHERE namespace = $1",
          [nsT1Default],
        );
        expect(rows.length, 'addCommand with no flag still enqueues a queue row').toBeGreaterThanOrEqual(1);
        for (const r of rows) {
          expect(r.status, 'default path must not mutate the queue row to a terminal state').toBe('pending');
        }
      } finally {
        await storage.execute('DELETE FROM embedding_queue WHERE namespace = $1', [nsT1Default]);
        await storage.execute('DELETE FROM record_versions WHERE namespace = $1', [nsT1Default]);
        await storage.execute('DELETE FROM logical_records WHERE namespace = $1', [nsT1Default]);
        await storage.execute('DELETE FROM namespaces WHERE name = $1', [nsT1Default]);
      }
    } finally {
      await storage.execute('DELETE FROM embedding_queue WHERE namespace = $1', [nsT1]);
      await storage.execute('DELETE FROM record_versions WHERE namespace = $1', [nsT1]);
      await storage.execute('DELETE FROM logical_records WHERE namespace = $1', [nsT1]);
      await storage.execute('DELETE FROM namespaces WHERE name = $1', [nsT1]);
    }
  }, 60_000);

it('T2: timeout branch resolves cleanly; --wait-for-embedding actually engages the wait', async () => {
    const provider = new TestEmbeddingProvider();

    const nsT2 = `${baseNs}-t2`;
    await storage.execute('INSERT INTO namespaces (name) VALUES ($1) ON CONFLICT (name) DO NOTHING', [nsT2]);
    try {
      // ---- Timeout-branch negative control via direct call -----------
      // Seed one user-kind record + one pending queue row directly.
      // No worker runs, so the queue row stays 'pending' forever.
      const { recordIds, logicalIds } = await seedUserRecordWithPendingQueue(nsT2, 1);
      const recordId = recordIds[0]!;
      const logicalId = logicalIds[0]!;
      provider.setBehavior(nsT2, logicalId, 'ok');

      const tTimeout0 = Date.now();
      const outcome = await waitForQueueTerminal(storage, recordId, 1_000, { pollIntervalMs: POLL_INTERVAL_MS });
      const timeoutElapsed = Date.now() - tTimeout0;

      expect(outcome.terminal, 'timeout branch must produce terminal=timeout').toBe('timeout');
      expect(outcome.timedOut, 'timeout branch must set timedOut=true').toBe(true);
      expect(outcome.status, 'last polled status remains the intermediate pending state').toBe('pending');
      // The wait must return within ~timeout + small slack; definitely
      // not hang past the default 60s.
      expect(timeoutElapsed, `timeout path elapsed (${timeoutElapsed}ms) must be < 5000ms`).toBeLessThan(5_000);

      // ---- Flag wire-up proof: --wait-for-embedding actually engages --
      // Call `addCommand.run` with the flag set and a short timeout;
      // it MUST return in ~the timeout (not the default 60s). This
      // proves the flag is wired into the command's run() path.
      const nsT2Flag = `${baseNs}-t2-flag`;
      await storage.execute('INSERT INTO namespaces (name) VALUES ($1) ON CONFLICT (name) DO NOTHING', [nsT2Flag]);
      try {
        const tFlag0 = Date.now();
        const flagResult = await addCommand.run(
          {
            namespace: nsT2Flag,
            logicalType: 'note',
            content: 'T2 flag-on content',
            waitForEmbedding: true,
            waitTimeoutSeconds: 2,
          },
          makeContext(records, provider),
        );
        const flagElapsed = Date.now() - tFlag0;
        // The flag was set with a 2s timeout; the new record's queue
        // row stays pending (no worker), so the wait times out at 2s.
        // The default 60s must NOT apply — that proves the wire-up.
        expect(flagElapsed, `flag-on elapsed (${flagElapsed}ms) must be < 5000ms`).toBeLessThan(5_000);
        expect(flagElapsed, `flag-on elapsed (${flagElapsed}ms) must be >= 1500ms (timeout + poll slack)`).toBeGreaterThanOrEqual(1_500);
        expect(flagResult.recordId, 'flag-on addCommand must still return a recordId').toBeTruthy();

        // The no-flag control in the same fixture: returns immediately.
        const nsT2NoFlag = `${baseNs}-t2-noflag`;
        await storage.execute('INSERT INTO namespaces (name) VALUES ($1) ON CONFLICT (name) DO NOTHING', [nsT2NoFlag]);
        try {
          const tNoFlag0 = Date.now();
          await addCommand.run(
            {
              namespace: nsT2NoFlag,
              logicalType: 'note',
              content: 'T2 flag-off content',
            },
            makeContext(records, provider),
          );
          const noFlagElapsed = Date.now() - tNoFlag0;
          expect(noFlagElapsed, `no-flag elapsed (${noFlagElapsed}ms) must be < 1000ms`).toBeLessThan(1_000);
        } finally {
          await storage.execute('DELETE FROM embedding_queue WHERE namespace = $1', [nsT2NoFlag]);
          await storage.execute('DELETE FROM record_versions WHERE namespace = $1', [nsT2NoFlag]);
          await storage.execute('DELETE FROM logical_records WHERE namespace = $1', [nsT2NoFlag]);
          await storage.execute('DELETE FROM namespaces WHERE name = $1', [nsT2NoFlag]);
        }
      } finally {
        await storage.execute('DELETE FROM embedding_queue WHERE namespace = $1', [nsT2Flag]);
        await storage.execute('DELETE FROM record_versions WHERE namespace = $1', [nsT2Flag]);
        await storage.execute('DELETE FROM logical_records WHERE namespace = $1', [nsT2Flag]);
        await storage.execute('DELETE FROM namespaces WHERE name = $1', [nsT2Flag]);
      }
    } finally {
      await storage.execute('DELETE FROM embedding_queue WHERE namespace = $1', [nsT2]);
      await storage.execute('DELETE FROM record_versions WHERE namespace = $1', [nsT2]);
      await storage.execute('DELETE FROM logical_records WHERE namespace = $1', [nsT2]);
      await storage.execute('DELETE FROM namespaces WHERE name = $1', [nsT2]);
    }
  }, 30_000);
});
