import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { VdbResolvedConfig } from '../../src/core/config/configTypes.js';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.js';
import { policyDigest } from '../../src/core/temporal/TemporalPostgresRepository.js';
import { TemporalLifecycleTransactionCoordinator, type TemporalLifecycleTransactionPlan } from '../../src/core/temporal/TemporalLifecycleTransactionCoordinator.js';

const skip = process.env.SKIP_INTEGRATION_TESTS === '1';
const config: VdbResolvedConfig = { provider: 'postgresql', database: { host: process.env.VDB_DB_HOST || 'localhost', port: Number(process.env.VDB_DB_PORT || 5432), database: process.env.VDB_DB_NAME || 'vdb_test', user: process.env.VDB_DB_USER || 'postgres', password: process.env.VDB_DB_PASSWORD || '', ssl: process.env.VDB_DB_SSL === 'true' }, embedding: { provider: 'openrouter', model: 'test', apiKey: 'test', dimensions: 1536 }, logging: { level: 'info', format: 'text' }, resolvedAt: new Date() };
const namespace = 'temporal-lifecycle-coordinator-test';

(skip ? describe.skip : describe)('temporal lifecycle transaction coordinator', () => {
  let storage: PostgresStorageProvider;
  beforeAll(async () => { storage = new PostgresStorageProvider(config); await storage.migrate(); });
  afterAll(async () => { await storage.close(); });

  async function reset(): Promise<void> {
    await storage.execute('TRUNCATE TABLE relationship_lifecycle_events, temporal_relationship_revisions, temporal_relationship_segments, record_version_temporal_revisions, projection_work, projection_watermarks CASCADE');
    await storage.execute('DELETE FROM record_versions WHERE namespace = $1', [namespace]);
    await storage.execute('DELETE FROM logical_records WHERE namespace = $1', [namespace]);
    await storage.execute('INSERT INTO namespaces (name) VALUES ($1) ON CONFLICT DO NOTHING', [namespace]);
    await storage.execute(`INSERT INTO logical_records (logical_id,namespace,logical_type,record_kind,current_record_id,latest_version,created_at,created_by,updated_at) VALUES ('coord_source',$1,'note','user','coord_source_v1',1,NOW(),'test',NOW()),('coord_target',$1,'note','user','coord_target_v1',1,NOW(),'test',NOW()),('coord_definition',$1,'relationship-type-definition','system','coord_definition_v1',1,NOW(),'test',NOW())`, [namespace]);
    await storage.execute(`INSERT INTO record_versions (record_id,logical_id,namespace,logical_type,record_kind,version,is_current,status,metadata,tags,evidence_mode,embedding_state,created_at,created_by) VALUES ('coord_source_v1','coord_source',$1,'note','user',1,true,'active','{}','{}','none-explicit','pending',NOW(),'test'),('coord_target_v1','coord_target',$1,'note','user',1,true,'active','{}','{}','none-explicit','pending',NOW(),'test'),('coord_definition_v1','coord_definition',$1,'relationship-type-definition','system',1,true,'active','{}','{}','none-explicit','pending',NOW(),'test')`, [namespace]);
  }

  function plan(failAt: string): TemporalLifecycleTransactionPlan {
    const policy = { carryPolicy: 'always' as const };
    return {
      writeCandidateRecord: async (tx) => { await tx.execute(`INSERT INTO logical_records (logical_id,namespace,logical_type,record_kind,current_record_id,latest_version,created_at,created_by,updated_at) VALUES ('coord_candidate',$1,'note','user','coord_candidate_v1',1,NOW(),'test',NOW())`, [namespace]); await tx.execute(`INSERT INTO record_versions (record_id,logical_id,namespace,logical_type,record_kind,version,is_current,status,metadata,tags,evidence_mode,embedding_state,created_at,created_by) VALUES ('coord_candidate_v1','coord_candidate',$1,'note','user',1,true,'active','{}','{}','none-explicit','pending',NOW(),'test')`, [namespace]); if (failAt === 'record') throw new Error('record-stage'); },
      segment: { segmentId: 'coord_segment', canonicalRelationshipId: 'coord_relationship', representation: 'direct', namespace, predicate: 'related', category: 'logical', sourceRecordId: 'coord_source_v1', targetRecordId: 'coord_target_v1', definitionRecordId: 'coord_definition_v1', policy, policyDigest: failAt === 'segment' ? 'sha256:bad' : policyDigest(policy) },
      revision: { revisionId: 'coord_revision', segmentId: 'coord_segment', ordinal: failAt === 'revision' ? 0 : 1, state: 'active', supportStatus: 'direct', validTime: { kind: 'unknown', reason: 'legacy', provenance: 'test' }, txFrom: '2026-08-04T20:00:00Z', actor: { kind: 'service', id: 'test' } },
      event: { eventId: 'coord_event', namespace, segmentId: 'coord_segment', revisionId: 'coord_revision', kind: 'transition', actor: { kind: 'service', id: 'test' }, createdAt: failAt === 'event' ? 'not-a-timestamp' : '2026-08-04T20:00:00Z' },
      acknowledgeProjection: async (tx, sequence) => { await tx.execute(`INSERT INTO projection_watermarks (namespace,projection_name,source_sequence,status,updated_at) VALUES ($1,'coord',$2,'current',NOW())`, [namespace, sequence]); if (failAt === 'projection') throw new Error('projection-stage'); },
    };
  }

  it('rolls back candidate record, canonical segment/revision/event, and watermark for every injected stage failure', async () => {
    for (const stage of ['record', 'segment', 'revision', 'event', 'projection']) {
      await reset();
      const coordinator = new TemporalLifecycleTransactionCoordinator(storage);
      await expect(coordinator.execute(plan(stage))).rejects.toThrow();
      expect(await storage.query('SELECT record_id FROM record_versions WHERE namespace = $1 AND record_id = $2', [namespace, 'coord_candidate_v1'])).toEqual([]);
      expect(await storage.query('SELECT segment_id FROM temporal_relationship_segments WHERE namespace = $1', [namespace])).toEqual([]);
      expect(await storage.query('SELECT revision_id FROM temporal_relationship_revisions WHERE segment_id = $1', ['coord_segment'])).toEqual([]);
      expect(await storage.query('SELECT event_id FROM relationship_lifecycle_events WHERE namespace = $1', [namespace])).toEqual([]);
      expect(await storage.query('SELECT projection_name FROM projection_watermarks WHERE namespace = $1', [namespace])).toEqual([]);
    }
  });
});
