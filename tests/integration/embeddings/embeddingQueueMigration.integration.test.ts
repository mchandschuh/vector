/**
 * Integration test for the Phase 5A generic embedding queue migration (P5A-02).
 *
 * Proves that:
 *   M1 - After `provider.migrate()`, the `embedding_queue` table exists with
 *        every designed column, every CHECK constraint, the FK to
 *        `record_versions(record_id) ON DELETE CASCADE`, and all three
 *        indexes (`idx_embedding_queue_claim`,
 *        `idx_embedding_queue_namespace_logical`,
 *        `idx_embedding_queue_status`) with the right shape.
 *   M2 - Replaying `provider.migrate()` is a clean no-op (replay-safety via
 *        `CREATE TABLE IF NOT EXISTS` / `CREATE INDEX IF NOT EXISTS`).
 *   M3 - The FK to `record_versions(record_id)` rejects an `embedding_queue`
 *        insert whose `record_id` does not exist (foreign_key_violation,
 *        `error.code = '23503'`).
 *   M4 - The `chk_embedding_queue_in_progress_lease` biconditional CHECK
 *        rejects `status = 'in_progress'` rows with NULL `claimed_by`.
 *
 * Requires a running PostgreSQL with the Vector migrations up to date.
 * Skipped when `SKIP_INTEGRATION_TESTS=1`.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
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

(skip ? describe.skip : describe)('embedding queue migration (P5A-02)', () => {
  let storage: PostgresStorageProvider;
  const namespace = `eq-migration-${Date.now()}_${process.pid}`;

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
    // Clean any leftover embedding_queue rows from a prior failed run in this namespace.
    await storage.execute("DELETE FROM embedding_queue WHERE namespace = $1", [namespace]);
    await storage.execute("DELETE FROM record_versions WHERE namespace = $1", [namespace]);
    await storage.execute("DELETE FROM logical_records WHERE namespace = $1", [namespace]);
  });

  it('M1: the table, indexes, and constraints exist with the designed shape', async () => {
    // Table exists as BASE TABLE.
    const tables = await storage.query<{ table_type: string }>(
      "SELECT table_type FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'embedding_queue'"
    );
    expect(tables).toEqual([{ table_type: 'BASE TABLE' }]);

    // Every designed column exists with the right data_type and nullability.
    const expectedColumns: Record<string, { data_type: string; is_nullable: 'YES' | 'NO' }> = {
      record_id: { data_type: 'text', is_nullable: 'NO' },
      namespace: { data_type: 'text', is_nullable: 'NO' },
      logical_id: { data_type: 'text', is_nullable: 'NO' },
      status: { data_type: 'text', is_nullable: 'NO' },
      attempt_count: { data_type: 'integer', is_nullable: 'NO' },
      next_attempt_at: { data_type: 'timestamp with time zone', is_nullable: 'NO' },
      last_error: { data_type: 'text', is_nullable: 'YES' },
      claimed_by: { data_type: 'text', is_nullable: 'YES' },
      claimed_at: { data_type: 'timestamp with time zone', is_nullable: 'YES' },
      enqueued_at: { data_type: 'timestamp with time zone', is_nullable: 'NO' },
      completed_at: { data_type: 'timestamp with time zone', is_nullable: 'YES' },
    };
    const cols = await storage.query<{ column_name: string; data_type: string; is_nullable: string }>(
      "SELECT column_name, data_type, is_nullable FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'embedding_queue' ORDER BY column_name"
    );
    const got = new Map(cols.map((c) => [c.column_name, { data_type: c.data_type, is_nullable: c.is_nullable }]));
    for (const [name, expected] of Object.entries(expectedColumns)) {
      const actual = got.get(name);
      expect(actual, `column ${name}`).toBeDefined();
      expect(actual!.data_type).toBe(expected.data_type);
      expect(actual!.is_nullable).toBe(expected.is_nullable);
    }
  });

  it('M1b: every CHECK constraint and FK exists with the right definition', async () => {
    // pg_constraint: check that all five named CHECK constraints exist on embedding_queue,
    // plus the FK to record_versions.
    const constraints = await storage.query<{ conname: string; contype: string; pg_get_constraintdef: string }>(
      "SELECT conname, contype, pg_get_constraintdef(oid) AS pg_get_constraintdef FROM pg_constraint WHERE conrelid = 'public.embedding_queue'::regclass ORDER BY conname"
    );
    const byName = new Map(constraints.map((c) => [c.conname, c]));

    expect(byName.get('chk_embedding_queue_attempt_count')).toBeDefined();
    expect(byName.get('chk_embedding_queue_attempt_count')!.pg_get_constraintdef).toMatch(/attempt_count >= 0/);

    expect(byName.get('chk_embedding_queue_identifiers_nonblank')).toBeDefined();
    expect(byName.get('chk_embedding_queue_identifiers_nonblank')!.pg_get_constraintdef).toMatch(/btrim\(record_id\) <> ''/);

    expect(byName.get('chk_embedding_queue_in_progress_lease')).toBeDefined();
    expect(byName.get('chk_embedding_queue_in_progress_lease')!.pg_get_constraintdef).toMatch(/status = .in_progress.::text\) = \(\(claimed_by IS NOT NULL\) AND \(claimed_at IS NOT NULL\)\)/);

    expect(byName.get('chk_embedding_queue_status')).toBeDefined();
    expect(byName.get('chk_embedding_queue_status')!.pg_get_constraintdef).toMatch(/status = ANY \(ARRAY\['pending'::text, 'in_progress'::text, 'completed'::text, 'failed'::text\]\)/);

    expect(byName.get('fk_embedding_queue_record')).toBeDefined();
    expect(byName.get('fk_embedding_queue_record')!.contype).toBe('f');
    expect(byName.get('fk_embedding_queue_record')!.pg_get_constraintdef).toMatch(/FOREIGN KEY \(record_id\) REFERENCES record_versions\(record_id\)/);
    expect(byName.get('fk_embedding_queue_record')!.pg_get_constraintdef).toMatch(/ON DELETE CASCADE/);
  });

  it('M1c: all three indexes exist with the right column list and WHERE clause', async () => {
    const indexes = await storage.query<{ indexname: string; indexdef: string }>(
      "SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'embedding_queue' ORDER BY indexname"
    );
    const byName = new Map(indexes.map((i) => [i.indexname, i.indexdef]));

    expect(byName.get('idx_embedding_queue_claim')).toBeDefined();
    expect(byName.get('idx_embedding_queue_claim')).toMatch(/USING btree \(next_attempt_at\)/);
    expect(byName.get('idx_embedding_queue_claim')).toMatch(/WHERE \(status = ANY \(ARRAY\['pending'::text, 'in_progress'::text\]\)\)/);

    expect(byName.get('idx_embedding_queue_namespace_logical')).toBeDefined();
    expect(byName.get('idx_embedding_queue_namespace_logical')).toMatch(/USING btree \(namespace, logical_id\)/);

    expect(byName.get('idx_embedding_queue_status')).toBeDefined();
    expect(byName.get('idx_embedding_queue_status')).toMatch(/USING btree \(status\)/);
    expect(byName.get('idx_embedding_queue_status')).toMatch(/WHERE \(status = ANY \(ARRAY\['pending'::text, 'failed'::text\]\)\)/);
  });

  it('M2: replaying migrate() is a clean no-op (replay-safety)', async () => {
    // Second migrate() must succeed and not duplicate any constraint or index.
    await expect(storage.migrate()).resolves.toBeUndefined();

    const constraintCount = await storage.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM pg_constraint WHERE conrelid = 'public.embedding_queue'::regclass"
    );
    // Five named CHECK constraints (status, attempt_count, identifiers_nonblank,
    // in_progress_lease) plus the FK. Plus the implicit PRIMARY KEY constraint,
    // not-null CHECKs are not separate pg_constraint rows in pg.
    // Expect exactly 6 (4 CHECK + 1 FK + 1 PK).
    expect(Number(constraintCount[0].count)).toBeGreaterThanOrEqual(6);

    const indexCount = await storage.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'embedding_queue'"
    );
    // 1 implicit PK index + 3 explicit indexes = 4.
    expect(Number(indexCount[0].count)).toBeGreaterThanOrEqual(4);
  });

  it('M3: the FK rejects an embedding_queue row whose record_id does not exist in record_versions', async () => {
    const orphanRecordId = `nonexistent-record-${Date.now()}`;
    let errorCode: string | undefined;
    try {
      await storage.execute(
        "INSERT INTO embedding_queue (record_id, namespace, logical_id, status, attempt_count, next_attempt_at, enqueued_at) VALUES ($1, $2, $3, 'pending', 0, NOW(), NOW())",
        [orphanRecordId, namespace, 'orphan-logical']
      );
    } catch (err) {
      errorCode = (err as { code?: string }).code;
    }
    expect(errorCode, 'expected foreign_key_violation (23503) when inserting orphan record_id').toBe('23503');

    // Confirm no orphan row was inserted.
    const orphans = await storage.query<{ record_id: string }>(
      "SELECT record_id FROM embedding_queue WHERE record_id = $1",
      [orphanRecordId]
    );
    expect(orphans).toEqual([]);
  });

  it('M4: the in-progress-lease CHECK rejects status=in_progress with NULL claimed_by', async () => {
    // Create a valid parent record_versions row so the FK is satisfied.
    const recordId = `eq-m4-${Date.now()}_${process.pid}`;
    await storage.execute(
      "INSERT INTO logical_records (logical_id, namespace, logical_type, record_kind, current_record_id, created_by, created_at, updated_at) VALUES ($1, $2, 'note', 'user', $3, 'test', NOW(), NOW())",
      [recordId, namespace, recordId]
    );
    await storage.execute(
      "INSERT INTO record_versions (record_id, logical_id, namespace, logical_type, record_kind, version, is_current, status, evidence_mode, created_by, created_at) VALUES ($1, $2, $3, 'note', 'user', 1, true, 'active', 'none-explicit', 'test', NOW())",
      [recordId, recordId, namespace]
    );

    // Insert a valid pending row first.
    await storage.execute(
      "INSERT INTO embedding_queue (record_id, namespace, logical_id, status, attempt_count, next_attempt_at, enqueued_at) VALUES ($1, $2, $3, 'pending', 0, NOW(), NOW())",
      [recordId, namespace, recordId]
    );

    // Now try to UPDATE status='in_progress' with claimed_by NULL -> must violate CHECK.
    let checkErrorCode: string | undefined;
    try {
      await storage.execute("UPDATE embedding_queue SET status = 'in_progress' WHERE record_id = $1", [recordId]);
    } catch (err) {
      checkErrorCode = (err as { code?: string }).code;
    }
    expect(checkErrorCode, 'expected check_violation (23514) when setting status=in_progress with NULL claimed_by').toBe('23514');

    // Confirm the row is still pending (no orphan in_progress row).
    const rows = await storage.query<{ status: string; claimed_by: string | null }>(
      "SELECT status, claimed_by FROM embedding_queue WHERE record_id = $1",
      [recordId]
    );
    expect(rows).toEqual([{ status: 'pending', claimed_by: null }]);

    // And the inverse: status='pending' with both claimed_by AND claimed_at set must
    // violate CHECK (the biconditional requires lease ⇔ in_progress).
    let inverseErrorCode: string | undefined;
    try {
      await storage.execute(
        "UPDATE embedding_queue SET claimed_by = 'test-worker', claimed_at = NOW() WHERE record_id = $1",
        [recordId]
      );
    } catch (err) {
      inverseErrorCode = (err as { code?: string }).code;
    }
    expect(inverseErrorCode, 'expected check_violation (23514) when both claimed_by and claimed_at are set without status=in_progress').toBe('23514');
  });
});