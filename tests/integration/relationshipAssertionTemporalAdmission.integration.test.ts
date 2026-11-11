import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { RelationshipAssertionService } from '../../src/core/assertions/RelationshipAssertionService.js';
import { PostgresRelationshipAssertionRepository } from '../../src/core/assertions/PostgresRelationshipAssertionRepository.js';
import type { VdbResolvedConfig } from '../../src/core/config/configTypes.js';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.js';
import { TemporalLifecycleUnavailableError, TemporalNeverCarryError } from '../../src/core/temporal/TemporalLifecycleService.js';

const skip = process.env.SKIP_INTEGRATION_TESTS === '1';
const namespace = 'assertion-temporal-admission-test';
const config: VdbResolvedConfig = { provider: 'postgresql', database: { host: process.env.VDB_DB_HOST || 'localhost', port: Number(process.env.VDB_DB_PORT || 5432), database: process.env.VDB_DB_NAME || 'vdb_test', user: process.env.VDB_DB_USER || 'postgres', password: process.env.VDB_DB_PASSWORD || '', ssl: process.env.VDB_DB_SSL === 'true' }, embedding: { provider: 'openrouter', model: 'test', apiKey: 'test', dimensions: 1536 }, logging: { level: 'info', format: 'text' }, resolvedAt: new Date() };

(skip ? describe.skip : describe)('assertion temporal lifecycle fail-closed admission', () => {
  let storage: PostgresStorageProvider;
  beforeAll(async () => { storage = new PostgresStorageProvider(config); await storage.migrate(); });
  afterAll(async () => storage.close());
  beforeEach(async () => {
    await storage.execute('TRUNCATE TABLE relationship_lifecycle_events, temporal_relationship_revisions, temporal_relationship_segments, record_version_temporal_revisions, projection_work, projection_watermarks CASCADE');
    await storage.execute('DELETE FROM assertion_evidence_refs WHERE assertion_id IN (SELECT assertion_id FROM relationship_assertions WHERE namespace = $1)', [namespace]);
    await storage.execute('DELETE FROM relationship_assertions WHERE namespace = $1', [namespace]);
    await storage.execute('DELETE FROM record_versions WHERE namespace = $1', [namespace]);
    await storage.execute('DELETE FROM logical_records WHERE namespace = $1', [namespace]);
    await storage.execute('INSERT INTO namespaces (name) VALUES ($1) ON CONFLICT DO NOTHING', [namespace]);
    await storage.execute(`INSERT INTO logical_records (logical_id, namespace, logical_type, record_kind, current_record_id, latest_version, created_at, created_by, updated_at) VALUES ('source',$1,'test','user','source-v1',1,NOW(),'test',NOW()),('target',$1,'test','user','target-v1',1,NOW(),'test',NOW()),('definition',$1,'relationship-type-definition','system','definition-v1',1,NOW(),'test',NOW())`, [namespace]);
    await storage.execute(`INSERT INTO record_versions (record_id, logical_id, namespace, logical_type, record_kind, version, is_current, status, metadata, tags, evidence_mode, embedding_state, created_at, created_by) VALUES ('source-v1','source',$1,'test','user',1,true,'active','{}','{}','none-explicit','pending',NOW(),'test'),('target-v1','target',$1,'test','user',1,true,'active','{}','{}','none-explicit','pending',NOW(),'test'),('definition-v1','definition',$1,'relationship-type-definition','system',1,true,'active','{}','{}','none-explicit','pending',NOW(),'test')`, [namespace]);
  });

  it('rejects unavailable and never temporal assertions before assertion, canonical, event, or projection persistence', async () => {
    const service = new RelationshipAssertionService(new PostgresRelationshipAssertionRepository(storage), { generate: () => 'assertion-v1' }, { now: () => '2026-08-04T20:00:00.000Z' });
    const input = { namespace, predicate: 'supports', category: 'evidentiary' as const, source: { namespace, logicalId: 'source', recordId: 'source-v1', version: 1 }, target: { namespace, logicalId: 'target', recordId: 'target-v1', version: 1 }, definition: { kind: 'namespace-exact' as const, namespace, definitionLogicalId: 'definition', definitionVersion: 1, moduleId: 'core', moduleVersion: '1' }, actor: { kind: 'service' as const, id: 'test' } };
    await expect(service.create({ ...input, temporalTransition: { route: 'governed-relationship-assertion', kind: 'automatic-carry', carryPolicy: 'always' } })).rejects.toThrow(TemporalLifecycleUnavailableError);
    await expect(service.create({ ...input, temporalTransition: { route: 'governed-relationship-assertion', kind: 'automatic-carry', carryPolicy: 'never' } })).rejects.toThrow(TemporalNeverCarryError);
    expect(await storage.query('SELECT assertion_id FROM relationship_assertions WHERE namespace = $1', [namespace])).toEqual([]);
    expect(await storage.query('SELECT segment_id FROM temporal_relationship_segments WHERE namespace = $1', [namespace])).toEqual([]);
    expect(await storage.query('SELECT event_id FROM relationship_lifecycle_events WHERE namespace = $1', [namespace])).toEqual([]);
    expect(await storage.query('SELECT source_sequence FROM projection_watermarks WHERE namespace = $1', [namespace])).toEqual([]);
    expect(await storage.query('SELECT work_id FROM projection_work WHERE namespace = $1', [namespace])).toEqual([]);
  });
});