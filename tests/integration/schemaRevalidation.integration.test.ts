import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { VdbResolvedConfig } from '../../src/core/config/configTypes.js';
import { SchemaCompatibilityError, SchemaRevalidationService } from '../../src/core/schemas/SchemaRevalidationService.js';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.js';

const skip = process.env.SKIP_INTEGRATION_TESTS === '1';
const config: VdbResolvedConfig = { provider: 'postgresql', database: { host: process.env.VDB_DB_HOST || 'localhost', port: Number(process.env.VDB_DB_PORT || 5432), database: process.env.VDB_DB_NAME || 'vdb_test', user: process.env.VDB_DB_USER || 'postgres', password: process.env.VDB_DB_PASSWORD || '', ssl: process.env.VDB_DB_SSL === 'true' }, embedding: { provider: 'openrouter', model: 'test', apiKey: 'test', dimensions: 1536 }, logging: { level: 'info', format: 'text' }, resolvedAt: new Date() };
const candidate = { targetLogicalType: 'governed-task', schemaFormat: 'json-schema' as const, schemaDialect: 'https://json-schema.org/draft/2020-12/schema', jsonSchema: { type: 'object', required: ['title'], properties: { title: { type: 'string' } } } };

(skip ? describe.skip : describe)('schema revalidation persistence', () => {
  let storage: PostgresStorageProvider;
  beforeAll(async () => { storage = new PostgresStorageProvider(config); await storage.migrate(); });
  afterAll(async () => storage.close());
  beforeEach(async () => {
    await storage.execute(`DELETE FROM schema_revalidation_findings`);
    await storage.execute(`DELETE FROM schema_revalidation_reports`);
    await storage.execute(`DELETE FROM record_versions WHERE namespace = 'schema-revalidation-test'`);
    await storage.execute(`DELETE FROM logical_records WHERE namespace = 'schema-revalidation-test'`);
    await storage.execute(`DELETE FROM namespaces WHERE name = 'schema-revalidation-test'`);
    await storage.execute(`INSERT INTO namespaces (name) VALUES ('schema-revalidation-test')`);
  });

  it('persists a quarantined finding and leaves the governed immutable record unchanged', async () => {
    await storage.execute(`INSERT INTO logical_records (logical_id, namespace, logical_type, record_kind, current_record_id, latest_version, created_at, created_by, updated_at) VALUES ('task-1','schema-revalidation-test','governed-task','user','task-record-1',1,NOW(),'test',NOW())`);
    await storage.execute(`INSERT INTO record_versions (record_id, logical_id, namespace, logical_type, record_kind, version, is_current, status, title, payload, metadata, tags, schema_logical_id, schema_record_id, schema_version, schema_namespace, schema_resolution, evidence_mode, embedding_state, created_at, created_by) VALUES ('task-record-1','task-1','schema-revalidation-test','governed-task','user',1,true,'active',NULL,'{}','{}','{}','schema_governed_task','schema-record-old',1,'schema-revalidation-test','local','none-explicit','pending',NOW(),'test')`);

    await expect(new SchemaRevalidationService(storage).assertCompatible({ schemaLogicalId: 'schema_governed_task', schemaRecordId: 'schema-record-candidate', namespace: 'schema-revalidation-test', payload: candidate, reportedAt: '2026-07-31T12:00:00Z' })).rejects.toBeInstanceOf(SchemaCompatibilityError);
    expect(await storage.query(`SELECT outcome, invalid_count FROM schema_revalidation_reports`)).toEqual([{ outcome: 'incompatible', invalid_count: 1 }]);
    expect(await storage.query(`SELECT record_id, disposition FROM schema_revalidation_findings`)).toEqual([{ record_id: 'task-record-1', disposition: 'quarantined' }]);
    expect(await storage.query(`SELECT is_current, status FROM record_versions WHERE record_id = 'task-record-1'`)).toEqual([{ is_current: true, status: 'active' }]);
  });
});