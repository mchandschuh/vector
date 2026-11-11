import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { VdbResolvedConfig } from '../../src/core/config/configTypes.js';
import { JsonlTransferService } from '../../src/core/storage/JsonlTransferService.js';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.js';
import { policyDigest } from '../../src/core/temporal/TemporalPostgresRepository.js';

const skip = process.env.SKIP_INTEGRATION_TESTS === '1';
const config: VdbResolvedConfig = { provider: 'postgresql', database: { host: process.env.VDB_DB_HOST || 'localhost', port: Number(process.env.VDB_DB_PORT || 5432), database: process.env.VDB_DB_NAME || 'vdb_test', user: process.env.VDB_DB_USER || 'postgres', password: process.env.VDB_DB_PASSWORD || '', ssl: process.env.VDB_DB_SSL === 'true' }, embedding: { provider: 'openrouter', model: 'test', apiKey: 'test', dimensions: 1536 }, logging: { level: 'info', format: 'text' }, resolvedAt: new Date() };

(skip ? describe.skip : describe)('Phase 2 JSONL transfer', () => {
  let storage: PostgresStorageProvider;
  beforeAll(async () => { storage = new PostgresStorageProvider(config); await storage.migrate(); });
  afterAll(async () => { await storage.close(); });
  beforeEach(async () => {
    const namespace = 'jsonl-transfer-test';
    // Temporal canonical history is intentionally delete-protected. Test isolation uses
    // PostgreSQL truncation (which is not an application lifecycle operation) so every
    // round-trip begins from an empty namespace without weakening the append-only DDL.
    await storage.execute('TRUNCATE TABLE relationship_lifecycle_events, temporal_relationship_revisions, temporal_relationship_segments, record_version_temporal_revisions, projection_work, projection_watermarks CASCADE');
    await storage.execute('DELETE FROM assertion_evidence_refs WHERE assertion_id IN (SELECT assertion_id FROM relationship_assertions WHERE namespace = $1)', [namespace]);
    await storage.execute('DELETE FROM relationship_assertions WHERE namespace = $1', [namespace]);
    await storage.execute('DELETE FROM relationships WHERE namespace = $1', [namespace]);
    await storage.execute('DELETE FROM active_relationship_definitions WHERE namespace = $1', [namespace]);
    await storage.execute('DELETE FROM record_versions WHERE namespace = $1', [namespace]);
    await storage.execute('DELETE FROM logical_records WHERE namespace = $1', [namespace]);
    await storage.execute('DELETE FROM namespaces WHERE name = $1', [namespace]);
    await storage.execute('INSERT INTO namespaces (name) VALUES ($1)', [namespace]);
  });

  it('rolls back a partially written import when immutable record identity collides', async () => {
    await storage.execute(`INSERT INTO logical_records (logical_id,namespace,logical_type,record_kind,current_record_id,latest_version,created_at,created_by,updated_at) VALUES ('existing','jsonl-transfer-test','note','user','jsonl_rec_existing',1,NOW(),'test',NOW())`);
    await storage.execute(`INSERT INTO record_versions (record_id,logical_id,namespace,logical_type,record_kind,version,is_current,status,metadata,tags,evidence_mode,embedding_state,created_at,created_by) VALUES ('jsonl_rec_existing','existing','jsonl-transfer-test','note','user',1,true,'active','{}','{}','none-explicit','pending',NOW(),'test')`);
    const lines = [
      JSON.stringify({ kind: 'header', format: 'vector.phase2.jsonl', version: 2, namespace: 'jsonl-transfer-test' }),
      JSON.stringify({ kind: 'record', value: { record_id: 'jsonl_rec_existing', logical_id: 'new-record', namespace: 'jsonl-transfer-test', logical_type: 'note', record_kind: 'imported', version: 1, is_current: true, status: 'active', metadata: {}, tags: [], evidence_mode: 'none-explicit', embedding_state: 'pending', created_at: '2026-01-01T00:00:00Z', created_by: 'test' } }),
    ];

    await expect(new JsonlTransferService(storage).import({ lines })).rejects.toMatchObject({ code: '23505' });
    expect(await storage.query("SELECT logical_id, current_record_id FROM logical_records WHERE namespace = 'jsonl-transfer-test' ORDER BY logical_id")).toEqual([{ logical_id: 'existing', current_record_id: 'jsonl_rec_existing' }]);
  });

  it('round-trips immutable versions, schema/definition provenance, policies, and direct relationships', async () => {
    const namespace = 'jsonl-transfer-test';
    await storage.execute(`INSERT INTO logical_records (logical_id,namespace,logical_type,record_kind,current_record_id,latest_version,created_at,created_by,updated_at) VALUES
      ('schema_note',$1,'schema','system','jsonl_schema_note_v1',1,'2026-01-01T00:00:00Z','test','2026-01-01T00:00:00Z'),
      ('source',$1,'note','user','jsonl_source_v2',2,'2026-01-01T00:00:00Z','test','2026-01-02T00:00:00Z'),
      ('target',$1,'note','user','jsonl_target_v1',1,'2026-01-01T00:00:00Z','test','2026-01-01T00:00:00Z'),
      ('policy_related',$1,'relationship-type-definition','system','jsonl_policy_related_v1',1,'2026-01-01T00:00:00Z','test','2026-01-01T00:00:00Z')`, [namespace]);
    await storage.execute(`INSERT INTO record_versions (record_id,logical_id,namespace,logical_type,record_kind,version,is_current,status,payload,metadata,tags,schema_logical_id,schema_record_id,schema_version,schema_namespace,schema_resolution,evidence_mode,embedding_state,created_at,created_by,previous_version_id) VALUES
      ('jsonl_schema_note_v1','schema_note',$1,'schema','system',1,true,'active','{"targetLogicalType":"note","jsonSchema":{"type":"object"}}','{}','{}',NULL,NULL,NULL,NULL,'none','none-explicit','pending','2026-01-01T00:00:00Z','test',NULL),
      ('jsonl_source_v1','source',$1,'note','user',1,false,'superseded',NULL,'{"state":"v1"}','{"old"}','schema_note','jsonl_schema_note_v1',1,$1,'local','none-explicit','pending','2026-01-01T00:00:00Z','test',NULL),
      ('jsonl_source_v2','source',$1,'note','user',2,true,'active',NULL,'{"state":"v2"}','{"current"}','schema_note','jsonl_schema_note_v1',1,$1,'local','none-explicit','pending','2026-01-02T00:00:00Z','test','jsonl_source_v1'),
      ('jsonl_target_v1','target',$1,'note','user',1,true,'active',NULL,'{}','{}',NULL,NULL,NULL,NULL,'none','none-explicit','pending','2026-01-01T00:00:00Z','test',NULL),
      ('jsonl_policy_related_v1','policy_related',$1,'relationship-type-definition','system',1,true,'active','{"logicalId":"policy_related","predicate":"related","category":"logical","ownerModuleId":"core","ownerModuleVersion":"1.0.0","storageMode":"direct"}','{}','{}',NULL,NULL,NULL,NULL,'none','none-explicit','pending','2026-01-01T00:00:00Z','test',NULL)`, [namespace]);
    await storage.execute(`INSERT INTO active_relationship_definitions (namespace,definition_logical_id,definition_record_id,definition_version,module_id,module_version,predicate,is_default,category,policy,projection_watermark) VALUES ($1,'policy_related','jsonl_policy_related_v1',1,'core','1.0.0','related',false,'logical','{"logicalId":"policy_related","predicate":"related","category":"logical","ownerModuleId":"core","ownerModuleVersion":"1.0.0","storageMode":"direct"}','2026-01-01T00:00:00Z')`, [namespace]);
    await storage.execute(`INSERT INTO relationships (relationship_id,namespace,category,relationship_type,from_ref_type,from_ref_id,to_ref_type,to_ref_id,system_managed,metadata,created_at,created_by,from_logical_id,to_logical_id,from_record_id,to_record_id,definition_logical_id,definition_record_id,definition_source,module_id,endpoint_resolution) VALUES ('rel_roundtrip',$1,'logical','related','record','source','record','target',false,'{}','2026-01-02T00:00:00Z','test','source','target','jsonl_source_v2','jsonl_target_v1','policy_related','jsonl_policy_related_v1','namespace-exact','core','resolved')`, [namespace]);
    await storage.execute(`INSERT INTO relationship_assertions (assertion_id,namespace,predicate,category,source_namespace,source_logical_id,source_record_id,target_namespace,target_logical_id,target_record_id,definition_logical_id,definition_record_id,owner_module_id,owner_module_version,actor_kind,actor_id,metadata,created_at) VALUES ('assert_roundtrip',$1,'supports','evidentiary',$1,'source','jsonl_source_v2',$1,'target','jsonl_target_v1','policy_related','jsonl_policy_related_v1','core','1.0.0','service','test','{}','2026-01-02T00:00:00Z')`, [namespace]);
    await storage.execute(`INSERT INTO assertion_evidence_refs (assertion_id,ordinal,evidence_namespace,evidence_logical_id,evidence_record_id,role) VALUES ('assert_roundtrip',0,$1,'source','jsonl_source_v1','evidence')`, [namespace]);

    const service = new JsonlTransferService(storage);
    const exported = await service.export({ namespace });
    const kinds = exported.lines.map((line) => JSON.parse(line).kind);
    expect(kinds).toEqual(['header', 'record', 'record', 'record', 'record', 'record', 'definition', 'relationship', 'assertion']);
    expect(kinds.indexOf('assertion')).toBeGreaterThan(kinds.lastIndexOf('record'));
    expect(kinds.indexOf('assertion')).toBeGreaterThan(kinds.lastIndexOf('definition'));
    expect(kinds.indexOf('assertion')).toBeGreaterThan(kinds.lastIndexOf('relationship'));
    await storage.execute('DELETE FROM relationships WHERE namespace = $1', [namespace]);
    await storage.execute('DELETE FROM assertion_evidence_refs WHERE assertion_id = $1', ['assert_roundtrip']);
    await storage.execute('DELETE FROM relationship_assertions WHERE namespace = $1', [namespace]);
    await storage.execute('DELETE FROM active_relationship_definitions WHERE namespace = $1', [namespace]);
    await storage.execute('DELETE FROM record_versions WHERE namespace = $1', [namespace]);
    await storage.execute('DELETE FROM logical_records WHERE namespace = $1', [namespace]);
    await service.import({ lines: exported.lines });
    const reexported = await service.export({ namespace });

    expect(reexported.lines).toEqual(exported.lines);
  });

  it('round-trips temporal segments and rejects a bad digest without persisting a segment', async () => {
    const namespace = 'jsonl-transfer-test';
    const policy = { carryPolicy: 'always' as const }; const digest = policyDigest(policy);
    await storage.execute("INSERT INTO logical_records (logical_id,namespace,logical_type,record_kind,current_record_id,latest_version,created_at,created_by,updated_at) VALUES ('source',$1,'note','user','jsonl_source_v1',1,NOW(),'test',NOW()),('target',$1,'note','user','jsonl_target_v1',1,NOW(),'test',NOW()),('definition',$1,'relationship-type-definition','system','jsonl_definition_v1',1,NOW(),'test',NOW())", [namespace]);
    await storage.execute("INSERT INTO record_versions (record_id,logical_id,namespace,logical_type,record_kind,version,is_current,status,metadata,tags,evidence_mode,embedding_state,created_at,created_by) VALUES ('jsonl_source_v1','source',$1,'note','user',1,true,'active','{}','{}','none-explicit','pending',NOW(),'test'),('jsonl_target_v1','target',$1,'note','user',1,true,'active','{}','{}','none-explicit','pending',NOW(),'test'),('jsonl_definition_v1','definition',$1,'relationship-type-definition','system',1,true,'active','{}','{}','none-explicit','pending',NOW(),'test')", [namespace]);
    await storage.execute("INSERT INTO temporal_relationship_segments (segment_id,canonical_relationship_id,representation,namespace,predicate,category,source_record_id,target_record_id,definition_record_id,policy_json,policy_digest) VALUES ('segment_transfer','relationship_transfer','direct',$1,'related','logical','jsonl_source_v1','jsonl_target_v1','jsonl_definition_v1',$2::jsonb,$3)", [namespace, JSON.stringify(policy), digest]);
    await storage.execute("INSERT INTO temporal_relationship_revisions (revision_id,segment_id,revision_ordinal,state,support_status,valid_time_kind,valid_time_reason,valid_time_provenance,tx_from,lifecycle_actor) VALUES ('revision_transfer','segment_transfer',1,'active','direct','unknown','legacy-no-valid-time','backfill','2026-01-01T00:00:00Z','{\"kind\":\"service\",\"id\":\"test\"}')");
    await storage.execute("INSERT INTO relationship_lifecycle_events (event_id,namespace,source_sequence,segment_id,revision_id,event_kind,actor,receipt,created_at) VALUES ('event_transfer',$1,1,'segment_transfer','revision_transfer','transition','{\"kind\":\"service\",\"id\":\"test\"}','{}','2026-01-01T00:00:00Z')", [namespace]);
    const service = new JsonlTransferService(storage); const exported = await service.export({ namespace, temporal: true });
    expect(exported.lines.map((line) => JSON.parse(line).kind)).toEqual(['header', 'record', 'record', 'record', 'segment', 'segment-revision', 'lifecycle-event']);
    await storage.execute('TRUNCATE TABLE relationship_lifecycle_events, temporal_relationship_revisions, temporal_relationship_segments, record_version_temporal_revisions CASCADE'); await storage.execute('DELETE FROM record_versions WHERE namespace = $1', [namespace]); await storage.execute('DELETE FROM logical_records WHERE namespace = $1', [namespace]);
    const receipt = await service.import({ lines: exported.lines });
    expect(receipt).toMatchObject({ temporal: true, projectionConsistency: { mode: 'asynchronous-catchup', canonicalSourceSequence: '1', projectionSourceSequence: '0', status: 'lagging', canonicalFallback: true } });
    expect(await storage.query("SELECT segment_id FROM temporal_relationship_segments WHERE segment_id = 'segment_transfer'")).toEqual([{ segment_id: 'segment_transfer' }]);
    expect(await storage.query("SELECT source_sequence, status FROM projection_watermarks WHERE namespace = $1 AND projection_name = 'temporal-read-model'", [namespace])).toEqual([{ source_sequence: '0', status: 'lagging' }]);
    await storage.execute('TRUNCATE TABLE relationship_lifecycle_events, temporal_relationship_revisions, temporal_relationship_segments, record_version_temporal_revisions CASCADE'); await storage.execute('DELETE FROM record_versions WHERE namespace = $1', [namespace]); await storage.execute('DELETE FROM logical_records WHERE namespace = $1', [namespace]);
    const malformed = exported.lines.map((line) => line.includes('"kind":"segment"') ? line.replace(digest, 'sha256:bad') : line);
    await expect(service.import({ lines: malformed })).rejects.toMatchObject({ code: 'TRANSFER_VALIDATION_FAILED' }); expect(await storage.query('SELECT * FROM temporal_relationship_segments WHERE namespace = $1', [namespace])).toEqual([]);
  });

  it('rejects malformed temporal lineage, intervals, never inheritance, and projection contradictions before durable writes', async () => {
    const namespace = 'jsonl-transfer-test'; const policy = { carryPolicy: 'always' as const }; const digest = policyDigest(policy);
    const base = [
      JSON.stringify({ kind: 'header', format: 'vector.phase3.temporal.jsonl', version: 3, namespace }),
      ...['source', 'target', 'definition'].map((logicalId) => JSON.stringify({ kind: 'record', value: { record_id: `${logicalId}_v1`, logical_id: logicalId, namespace, logical_type: logicalId === 'definition' ? 'relationship-type-definition' : 'note', record_kind: logicalId === 'definition' ? 'system' : 'user', version: 1, is_current: true, status: 'active', metadata: {}, tags: [], evidence_mode: 'none-explicit', embedding_state: 'pending', created_at: '2026-01-01T00:00:00Z', created_by: 'test' } })),
      JSON.stringify({ kind: 'segment', value: { segment_id: 'seg', canonical_relationship_id: 'rel', representation: 'direct', namespace, predicate: 'related', category: 'logical', source_record_id: 'jsonl_source_v1', target_record_id: 'jsonl_target_v1', definition_record_id: 'jsonl_definition_v1', policy_json: policy, policy_digest: digest, created_at: '2026-01-01T00:00:00Z' } }),
      JSON.stringify({ kind: 'segment-revision', value: { revision_id: 'rev', segment_id: 'seg', revision_ordinal: 1, state: 'active', support_status: 'direct', valid_time_kind: 'unknown', valid_time_reason: 'legacy', valid_time_provenance: 'backfill', tx_from: '2026-01-01T00:00:00Z', lifecycle_actor: { kind: 'service', id: 'test' } } }),
      JSON.stringify({ kind: 'lifecycle-event', value: { event_id: 'event', namespace, source_sequence: 1, segment_id: 'seg', revision_id: 'rev', event_kind: 'transition', actor: { kind: 'service', id: 'test' }, receipt: {}, created_at: '2026-01-01T00:00:00Z' } }),
    ];
    const malformed = [
      base.map((line) => line.replace('"revision_id":"rev"', '"revision_id":"missing"')),
      base.map((line) => line.replace('"valid_time_kind":"unknown"', '"valid_time_kind":"known"')),
      base.map((line) => line.includes('"kind":"segment"') ? line.replace('"carryPolicy":"always"', '"carryPolicy":"never"').replace(digest, policyDigest({ carryPolicy: 'never' })).replace('"created_at"', '"inherited_from_segment_id":"prior","created_at"') : line),
      [...base, JSON.stringify({ kind: 'projection-watermark', value: { namespace, projection_name: 'current', source_sequence: 2, status: 'current', updated_at: '2026-01-01T00:00:00Z' } })],
    ];
    for (const lines of malformed) {
      await expect(new JsonlTransferService(storage).import({ lines })).rejects.toMatchObject({ code: 'TRANSFER_VALIDATION_FAILED' });
      expect(await storage.query('SELECT segment_id FROM temporal_relationship_segments WHERE namespace = $1', [namespace])).toEqual([]);
      expect(await storage.query('SELECT event_id FROM relationship_lifecycle_events WHERE namespace = $1', [namespace])).toEqual([]);
      expect(await storage.query('SELECT source_sequence FROM projection_watermarks WHERE namespace = $1', [namespace])).toEqual([]);
    }
  });
});