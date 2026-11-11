import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { VdbResolvedConfig } from '../../src/core/config/configTypes.js';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.js';
import { TemporalBackfillService } from '../../src/core/temporal/TemporalBackfillService.js';
import { TemporalProjectionService } from '../../src/core/temporal/TemporalProjectionService.js';
import { TemporalQueryService } from '../../src/core/temporal/TemporalQueryService.js';
import { policyDigest } from '../../src/core/temporal/TemporalPostgresRepository.js';

const skip = process.env.SKIP_INTEGRATION_TESTS === '1';
const config: VdbResolvedConfig = { provider: 'postgresql', database: { host: process.env.VDB_DB_HOST || 'localhost', port: Number(process.env.VDB_DB_PORT || 5432), database: process.env.VDB_DB_NAME || 'vdb_test', user: process.env.VDB_DB_USER || 'postgres', password: process.env.VDB_DB_PASSWORD || '', ssl: process.env.VDB_DB_SSL === 'true' }, embedding: { provider: 'openrouter', model: 'test', apiKey: 'test', dimensions: 1536 }, logging: { level: 'info', format: 'text' }, resolvedAt: new Date() };

(skip ? describe.skip : describe)('temporal Phase 1/2 backfill', () => {
  let storage: PostgresStorageProvider;
  const namespace = 'temporal-backfill-test';

  beforeAll(async () => { storage = new PostgresStorageProvider(config); await storage.migrate(); });
  afterAll(async () => { await storage.close(); });
  beforeEach(async () => {
    await storage.execute('TRUNCATE TABLE relationship_lifecycle_events, temporal_relationship_revisions, temporal_relationship_segments, temporal_backfill_repairs, record_version_temporal_revisions, projection_work, projection_watermarks CASCADE');
    await storage.execute(`INSERT INTO namespaces (name) VALUES ($1) ON CONFLICT DO NOTHING`, [namespace]);
    await storage.execute(`INSERT INTO logical_records (logical_id,namespace,logical_type,record_kind,current_record_id,latest_version,created_at,created_by,updated_at) VALUES ('source',$1,'note','user','backfill_source_v1',1,NOW(),'test',NOW()),('target',$1,'note','user','backfill_target_v1',1,NOW(),'test',NOW()),('definition',$1,'relationship-type-definition','system','backfill_definition_v1',1,NOW(),'test',NOW()),('missing-definition',$1,'relationship-type-definition','system','backfill_missing_definition_v1',1,NOW(),'test',NOW()) ON CONFLICT DO NOTHING`, [namespace]);
    await storage.execute(`INSERT INTO record_versions (record_id,logical_id,namespace,logical_type,record_kind,version,is_current,status,metadata,tags,evidence_mode,embedding_state,created_at,created_by) VALUES ('backfill_source_v1','source',$1,'note','user',1,true,'active','{}','{}','none-explicit','pending',NOW(),'test'),('backfill_target_v1','target',$1,'note','user',1,true,'active','{}','{}','none-explicit','pending',NOW(),'test'),('backfill_definition_v1','definition',$1,'relationship-type-definition','system',1,true,'active','{}','{}','none-explicit','pending',NOW(),'test'),('backfill_missing_definition_v1','missing-definition',$1,'relationship-type-definition','system',1,true,'active','{}','{}','none-explicit','pending',NOW(),'test') ON CONFLICT DO NOTHING`, [namespace]);
    await storage.execute(`INSERT INTO active_relationship_definitions (namespace,definition_logical_id,definition_record_id,definition_version,module_id,module_version,predicate,is_default,policy,category) VALUES ($1,'definition','backfill_definition_v1',1,'test','1','dependsOn',false,$2::jsonb,'logical') ON CONFLICT (namespace,definition_logical_id) DO UPDATE SET definition_record_id = EXCLUDED.definition_record_id, policy = EXCLUDED.policy, predicate = EXCLUDED.predicate, category = EXCLUDED.category`, [namespace, JSON.stringify({ carryPolicy: 'always' })]);
    await storage.execute(`INSERT INTO relationships (relationship_id,namespace,category,relationship_type,from_ref_type,from_ref_id,to_ref_type,to_ref_id,created_by,metadata,from_logical_id,to_logical_id,from_record_id,to_record_id,definition_logical_id,definition_record_id,definition_source,module_id,endpoint_resolution,created_at)
      VALUES
      ('backfill_direct',$1,'logical','dependsOn','version','backfill_source_v1','version','backfill_target_v1','test',$2::jsonb,'source','target','backfill_source_v1','backfill_target_v1','definition','backfill_definition_v1','namespace-exact','test','resolved','2026-01-02T00:00:00Z'),
      ('backfill_missing_policy',$1,'logical','missingPolicy','version','backfill_source_v1','version','backfill_target_v1','test','{}'::jsonb,'source','target','backfill_source_v1','backfill_target_v1','missing-definition','backfill_missing_definition_v1','namespace-exact','test','resolved','2026-01-03T00:00:00Z'),
      ('backfill_unresolved_endpoint',$1,'logical','dependsOn','record','source','version','backfill_target_v1','test','{}'::jsonb,NULL,'target',NULL,'backfill_target_v1',NULL,'backfill_definition_v1',NULL,NULL,'unresolved-legacy','2026-01-05T00:00:00Z')
      ON CONFLICT (relationship_id) DO NOTHING`, [namespace, JSON.stringify({ temporalBackfillValidTime: { from: '2026-01-01T00:00:00Z', to: '2026-02-01T00:00:00Z' } })]);
    await storage.execute(`INSERT INTO relationship_assertions (assertion_id,namespace,predicate,category,source_namespace,source_logical_id,source_record_id,target_namespace,target_logical_id,target_record_id,definition_logical_id,definition_record_id,owner_module_id,owner_module_version,actor_kind,actor_id,created_at,metadata) VALUES ('backfill_assertion',$1,'dependsOn','logical',$1,'source','backfill_source_v1',$1,'target','backfill_target_v1','definition','backfill_definition_v1','test','1','service','test','2026-01-04T00:00:00Z',$2::jsonb) ON CONFLICT (assertion_id) DO NOTHING`, [namespace, JSON.stringify({ temporalBackfillValidTime: { from: '2026-01-01T00:00:00Z' } })]);
  });

  it('backfills direct/asserted identities with explicit known/unknown valid-time, queues unresolved/policy repairs, and remains replay-safe', async () => {
    const service = new TemporalBackfillService(storage);
    await expect(service.backfillNamespace(namespace)).resolves.toEqual({ created: 2, repairs: 2 });
    expect(await storage.query(`SELECT canonical_relationship_id,representation,assertion_id,source_record_id,target_record_id,definition_record_id FROM temporal_relationship_segments WHERE namespace = $1 ORDER BY canonical_relationship_id`, [namespace])).toEqual([
      { canonical_relationship_id: 'backfill_assertion', representation: 'asserted', assertion_id: 'backfill_assertion', source_record_id: 'backfill_source_v1', target_record_id: 'backfill_target_v1', definition_record_id: 'backfill_definition_v1' },
      { canonical_relationship_id: 'backfill_direct', representation: 'direct', assertion_id: null, source_record_id: 'backfill_source_v1', target_record_id: 'backfill_target_v1', definition_record_id: 'backfill_definition_v1' },
    ]);
    expect(await storage.query(`SELECT s.canonical_relationship_id,r.valid_time_kind,to_char(r.valid_from AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS valid_from,to_char(r.valid_to AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS valid_to,r.valid_time_reason,r.valid_time_provenance,to_char(r.tx_from AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS tx_from FROM temporal_relationship_segments s JOIN temporal_relationship_revisions r ON r.segment_id = s.segment_id WHERE s.namespace = $1 ORDER BY s.canonical_relationship_id`, [namespace])).toEqual([
      { canonical_relationship_id: 'backfill_assertion', valid_time_kind: 'known', valid_from: '2026-01-01T00:00:00Z', valid_to: null, valid_time_reason: null, valid_time_provenance: null, tx_from: '2026-01-04T00:00:00Z' },
      { canonical_relationship_id: 'backfill_direct', valid_time_kind: 'known', valid_from: '2026-01-01T00:00:00Z', valid_to: '2026-02-01T00:00:00Z', valid_time_reason: null, valid_time_provenance: null, tx_from: '2026-01-02T00:00:00Z' },
    ]);
    expect(await storage.query(`SELECT source_id,reason_code FROM temporal_backfill_repairs WHERE namespace = $1 ORDER BY source_id`, [namespace])).toEqual([
      { source_id: 'backfill_missing_policy', reason_code: 'legacy-indeterminate-policy' },
      { source_id: 'backfill_unresolved_endpoint', reason_code: 'legacy-unresolved-endpoint' },
    ]);
    expect(await storage.query(`SELECT segment_id FROM temporal_relationship_segments WHERE canonical_relationship_id = 'backfill_missing_policy'`)).toEqual([]);
    expect(await storage.query(`SELECT segment_id FROM temporal_relationship_segments WHERE canonical_relationship_id = 'backfill_unresolved_endpoint'`)).toEqual([]);

    await expect(service.backfillNamespace(namespace)).resolves.toEqual({ created: 0, repairs: 2 });
    expect(await storage.query(`SELECT canonical_relationship_id FROM temporal_relationship_segments WHERE namespace = $1`, [namespace])).toHaveLength(2);
    expect(await storage.query(`SELECT repair_id FROM temporal_backfill_repairs WHERE namespace = $1`, [namespace])).toHaveLength(2);
  });

  it('rejects an invalid repair attempt without inventing a segment or changing its repair receipt', async () => {
    const service = new TemporalBackfillService(storage);
    await service.backfillNamespace(namespace);
    await expect(storage.execute(`INSERT INTO temporal_relationship_segments (segment_id,canonical_relationship_id,representation,namespace,predicate,category,source_record_id,target_record_id,definition_record_id,policy_json,policy_digest) VALUES ('invalid_repair_segment','backfill_missing_policy','direct',$1,'missingPolicy','logical','invented_record','backfill_target_v1','backfill_missing_definition_v1','{"carryPolicy":"always"}'::jsonb,'forged')`, [namespace])).rejects.toThrow();
    expect(await storage.query(`SELECT segment_id FROM temporal_relationship_segments WHERE canonical_relationship_id = 'backfill_missing_policy'`)).toEqual([]);
    expect(await storage.query(`SELECT source_id,reason_code,resolved_at FROM temporal_backfill_repairs WHERE namespace = $1 AND source_id = 'backfill_missing_policy'`, [namespace])).toEqual([{ source_id: 'backfill_missing_policy', reason_code: 'legacy-indeterminate-policy', resolved_at: null }]);
  });

  it('cuts over direct and asserted compatibility reads to one canonical model without losing identity, provenance, replay safety, or rebuildability', async () => {
    expect(await storage.query(`SELECT relationship_id,from_record_id,to_record_id,definition_record_id FROM relationships WHERE namespace = $1 AND relationship_id = 'backfill_direct'`, [namespace])).toEqual([{ relationship_id: 'backfill_direct', from_record_id: 'backfill_source_v1', to_record_id: 'backfill_target_v1', definition_record_id: 'backfill_definition_v1' }]);
    expect(await storage.query(`SELECT assertion_id,source_record_id,target_record_id,definition_record_id FROM relationship_assertions WHERE namespace = $1 AND assertion_id = 'backfill_assertion'`, [namespace])).toEqual([{ assertion_id: 'backfill_assertion', source_record_id: 'backfill_source_v1', target_record_id: 'backfill_target_v1', definition_record_id: 'backfill_definition_v1' }]);

    const backfill = new TemporalBackfillService(storage);
    await expect(backfill.backfillNamespace(namespace)).resolves.toEqual({ created: 2, repairs: 2 });
    const digest = policyDigest({ carryPolicy: 'always' });
    expect(await storage.query(`SELECT canonical_relationship_id,representation,assertion_id,source_record_id,target_record_id,definition_record_id,policy_digest FROM temporal_relationship_segments WHERE namespace = $1 ORDER BY representation`, [namespace])).toEqual([
      { canonical_relationship_id: 'backfill_assertion', representation: 'asserted', assertion_id: 'backfill_assertion', source_record_id: 'backfill_source_v1', target_record_id: 'backfill_target_v1', definition_record_id: 'backfill_definition_v1', policy_digest: digest },
      { canonical_relationship_id: 'backfill_direct', representation: 'direct', assertion_id: null, source_record_id: 'backfill_source_v1', target_record_id: 'backfill_target_v1', definition_record_id: 'backfill_definition_v1', policy_digest: digest },
    ]);

    const canonical = await new TemporalQueryService(storage).list(namespace, { validAt: '2026-01-15T00:00:00Z', recordedAt: '2026-02-01T00:00:00Z' });
    expect(canonical.matches.map(({ canonicalRelationshipId, sourceRecordId, targetRecordId, policyDigest: capturedDigest }) => ({ canonicalRelationshipId, sourceRecordId, targetRecordId, capturedDigest }))).toEqual([
      { canonicalRelationshipId: 'backfill_assertion', sourceRecordId: 'backfill_source_v1', targetRecordId: 'backfill_target_v1', capturedDigest: digest },
      { canonicalRelationshipId: 'backfill_direct', sourceRecordId: 'backfill_source_v1', targetRecordId: 'backfill_target_v1', capturedDigest: digest },
    ]);
    expect(await storage.query(`SELECT relationship_id FROM relationships WHERE namespace = $1 AND relationship_id = 'backfill_direct'`, [namespace])).toEqual([{ relationship_id: 'backfill_direct' }]);
    expect(await storage.query(`SELECT assertion_id FROM relationship_assertions WHERE namespace = $1 AND assertion_id = 'backfill_assertion'`, [namespace])).toEqual([{ assertion_id: 'backfill_assertion' }]);
    await expect(backfill.backfillNamespace(namespace)).resolves.toEqual({ created: 0, repairs: 2 });

    const projections = new TemporalProjectionService(storage);
    const beforeCanonical = await storage.query(`SELECT s.segment_id,r.revision_id FROM temporal_relationship_segments s JOIN temporal_relationship_revisions r ON r.segment_id = s.segment_id WHERE s.namespace = $1 ORDER BY s.segment_id,r.revision_id`, [namespace]);
    await expect(projections.rebuild(namespace, 'temporal-read-model', '0', '2026-09-10T00:00:00Z')).resolves.toMatchObject({ projectedSegmentIds: ['backfill_asserted_backfill_assertion', 'backfill_direct_backfill_direct'] });
    await expect(projections.verify(namespace, 'temporal-read-model', '0')).resolves.toMatchObject({ consistent: true, missingSegmentIds: [], unexpectedSegmentIds: [] });
    expect(await storage.query(`SELECT segment_id FROM temporal_relationship_projection_rows WHERE namespace = $1 AND projection_name = 'temporal-read-model' ORDER BY segment_id`, [namespace])).toEqual([{ segment_id: 'backfill_asserted_backfill_assertion' }, { segment_id: 'backfill_direct_backfill_direct' }]);
    expect(await storage.query(`SELECT s.segment_id,r.revision_id FROM temporal_relationship_segments s JOIN temporal_relationship_revisions r ON r.segment_id = s.segment_id WHERE s.namespace = $1 ORDER BY s.segment_id,r.revision_id`, [namespace])).toEqual(beforeCanonical);
  });
});