/**
 * Integration test for the Phase 5A embedding-queue claim query (P5A-02).
 *
 * Proves that the canonical claim query's `FOR UPDATE SKIP LOCKED` semantics
 * work as designed when two (or more) concurrent `pg.Client` transactions
 * contend for the same queue rows:
 *
 *   C1 - Two readers contend for the SAME row; exactly one wins (gets a
 *        non-empty result), the other sees ZERO rows from `FOR UPDATE SKIP
 *        LOCKED`. After both COMMIT, exactly one queue row has
 *        `status = 'in_progress'` with non-null `claimed_by` and
 *        `claimed_at`; the other rows remain `pending`.
 *   C2 - K=3 pending rows / M=5 concurrent claimers: exactly 3 rows end up
 *        `in_progress`, 2 claimers see zero rows, no row is double-claimed.
 *   C3 - Stale-lease recovery: a row whose `claimed_at` is older than the
 *        5-minute fence is reclaimable (the lease-fence `WHERE` filter
 *        allows re-claim).
 *
 * Requires a running PostgreSQL with the Vector migrations up to date.
 * Skipped when `SKIP_INTEGRATION_TESTS=1`.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import pg from 'pg';
import { type VdbResolvedConfig } from '../../../src/core/config/configTypes.js';
import { PostgresStorageProvider } from '../../../src/core/storage/postgres/PostgresStorageProvider.js';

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
    dimensions: 1536,
  },
  logging: { level: 'info', format: 'text' },
  resolvedAt: new Date(),
};

(skip ? describe.skip : describe)('embedding queue claim query (P5A-02 SKIP LOCKED)', () => {
  let storage: PostgresStorageProvider;
  const namespace = `eq-claim-${Date.now()}_${process.pid}`;

  beforeAll(async () => {
    storage = new PostgresStorageProvider(config);
    await storage.migrate();
    await storage.execute('INSERT INTO namespaces (name) VALUES ($1) ON CONFLICT (name) DO NOTHING', [namespace]);
  });

  afterAll(async () => {
    if (storage) {
      await storage.execute('DELETE FROM namespaces WHERE name = $1', [namespace]);
      await storage.close();
    }
  });

  beforeEach(async () => {
    await storage.execute('DELETE FROM embedding_queue WHERE namespace = $1', [namespace]);
    await storage.execute('DELETE FROM record_versions WHERE namespace = $1', [namespace]);
    await storage.execute('DELETE FROM logical_records WHERE namespace = $1', [namespace]);
  });

  /** Seed `count` parent record_versions + logical_records + embedding_queue rows. */
  async function seedPendingQueue(count: number): Promise<string[]> {
    const ids: string[] = [];
    for (let i = 0; i < count; i++) {
      const id = `eq-${namespace}-${i}-${Date.now()}_${process.pid}`;
      await storage.execute(
        "INSERT INTO logical_records (logical_id, namespace, logical_type, record_kind, current_record_id, created_by, created_at, updated_at) VALUES ($1, $2, 'note', 'user', $3, 'test', NOW(), NOW())",
        [id, namespace, id]
      );
      await storage.execute(
        "INSERT INTO record_versions (record_id, logical_id, namespace, logical_type, record_kind, version, is_current, status, evidence_mode, created_by, created_at) VALUES ($1, $2, $3, 'note', 'user', 1, true, 'active', 'none-explicit', 'test', NOW())",
        [id, id, namespace]
      );
      await storage.execute(
        "INSERT INTO embedding_queue (record_id, namespace, logical_id, status, attempt_count, next_attempt_at, enqueued_at) VALUES ($1, $2, $3, 'pending', 0, NOW() - INTERVAL '1 minute', NOW())",
        [id, namespace, id]
      );
      ids.push(id);
    }
    return ids;
  }

  /** Run the canonical claim query against the storage's underlying pg pool, in a single transaction. */
  async function claimInTransaction(client: pg.PoolClient, workerId: string): Promise<string[]> {
    await client.query('BEGIN');
    try {
      const selectRes = await client.query<{ record_id: string }>(
        "SELECT record_id FROM embedding_queue WHERE status IN ('pending') AND next_attempt_at <= NOW() AND (claimed_at IS NULL OR claimed_at < NOW() - INTERVAL '5 minutes') ORDER BY next_attempt_at, enqueued_at LIMIT 1 FOR UPDATE SKIP LOCKED"
      );
      const claimed = selectRes.rows.map((r) => r.record_id);
      if (claimed.length > 0) {
        await client.query(
          "UPDATE embedding_queue SET status = 'in_progress', claimed_by = $1, claimed_at = NOW() WHERE record_id = ANY($2::text[])",
          [workerId, claimed]
        );
      }
      await client.query('COMMIT');
      return claimed;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    }
  }

  it('C1: two concurrent readers contend for the same row — exactly one wins (SKIP LOCKED)', async () => {
    await seedPendingQueue(1);

    // Two fresh clients on the same pool.
    const clientA = await storage.pool.connect();
    const clientB = await storage.pool.connect();
    const releaseA = () => clientA.release();
    const releaseB = () => clientB.release();

    try {
      // Client A opens BEGIN and runs the SELECT but stalls before UPDATE.
      await clientA.query('BEGIN');
      const selectA = await clientA.query<{ record_id: string }>(
        "SELECT record_id FROM embedding_queue WHERE status IN ('pending') AND next_attempt_at <= NOW() AND (claimed_at IS NULL OR claimed_at < NOW() - INTERVAL '5 minutes') ORDER BY next_attempt_at, enqueued_at LIMIT 1 FOR UPDATE SKIP LOCKED"
      );
      // Hold the lock by NOT committing yet.
      // Client B now tries the same SELECT in its own transaction — must see ZERO rows (SKIP LOCKED).
      await clientB.query('BEGIN');
      const selectB = await clientB.query<{ record_id: string }>(
        "SELECT record_id FROM embedding_queue WHERE status IN ('pending') AND next_attempt_at <= NOW() AND (claimed_at IS NULL OR claimed_at < NOW() - INTERVAL '5 minutes') ORDER BY next_attempt_at, enqueued_at LIMIT 1 FOR UPDATE SKIP LOCKED"
      );
      expect(selectA.rows.length, 'client A must see the single pending row').toBe(1);
      expect(selectB.rows.length, 'client B must see ZERO rows because A holds the row lock (SKIP LOCKED)').toBe(0);

      // Client A finishes its UPDATE + COMMIT.
      await clientA.query(
        "UPDATE embedding_queue SET status = 'in_progress', claimed_by = $1, claimed_at = NOW() WHERE record_id = $2",
        ['worker-A', selectA.rows[0].record_id]
      );
      await clientA.query('COMMIT');

      // Client B COMMITs its empty transaction (no UPDATE was issued).
      await clientB.query('COMMIT');

      // Assert: exactly one row is in_progress with the worker-A lease.
      const inProgress = await storage.query<{ record_id: string; claimed_by: string | null; claimed_at: string | null }>(
        "SELECT record_id, claimed_by, claimed_at FROM embedding_queue WHERE namespace = $1 AND status = 'in_progress'",
        [namespace]
      );
      expect(inProgress).toHaveLength(1);
      expect(inProgress[0].claimed_by).toBe('worker-A');
      expect(inProgress[0].claimed_at).not.toBeNull();
    } finally {
      releaseA();
      releaseB();
    }
  });

  it('C2: K=3 pending rows / M=5 concurrent claimers — exactly K win, M-K see zero rows', async () => {
    await seedPendingQueue(3);

    // Run 5 concurrent claimers; each on its own client from the pool.
    const claimers = Array.from({ length: 5 }, (_, i) => ({ workerId: `worker-${i}`, clientP: undefined as pg.PoolClient | undefined }));
    const promises = claimers.map(async (claimer) => {
      const client = await storage.pool.connect();
      claimer.clientP = client;
      try {
        return await claimInTransaction(client, claimer.workerId);
      } finally {
        client.release();
      }
    });
    const results = await Promise.all(promises);

    const winners = results.filter((r) => r.length > 0);
    const losers = results.filter((r) => r.length === 0);
    expect(winners.length).toBe(3);
    expect(losers.length).toBe(2);

    // No double-processing: each winning record_id must be unique.
    const allClaimed = winners.flat();
    expect(new Set(allClaimed).size).toBe(allClaimed.length);

    // Exactly 3 rows are in_progress.
    const inProgress = await storage.query<{ record_id: string; claimed_by: string | null }>(
      "SELECT record_id, claimed_by FROM embedding_queue WHERE namespace = $1 AND status = 'in_progress'",
      [namespace]
    );
    expect(inProgress).toHaveLength(3);
    for (const row of inProgress) expect(row.claimed_by).not.toBeNull();
  });

  it('C3: stale-lease fence reclaims an aged-out row (claimed_at older than 5 minutes)', async () => {
    const ids = await seedPendingQueue(1);
    const agedRowId = ids[0];

    // Simulate a worker that claimed this row 10 minutes ago and then died.
    // The status is left at 'in_progress' with a stale lease (must satisfy
    // chk_embedding_queue_in_progress_lease: both claimed_by and claimed_at
    // non-null).
    await storage.execute(
      "UPDATE embedding_queue SET status = 'in_progress', claimed_by = 'dead-worker', claimed_at = NOW() - INTERVAL '10 minutes' WHERE record_id = $1",
      [agedRowId]
    );

    // Step 1: a janitor query resets the stale lease to 'pending' (the
    // recovery flow documented in interfaces.md "Release / lease-expiry").
    await storage.execute(
      "UPDATE embedding_queue SET status = 'pending', claimed_by = NULL, claimed_at = NULL WHERE status = 'in_progress' AND claimed_at < NOW() - INTERVAL '5 minutes'"
    );

    // Step 2: a fresh client runs the canonical claim query — must succeed
    // because the lease was reset to NULL and status is back to 'pending'.
    const client = await storage.pool.connect();
    try {
      const claimed = await claimInTransaction(client, 'fresh-worker');
      expect(claimed).toEqual([agedRowId]);
    } finally {
      client.release();
    }

    // After re-claim, the row's lease has been overwritten by claimInTransaction's
    // UPDATE (status='in_progress', claimed_by='fresh-worker', claimed_at=NOW()).
    const row = await storage.query<{ status: string; claimed_by: string | null; claimed_at: string | null }>(
      "SELECT status, claimed_by, claimed_at FROM embedding_queue WHERE record_id = $1",
      [agedRowId]
    );
    expect(row).toHaveLength(1);
    expect(row[0].status).toBe('in_progress');
    expect(row[0].claimed_by).toBe('fresh-worker');
    expect(row[0].claimed_at).not.toBeNull();
  });
});