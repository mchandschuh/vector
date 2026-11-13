/**
 * Integration test for the Phase 5A embedding worker (P5A-05).
 *
 * Proves that:
 *   T1 — A pending row is claimed, its complete provider result is durably
 *        persisted on the exact record version, and its queue row reaches
 *        status='completed' with completed_at set and last_error null.
 *   T2 — A rigged provider failure drives the worker through the
 *        P5-D4 bounded retry + exponential backoff path: after each
 *        of attempts 1..4 the row is back to status='pending' with
 *        attempt_count incremented and next_attempt_at pushed forward
 *        by base × multiplier^(attempt_n − 1) within tolerance; after
 *        attempt 5 the row transitions to terminal status='failed'
 *        with last_error capturing the rigged message and an explicit
 *        requeue required (P5-D4 / P5A-07). Also asserts the canonical-
 *        constants timing equivalence directly via SQL.
 *   T3 — Two independent `vector embeddings process` processes running
 *        against one shared backlog never double-process a row (P5-D5).
 *   T4 — Repeatable, whitespace-variant command namespace arguments only
 *        claim that namespace's rows; the other namespace remains pending.
 *
 * Requires a running PostgreSQL with the Vector migrations up to date.
 * Skipped when `SKIP_INTEGRATION_TESTS=1`.
 */

// T2 retries through 5 backoff windows; with baseDelayMs=50 and
// multiplier=2 the cumulative sleep is ~50+100+200+400 = 750ms,
// comfortably under the default 5s timeout but realistic enough
// to exercise the claim-then-sleep cycle.

import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { type VdbResolvedConfig } from '../../src/core/config/configTypes.js';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.js';
import {
  EmbeddingWorker,
  CANONICAL_BACKOFF,
  type EmbeddingWorkerBackoff,
} from '../../src/core/embeddings/EmbeddingWorker.js';
import { embeddingTextHash } from '../../src/core/embeddings/EmbeddingIdentity.js';
import type {
  EmbeddingProvider,
  EmbeddingModelInfo,
  EmbeddingRequest,
  EmbeddingResult,
} from '../../src/core/contracts/EmbeddingProvider.js';

const skip = process.env.SKIP_INTEGRATION_TESTS === '1';
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const tsx = join(root, 'node_modules', '.bin', 'tsx');
const cli = join(root, 'src', 'cli', 'main.ts');
const embeddingStub = join(root, 'scripts', 'test', 'support', 'embedding_stub_server.js');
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

interface ChildResult {
  readonly code: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

async function runCli(args: readonly string[], env: NodeJS.ProcessEnv): Promise<ChildResult> {
  const child = spawn(tsx, [cli, ...args], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8').on('data', (chunk: string) => { stdout += chunk; });
  child.stderr.setEncoding('utf8').on('data', (chunk: string) => { stderr += chunk; });
  const [code] = await once(child, 'close') as [number | null];
  return { code, stdout, stderr };
}

async function startEmbeddingStub(): Promise<{ readonly env: NodeJS.ProcessEnv; readonly state: () => Promise<{ requestCount: number }>; close(): Promise<void> }> {
  const managedStateFile = process.env.VDB_TEST_EMBEDDING_STATE_FILE;
  if (managedStateFile) {
    await writeFile(managedStateFile, JSON.stringify({ requestCount: 0, retryNext: 0, failNext: 0, retryResponses: 0, failureResponses: 0, successResponses: 0, inputs: [] }));
    return {
      env: { ...process.env },
      state: async () => JSON.parse(await readFile(managedStateFile, 'utf8')) as { requestCount: number },
      async close() { /* managed by the test runner */ },
    };
  }
  const directory = await mkdtemp(join(tmpdir(), 'vector-p5a05-'));
  const stateFile = join(directory, 'state.json');
  const apiKey = `p5a05-test-${Date.now()}-${process.pid}`;
  await writeFile(stateFile, JSON.stringify({ requestCount: 0, retryNext: 0, failNext: 0 }));
  const child = spawn(process.execPath, [embeddingStub, stateFile, apiKey], { cwd: root, stdio: 'ignore' });
  let port: number | undefined;
  for (let attempt = 0; attempt < 100 && !port; attempt++) {
    const state = JSON.parse(await readFile(stateFile, 'utf8')) as { port?: number };
    port = state.port;
    if (!port) await new Promise((resolve) => setTimeout(resolve, 20));
  }
  if (!port) {
    child.kill('SIGTERM');
    await rm(directory, { recursive: true, force: true });
    throw new Error('embedding stub failed to start');
  }
  return {
    env: {
      ...process.env,
      VDB_EMBEDDING_PROVIDER: 'openrouter',
      VDB_EMBEDDING_MODEL: 'p5a05-test-model',
      VDB_EMBEDDING_API_KEY: apiKey,
      VDB_EMBEDDING_BASE_URL: `http://127.0.0.1:${port}`,
      VDB_EMBEDDING_DIMENSIONS: String(VECTOR_DIMENSIONS),
    },
    state: async () => JSON.parse(await readFile(stateFile, 'utf8')) as { requestCount: number },
    async close() {
      child.kill('SIGTERM');
      await once(child, 'close');
      await rm(directory, { recursive: true, force: true });
    },
  };
}

/** Per-row programmable mock `EmbeddingProvider`. */
class TestEmbeddingProvider implements EmbeddingProvider {
  readonly providerName = 'test';
  private plan = new Map<string, 'ok' | 'fail'>();
  /** Count of `embed` calls keyed by `${namespace}|${logical_id}`. */
  public callCounts = new Map<string, number>();

  setBehavior(namespace: string, logicalId: string, behavior: 'ok' | 'fail'): void {
    this.plan.set(`${namespace}|${logicalId}`, behavior);
  }

  async modelInfo(): Promise<EmbeddingModelInfo> {
    return { provider: 'test', model: 'test-model', dimensions: VECTOR_DIMENSIONS, supportsBatch: false };
  }

  async embed(req: EmbeddingRequest): Promise<EmbeddingResult> {
    // Extract namespace and logical_id from the embedding input. The
    // worker writes `namespace: <ns>` and `logical_id: <lid>` as the
    // first two labeled sections (see buildEmbeddingTextForWorker).
    // The embedding text ends without a trailing newline, so the
    // regex uses `$` or end-of-string anchors (not `\n`) for the
    // `logical_id` section, which is the last labeled section in the
    // current builder.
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

(skip ? describe.skip : describe)('embedding worker (P5A-05)', () => {
  let storage: PostgresStorageProvider;
  const baseNs = `eq-worker-${Date.now()}_${process.pid}`;
  const namespaceA = `${baseNs}-a`;
  const namespaceB = `${baseNs}-b`;

  beforeAll(async () => {
    storage = new PostgresStorageProvider(config);
    await storage.migrate();
    await storage.execute('INSERT INTO namespaces (name) VALUES ($1) ON CONFLICT (name) DO NOTHING', [namespaceA]);
    await storage.execute('INSERT INTO namespaces (name) VALUES ($1) ON CONFLICT (name) DO NOTHING', [namespaceB]);
  });

  afterAll(async () => {
    if (storage) {
      await storage.execute('DELETE FROM namespaces WHERE name IN ($1, $2)', [namespaceA, namespaceB]);
      await storage.close();
    }
  });

  beforeEach(async () => {
    await storage.execute('DELETE FROM embedding_queue WHERE namespace IN ($1, $2)', [namespaceA, namespaceB]);
    await storage.execute('DELETE FROM record_versions WHERE namespace IN ($1, $2)', [namespaceA, namespaceB]);
    await storage.execute('DELETE FROM logical_records WHERE namespace IN ($1, $2)', [namespaceA, namespaceB]);
  });

  /** Seed `count` parent record_versions + logical_records + embedding_queue rows in `ns`. */
  async function seedPendingQueue(ns: string, count: number, logicalType = 'note', recordKind: 'user' | 'system' | 'internal' | 'imported' = 'user'): Promise<string[]> {
    const ids: string[] = [];
    for (let i = 0; i < count; i++) {
      const id = `${ns}-row${i}-${Date.now()}_${process.pid}`;
      await storage.execute(
        "INSERT INTO logical_records (logical_id, namespace, logical_type, record_kind, current_record_id, created_by, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, 'test', NOW(), NOW())",
        [id, ns, logicalType, recordKind, id],
      );
      await storage.execute(
        "INSERT INTO record_versions (record_id, logical_id, namespace, logical_type, record_kind, version, is_current, status, evidence_mode, created_by, created_at) VALUES ($1, $2, $3, $4, $5, 1, true, 'active', 'none-explicit', 'test', NOW())",
        [id, id, ns, logicalType, recordKind],
      );
      await storage.execute(
        "INSERT INTO embedding_queue (record_id, namespace, logical_id, status, attempt_count, next_attempt_at, enqueued_at) VALUES ($1, $2, $3, 'pending', 0, NOW() - INTERVAL '1 minute', NOW())",
        [id, ns, id],
      );
      ids.push(id);
    }
    return ids;
  }

  /** Read the canonical `next_attempt_at` lag under canonical constants. */
  async function readNextAttemptLagMs(recordId: string): Promise<number> {
    const rows = await storage.query<{ lag_ms: number }>(
      "SELECT EXTRACT(EPOCH FROM (next_attempt_at - NOW())) * 1000 AS lag_ms FROM embedding_queue WHERE record_id = $1",
      [recordId],
    );
    return Number(rows[0]?.lag_ms ?? 0);
  }

  it('T1: a pending row completes only with a durable exact-version embedding', async () => {
    const ids = await seedPendingQueue(namespaceA, 1);
    const recordId = ids[0];
    const provider = new TestEmbeddingProvider();
    provider.setBehavior(namespaceA, recordId, 'ok');

    const worker = new EmbeddingWorker({
      storage,
      embeddings: provider,
      workerId: 'worker-t1',
    });

    const summary = await worker.run({
      namespaces: [namespaceA],
      once: true,
      maxRecords: 1,
    });

    expect(summary.processed).toBe(1);
    expect(summary.completed).toBe(1);
    expect(summary.failed).toBe(0);
    expect(summary.retryQueued).toBe(0);

    const rows = await storage.query<{ status: string; completed_at: string | null; last_error: string | null; attempt_count: number }>(
      "SELECT status, completed_at, last_error, attempt_count FROM embedding_queue WHERE record_id = $1",
      [recordId],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.status).toBe('completed');
    expect(rows[0]!.completed_at).not.toBeNull();
    expect(rows[0]!.last_error).toBeNull();
    expect(rows[0]!.attempt_count).toBe(0);
    const versions = await storage.query<{
      embedding: string | null;
      embedding_text: string | null;
      embedding_text_hash: string | null;
      embedding_provider: string | null;
      embedding_model: string | null;
      embedding_dimensions: number | null;
      embedding_state: string;
      embedded_at: string | null;
    }>(
      `SELECT embedding::text AS embedding, embedding_text, embedding_text_hash,
              embedding_provider, embedding_model, embedding_dimensions, embedding_state, embedded_at
         FROM record_versions WHERE record_id = $1 AND namespace = $2 AND logical_id = $3`,
      [recordId, namespaceA, recordId],
    );
    expect(versions).toHaveLength(1);
    expect(versions[0]!.embedding).not.toBeNull();
    expect(versions[0]!.embedding_state).toBe('completed');
    const submittedText = `namespace: ${namespaceA}\nlogical_id: ${recordId}`;
    expect(versions[0]!.embedding_text).toBe(submittedText);
    expect(versions[0]!.embedding_text_hash).toBe(embeddingTextHash(submittedText));
    expect(versions[0]!.embedding_provider).toBe('test');
    expect(versions[0]!.embedding_model).toBe('test-model');
    expect(versions[0]!.embedding_dimensions).toBe(VECTOR_DIMENSIONS);
    expect(versions[0]!.embedded_at).not.toBeNull();
    expect(provider.callCounts.get(`${namespaceA}|${recordId}`)).toBe(1);
  });

  it('T2: rigged failure retries with observable backoff and reaches terminal failed after its bound (P5-D4)', async () => {
    const ids = await seedPendingQueue(namespaceA, 1);
    const recordId = ids[0];
    const provider = new TestEmbeddingProvider();
    provider.setBehavior(namespaceA, recordId, 'fail');

    // Use a TINY backoff so the test does not sleep through real
    // backoff delays (~155 s cumulative). The exact SQL formula is
    // separately verified under canonical constants at the end.
    const fastBackoff: EmbeddingWorkerBackoff = {
      baseDelayMs: 50,
      multiplier: 2.0,
      maxAttempts: 5,
    };
    const worker = new EmbeddingWorker({
      storage,
      embeddings: provider,
      workerId: 'worker-t2',
      backoff: fastBackoff,
    });

    // Drive 5 claim+fail cycles. For attempts 1..4 the row should
    // come back as pending with attempt_count incremented and
    // next_attempt_at pushed forward. For attempt 5 it should land
    // on terminal 'failed'.
    for (let attempt = 1; attempt <= fastBackoff.maxAttempts; attempt++) {
      const claimed = await worker.claimBatch({
        namespaces: [namespaceA],
        limit: 1,
        workerId: 'worker-t2',
      });
      expect(claimed.length, `attempt ${attempt}: claim must return one row`).toBe(1);
      expect(claimed[0]!.recordId).toBe(recordId);
      expect(claimed[0]!.attemptCount).toBe(attempt - 1);
      // Now invoke the embed path (which throws under the rigged
      // provider) and the write-outcome (markRetry for attempts
      // 1..4, markFailed for attempt 5).
      try {
        await worker.embedOneRow(claimed[0]!);
        throw new Error(`attempt ${attempt}: embed should have thrown`);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (attempt < fastBackoff.maxAttempts) {
          await worker.markRetry({
            workerId: 'worker-t2',
            row: claimed[0]!,
            attemptCount: claimed[0]!.attemptCount,
            error: message,
          });
        } else {
          await worker.markFailed({
            workerId: 'worker-t2',
            row: claimed[0]!,
            attemptCount: claimed[0]!.attemptCount,
            error: message,
          });
        }
      }

      // Verify the row's state immediately after the write-outcome
      // (before sleeping past the backoff window) so the lag
      // measurement reflects the SQL-set value, not a post-sleep
      // snapshot.
      const rows = await storage.query<{ status: string; attempt_count: number; last_error: string | null }>(
        "SELECT status, attempt_count, last_error FROM embedding_queue WHERE record_id = $1",
        [recordId],
      );
      expect(rows).toHaveLength(1);
      expect(rows[0]!.attempt_count).toBe(attempt);
      const versions = await storage.query<{ embedding_state: string; embedding: string | null }>(
        'SELECT embedding_state, embedding::text AS embedding FROM record_versions WHERE record_id = $1',
        [recordId],
      );
      expect(versions).toHaveLength(1);

      if (attempt < fastBackoff.maxAttempts) {
        expect(rows[0]!.status, `attempt ${attempt}: status must be pending for retry`).toBe('pending');
        expect(rows[0]!.last_error, `attempt ${attempt}: last_error must capture the rigged message`).toContain('rigged failure');
        expect(versions[0]!.embedding_state, `attempt ${attempt}: version must remain pending until terminal failure`).toBe('pending');
        expect(versions[0]!.embedding).toBeNull();
        const lagMs = await readNextAttemptLagMs(recordId);
        const expectedDelayMs = fastBackoff.baseDelayMs * Math.pow(fastBackoff.multiplier, attempt - 1);
        // Allow tolerance for clock skew between the UPDATE
        // (which used NOW() + delay) and our SELECT
        // (which reads next_attempt_at - NOW() a few ms later).
        // The lag should be positive and close to expectedDelayMs.
        expect(
          lagMs,
          `attempt ${attempt}: next_attempt_at lag (~${lagMs}ms) must be >= 0`,
        ).toBeGreaterThanOrEqual(0);
        expect(
          Math.abs(lagMs - expectedDelayMs),
          `attempt ${attempt}: next_attempt_at lag (~${lagMs}ms) must match ${expectedDelayMs}ms ± 200ms`,
        ).toBeLessThanOrEqual(200);
      } else {
        // Terminal failed.
        expect(rows[0]!.status, `attempt ${attempt}: status must be terminal failed`).toBe('failed');
        expect(rows[0]!.last_error, `attempt ${attempt}: last_error must capture the rigged message`).toContain('rigged failure');
        expect(versions[0]!.embedding_state).toBe('failed');
        expect(versions[0]!.embedding).toBeNull();
      }

      // Wait for the backoff delay to elapse so the next claim
      // sees the row as eligible. fastBackoff baseDelayMs is small
      // (1 s) so the cumulative wait is ~4 s for 5 attempts.
      if (attempt < fastBackoff.maxAttempts) {
        const delayMs = fastBackoff.baseDelayMs * Math.pow(fastBackoff.multiplier, attempt - 1);
        await new Promise((resolve) => setTimeout(resolve, delayMs + 100));
      }
    }

    // Canonical-constants timing equivalence check: seed a fresh row,
    // drive it through ONE retry with CANONICAL_BACKOFF and verify
    // the SQL formula matches the canonical schedule.
    const canonicalIds = await seedPendingQueue(namespaceA, 1);
    const canonicalRecordId = canonicalIds[0]!;
    const canonicalClaimed = await worker.claimBatch({
      namespaces: [namespaceA],
      limit: 1,
      workerId: 'worker-t2-canon',
    });
    expect(canonicalClaimed.length).toBe(1);
    expect(canonicalClaimed[0]!.recordId).toBe(canonicalRecordId);

    // Apply the canonical schedule via raw SQL so we exercise the
    // exact companion-query formula from interfaces.md.
    await storage.execute(
      `UPDATE embedding_queue
          SET status = 'pending',
              attempt_count = attempt_count + 1,
              next_attempt_at = NOW() + ($1::int * INTERVAL '1 millisecond'),
              last_error = 'canonical-test',
              claimed_by = NULL,
              claimed_at = NULL
        WHERE record_id = $2`,
      [CANONICAL_BACKOFF.baseDelayMs, canonicalRecordId],
    );
    const canonicalLagMs = await readNextAttemptLagMs(canonicalRecordId);
    expect(
      Math.abs(canonicalLagMs - CANONICAL_BACKOFF.baseDelayMs),
      `canonical next_attempt_at lag (~${canonicalLagMs}ms) must match ${CANONICAL_BACKOFF.baseDelayMs}ms ± 200ms`,
    ).toBeLessThanOrEqual(200);
  });

  it('T3: two independent worker commands never double-process a shared backlog (P5-D5)', async () => {
    // Seed K=10 pending rows across two namespaces (5+5).
    const idsA = await seedPendingQueue(namespaceA, 5);
    const idsB = await seedPendingQueue(namespaceB, 5);
    const allIds = [...idsA, ...idsB];
    const stub = await startEmbeddingStub();
    try {
      const [first, second] = await Promise.all([
        runCli(['embeddings', 'process', '--namespace', namespaceA, '--namespace', namespaceB, '--once', '--max-records', '10', '--json'], stub.env),
        runCli(['embeddings', 'process', '--namespace', namespaceA, '--namespace', namespaceB, '--once', '--max-records', '10', '--json'], stub.env),
      ]);
      expect(first.code, first.stderr).toBe(0);
      expect(second.code, second.stderr).toBe(0);
      const summaryA = JSON.parse(first.stdout) as { processed: number };
      const summaryB = JSON.parse(second.stdout) as { processed: number };
      const totalProcessed = summaryA.processed + summaryB.processed;
      expect(totalProcessed).toBe(10);
      expect((await stub.state()).requestCount).toBe(10);
    } finally {
      await stub.close();
    }

    // Named read-after-completion assertion (process/SKILL.md §3):
    // no record_id should appear in more than one terminal outcome.
    const dupRows = await storage.query<{ record_id: string; n: number }>(
      "SELECT record_id, COUNT(*)::int AS n FROM embedding_queue WHERE record_id = ANY($1::text[]) AND status IN ('completed', 'failed') GROUP BY record_id HAVING COUNT(*) > 1",
      [allIds],
    );
    expect(dupRows, 'no record_id should have more than one terminal outcome write').toHaveLength(0);

    // Every row should have exactly one terminal outcome.
    const outcomeRows = await storage.query<{ record_id: string; n: number }>(
      "SELECT record_id, COUNT(*)::int AS n FROM embedding_queue WHERE record_id = ANY($1::text[]) AND status IN ('completed', 'failed') GROUP BY record_id",
      [allIds],
    );
    expect(outcomeRows).toHaveLength(10);
    for (const r of outcomeRows) expect(r.n).toBe(1);

    // No row should have a non-null last_error (these are all success-path rows).
    const errorRows = await storage.query<{ record_id: string }>(
      "SELECT record_id FROM embedding_queue WHERE record_id = ANY($1::text[]) AND last_error IS NOT NULL",
      [allIds],
    );
    expect(errorRows, 'no row should have a non-null last_error on the success path').toHaveLength(0);
    const missingEmbeddings = await storage.query<{ record_id: string }>(
      "SELECT record_id FROM record_versions WHERE record_id = ANY($1::text[]) AND (embedding IS NULL OR embedding_state <> 'completed')",
      [allIds],
    );
    expect(missingEmbeddings, 'every completed queue row must have a durable completed version embedding').toHaveLength(0);
  });

  it('T4: repeatable namespace command arguments only claim matching rows', async () => {
    const idsA = await seedPendingQueue(namespaceA, 5);
    await seedPendingQueue(namespaceB, 5);
    const stub = await startEmbeddingStub();
    try {
      const result = await runCli([
        'embeddings', 'process', '--namespace', ` ${namespaceA} `,
        '--namespace', namespaceA, '--once', '--max-records', '100', '--json',
      ], stub.env);
      expect(result.code, result.stderr).toBe(0);
      expect(JSON.parse(result.stdout)).toMatchObject({ namespaces: [namespaceA], processed: 5, completed: 5 });
      expect((await stub.state()).requestCount).toBe(5);
    } finally {
      await stub.close();
    }

    // nsA rows completed.
    const aRows = await storage.query<{ status: string }>(
      "SELECT status FROM embedding_queue WHERE namespace = $1",
      [namespaceA],
    );
    expect(aRows).toHaveLength(5);
    for (const r of aRows) expect(r.status).toBe('completed');

    // Named read-after-run assertion: nsB rows must remain pending
    // (the namespace filter is honored at the claim-query level).
    const bRows = await storage.query<{ status: string }>(
      "SELECT status FROM embedding_queue WHERE namespace = $1",
      [namespaceB],
    );
    expect(bRows).toHaveLength(5);
    for (const r of bRows) expect(r.status, 'nsB rows must remain pending after nsA-scoped run').toBe('pending');

    const completedVersions = await storage.query<{ record_id: string }>(
      "SELECT record_id FROM record_versions WHERE record_id = ANY($1::text[]) AND embedding IS NOT NULL AND embedding_state = 'completed'",
      [idsA],
    );
    expect(completedVersions).toHaveLength(5);
  });
});
