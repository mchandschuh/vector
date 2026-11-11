import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { VdbResolvedConfig } from '../../src/core/config/configTypes.js';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.js';
import { TemporalQueryService } from '../../src/core/temporal/TemporalQueryService.js';
import { TemporalProjectionService } from '../../src/core/temporal/TemporalProjectionService.js';
import { TemporalDiffService } from '../../src/core/temporal/TemporalDiffService.js';
import { policyDigest } from '../../src/core/temporal/TemporalPostgresRepository.js';

const skip = process.env.SKIP_INTEGRATION_TESTS === '1';
const config: VdbResolvedConfig = { provider: 'postgresql', database: { host: process.env.VDB_DB_HOST || 'localhost', port: Number(process.env.VDB_DB_PORT || 5432), database: process.env.VDB_DB_NAME || 'vdb_test', user: process.env.VDB_DB_USER || 'postgres', password: process.env.VDB_DB_PASSWORD || '', ssl: process.env.VDB_DB_SSL === 'true' }, embedding: { provider: 'openrouter', model: 'test', apiKey: 'test', dimensions: 1536 }, logging: { level: 'info', format: 'text' }, resolvedAt: new Date() };

(skip ? describe.skip : describe)('temporal canonical query', () => {
  let storage: PostgresStorageProvider;
  const namespace = 'temporal-query-test';
  beforeAll(async () => { storage = new PostgresStorageProvider(config); await storage.migrate(); });
  afterAll(async () => { await storage.close(); });
  beforeEach(async () => {
    await storage.execute('TRUNCATE TABLE relationship_lifecycle_events, temporal_relationship_revisions, temporal_relationship_segments, record_version_temporal_revisions, projection_work, projection_watermarks CASCADE');
    await storage.execute(`INSERT INTO namespaces (name) VALUES ($1) ON CONFLICT DO NOTHING`, [namespace]);
    await storage.execute(`INSERT INTO logical_records (logical_id,namespace,logical_type,record_kind,current_record_id,latest_version,created_at,created_by,updated_at) VALUES ('source',$1,'note','user','source_v1',1,NOW(),'test',NOW()),('target',$1,'note','user','target_v1',1,NOW(),'test',NOW()),('definition',$1,'relationship-type-definition','system','definition_v1',1,NOW(),'test',NOW()) ON CONFLICT DO NOTHING`, [namespace]);
    await storage.execute(`INSERT INTO record_versions (record_id,logical_id,namespace,logical_type,record_kind,version,is_current,status,metadata,tags,evidence_mode,embedding_state,created_at,created_by) VALUES ('source_v1','source',$1,'note','user',1,true,'active','{}','{}','none-explicit','pending',NOW(),'test'),('target_v1','target',$1,'note','user',1,true,'active','{}','{}','none-explicit','pending',NOW(),'test'),('definition_v1','definition',$1,'relationship-type-definition','system',1,true,'active','{}','{}','none-explicit','pending',NOW(),'test') ON CONFLICT DO NOTHING`, [namespace]);
    const policy = { carryPolicy: 'always' as const }; const digest = policyDigest(policy);
    await storage.execute(`INSERT INTO temporal_relationship_segments (segment_id,canonical_relationship_id,representation,namespace,predicate,category,source_record_id,target_record_id,definition_record_id,policy_json,policy_digest) VALUES ('seg_a','rel_a','direct',$1,'related','logical','source_v1','target_v1','definition_v1',$2::jsonb,$3),('seg_b','rel_b','direct',$1,'related','logical','source_v1','target_v1','definition_v1',$2::jsonb,$3),('seg_unknown','rel_unknown','direct',$1,'related','logical','source_v1','target_v1','definition_v1',$2::jsonb,$3)`, [namespace, JSON.stringify(policy), digest]);
    await storage.execute(`INSERT INTO temporal_relationship_revisions (revision_id,segment_id,revision_ordinal,state,support_status,valid_time_kind,valid_from,valid_to,valid_time_reason,valid_time_provenance,tx_from,tx_to,lifecycle_actor) VALUES ('rev_a_old','seg_a',1,'active','direct','known','2026-01-01T00:00:00Z',NULL,NULL,NULL,'2026-01-01T00:00:00Z','2026-02-01T00:00:00Z','{"kind":"service","id":"test"}'),('rev_a_new','seg_a',2,'closed','direct','known','2026-01-01T00:00:00Z',NULL,NULL,NULL,'2026-02-01T00:00:00Z',NULL,'{"kind":"service","id":"test"}'),('rev_b','seg_b',1,'active','direct','known','2026-01-01T00:00:00Z',NULL,NULL,NULL,'2026-01-01T00:00:00Z',NULL,'{"kind":"service","id":"test"}'),('rev_unknown','seg_unknown',1,'active','direct','unknown',NULL,NULL,'legacy','backfill','2026-01-01T00:00:00Z',NULL,'{"kind":"service","id":"test"}')`);
    await storage.execute(`INSERT INTO relationship_lifecycle_events (event_id,namespace,source_sequence,segment_id,revision_id,event_kind,actor,receipt,created_at) VALUES ('event_a',$1,7,'seg_a','rev_a_new','correct','{"kind":"service","id":"test"}','{}','2026-02-01T00:00:00Z'),('event_b',$1,2,'seg_b','rev_b','transition','{"kind":"service","id":"test"}','{}','2026-01-01T00:00:00Z')`, [namespace]);
  });

  it('uses canonical valid/recorded cuts, isolates unknown rows, bounds ordering, and has an explainable cut plan', async () => {
    const service = new TemporalQueryService(storage);
    await expect(service.list(namespace, { validAt: '2026-01-15T00:00:00Z', recordedAt: '2026-01-15T00:00:00Z' })).resolves.toMatchObject({ matches: [{ segmentId: 'seg_a', revisionId: 'rev_a_old' }, { segmentId: 'seg_b', revisionId: 'rev_b' }], sourceSequence: '7', receipt: { declaredConsistency: 'canonical', actualConsistency: 'canonical', sourceWatermark: { namespace, sourceSequence: '7' } } });
    await expect(service.list(namespace, { validAt: '2026-01-15T00:00:00Z', recordedAt: '2026-02-15T00:00:00Z', includeIndeterminate: true }, 1)).resolves.toMatchObject({ matches: [{ segmentId: 'seg_a', revisionId: 'rev_a_new' }], indeterminate: [{ segmentId: 'seg_unknown' }], sourceSequence: '7' });
    const explain = await storage.query<{ 'QUERY PLAN': string }>(`EXPLAIN SELECT s.segment_id FROM temporal_relationship_segments s JOIN temporal_relationship_revisions r ON r.segment_id=s.segment_id WHERE s.namespace=$1 AND r.tx_from <= $2 AND (r.tx_to IS NULL OR r.tx_to > $2) AND r.valid_time_kind='known' AND r.valid_from <= $3 AND (r.valid_to IS NULL OR r.valid_to > $3) ORDER BY s.segment_id,r.revision_ordinal LIMIT 10`, [namespace, '2026-02-15T00:00:00Z', '2026-01-15T00:00:00Z']);
    expect(explain.length).toBeGreaterThan(0);
  });

  it('supports deterministic cursor pagination across canonical ordering', async () => {
    const service = new TemporalQueryService(storage);
    const first = await service.list(namespace, { validAt: '2026-01-15T00:00:00Z', recordedAt: '2026-02-15T00:00:00Z' }, 1);
    expect(first.matches.map((row) => row.segmentId)).toEqual(['seg_a']);
    expect(first.nextCursor).toBeTypeOf('string');

    const second = await service.list(namespace, { validAt: '2026-01-15T00:00:00Z', recordedAt: '2026-02-15T00:00:00Z' }, 1, first.nextCursor);
    expect(second.matches.map((row) => row.segmentId)).toEqual(['seg_b']);
    expect(second.receipt).toMatchObject({ recordedAt: first.receipt.recordedAt, declaredConsistency: 'canonical', actualConsistency: 'canonical', sourceWatermark: first.receipt.sourceWatermark });
    await expect(service.list(namespace, { validAt: '2026-01-16T00:00:00Z', recordedAt: '2026-02-15T00:00:00Z' }, 1, first.nextCursor)).rejects.toThrow('TEMPORAL_SCOPE_INVALID');
  });

  it('reports projection consistency fallback metadata for missing, failed, and lagging projection watermarks', async () => {
    const service = new TemporalQueryService(storage);

    const missing = await service.list(namespace, { validAt: '2026-01-15T00:00:00Z', consistency: 'projection', expectedWatermark: { namespace, sourceSequence: '7' } }, 10);
    expect(missing.receipt).toMatchObject({
      declaredConsistency: 'projection',
      actualConsistency: 'canonical',
      projectionLag: {
        reason: 'projection-watermark-missing',
        expected: { namespace, sourceSequence: '7' },
      },
    });

    await storage.execute(`INSERT INTO projection_watermarks (namespace,projection_name,source_sequence,status,updated_at) VALUES ($1,'temporal-read-model',7,'failed',NOW()) ON CONFLICT (namespace,projection_name) DO UPDATE SET source_sequence=EXCLUDED.source_sequence,status=EXCLUDED.status,updated_at=EXCLUDED.updated_at`, [namespace]);
    const failed = await service.list(namespace, { validAt: '2026-01-15T00:00:00Z', consistency: 'projection', expectedWatermark: { namespace, sourceSequence: '7' } }, 10);
    expect(failed.receipt).toMatchObject({
      projectionLag: {
        reason: 'projection-watermark-failed',
        expected: { namespace, sourceSequence: '7' },
        actual: { namespace, sourceSequence: '7' },
      },
    });

    await storage.execute(`INSERT INTO projection_watermarks (namespace,projection_name,source_sequence,status,updated_at) VALUES ($1,'temporal-read-model',6,'current',NOW()) ON CONFLICT (namespace,projection_name) DO UPDATE SET source_sequence=EXCLUDED.source_sequence,status=EXCLUDED.status,updated_at=EXCLUDED.updated_at`, [namespace]);
    const lagging = await service.list(namespace, { validAt: '2026-01-15T00:00:00Z', consistency: 'projection', expectedWatermark: { namespace, sourceSequence: '7' } }, 10);
    expect(lagging.receipt).toMatchObject({
      projectionLag: {
        reason: 'projection-watermark-lagging',
        expected: { namespace, sourceSequence: '7' },
        actual: { namespace, sourceSequence: '6' },
      },
    });
  });

  it('rebuilds disposable projection rows from canonical history, reports exact mismatch, and restores equality at a numeric watermark', async () => {
    const projections = new TemporalProjectionService(storage);
    await storage.execute(`INSERT INTO temporal_relationship_projection_rows (namespace,projection_name,segment_id,revision_id,source_sequence,projection_definition_version,projected_at) VALUES ($1,'temporal-read-model','seg_a','rev_a_old',2,'test',NOW())`, [namespace]);
    await storage.execute(`INSERT INTO projection_watermarks (namespace,projection_name,source_sequence,status,updated_at) VALUES ($1,'temporal-read-model',2,'lagging',NOW())`, [namespace]);

    const before = await projections.verify(namespace, 'temporal-read-model', '7');
    expect(before).toMatchObject({ consistent: false, projectionWatermark: { sourceSequence: '2' }, missingSegmentIds: ['seg_b'], unexpectedSegmentIds: ['seg_a'] });

    const rebuilt = await projections.rebuild(namespace, 'temporal-read-model', '7', '2026-08-13T00:00:00Z');
    expect(rebuilt).toMatchObject({ sourceWatermark: { namespace, sourceSequence: '7' }, projectedSegmentIds: ['seg_b'], idempotent: false });
    await expect(projections.verify(namespace, 'temporal-read-model', '7')).resolves.toMatchObject({ consistent: true, missingSegmentIds: [], unexpectedSegmentIds: [] });
    await expect(projections.rebuild(namespace, 'temporal-read-model', '7', '2026-08-13T00:01:00Z')).resolves.toMatchObject({ idempotent: true });

    expect(await storage.query('SELECT COUNT(*)::int AS count FROM temporal_relationship_projection_rows WHERE namespace = $1', [namespace])).toEqual([{ count: 1 }]);
    expect(await storage.query('SELECT COUNT(*)::int AS count FROM temporal_relationship_segments WHERE namespace = $1', [namespace])).toEqual([{ count: 3 }]);
  });

  it('uses source sequence rather than non-lexical lifecycle event IDs for lag and rebuild ordering', async () => {
    await storage.execute(`INSERT INTO relationship_lifecycle_events (event_id,namespace,source_sequence,segment_id,revision_id,event_kind,actor,receipt,created_at) VALUES ('event_z_sequence_9',$1,9,'seg_a','rev_a_new','correct','{"kind":"service","id":"test"}','{}','2026-02-02T00:00:00Z'),('event_a_sequence_10',$1,10,'seg_b','rev_b','transition','{"kind":"service","id":"test"}','{}','2026-02-03T00:00:00Z')`, [namespace]);
    await storage.execute(`INSERT INTO projection_watermarks (namespace,projection_name,source_sequence,status,updated_at) VALUES ($1,'temporal-read-model',9,'current',NOW())`, [namespace]);
    const query = await new TemporalQueryService(storage).list(namespace, { validAt: '2026-01-15T00:00:00Z', consistency: 'projection', expectedWatermark: { namespace, sourceSequence: '10' } });
    expect(query.receipt).toMatchObject({ sourceWatermark: { namespace, sourceSequence: '10' }, projectionLag: { reason: 'projection-watermark-lagging', expected: { sourceSequence: '10' }, actual: { sourceSequence: '9' } } });
    const projections = new TemporalProjectionService(storage);
    await expect(projections.rebuild(namespace, 'temporal-read-model', '10', '2026-08-13T00:00:00Z')).resolves.toMatchObject({ sourceWatermark: { namespace, sourceSequence: '10' } });
    await expect(projections.verify(namespace, 'temporal-read-model', '10')).resolves.toMatchObject({ consistent: true, canonicalWatermark: { sourceSequence: '10' }, projectionWatermark: { sourceSequence: '10' } });
    await expect(projections.rebuild(namespace, 'temporal-read-model', '11')).rejects.toThrow('TEMPORAL_SCOPE_INVALID');
    expect(await storage.query('SELECT event_id, source_sequence::text AS source_sequence FROM relationship_lifecycle_events WHERE namespace = $1 ORDER BY source_sequence', [namespace])).toEqual(expect.arrayContaining([{ event_id: 'event_z_sequence_9', source_sequence: '9' }, { event_id: 'event_a_sequence_10', source_sequence: '10' }]));
  });

  it('compares mixed recorded-time cuts deterministically without causal output', async () => {
    const diffs = new TemporalDiffService(storage);
    const result = await diffs.compare(
      namespace,
      { validAt: '2026-01-15T00:00:00Z', recordedAt: '2026-01-15T00:00:00Z' },
      { validAt: '2026-01-15T00:00:00Z', recordedAt: '2026-02-15T00:00:00Z' },
      10,
    );
    expect(result).toMatchObject({
      diff: { added: ['seg_a:rev_a_new'], removed: ['seg_a:rev_a_old'], changed: [], truncated: false },
      receipt: { namespace, sourceWatermark: { namespace, sourceSequence: '7' }, limit: 10 },
    });
    expect(JSON.stringify(result)).not.toMatch(/caus|approv|evidence/i);
  });

  it('rejects invalid scope before any state changes', async () => {
    const service = new TemporalQueryService(storage);
    const before = {
      segments: await storage.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM temporal_relationship_segments WHERE namespace = $1', [namespace]),
      revisions: await storage.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM temporal_relationship_revisions r JOIN temporal_relationship_segments s ON s.segment_id = r.segment_id WHERE s.namespace = $1', [namespace]),
      events: await storage.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM relationship_lifecycle_events WHERE namespace = $1', [namespace]),
    };

    await expect(service.list(namespace, { recordedAt: '2026-01-15T00:00:00Z' })).rejects.toThrow('TEMPORAL_SCOPE_INVALID');

    const after = {
      segments: await storage.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM temporal_relationship_segments WHERE namespace = $1', [namespace]),
      revisions: await storage.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM temporal_relationship_revisions r JOIN temporal_relationship_segments s ON s.segment_id = r.segment_id WHERE s.namespace = $1', [namespace]),
      events: await storage.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM relationship_lifecycle_events WHERE namespace = $1', [namespace]),
    };

    expect(after).toEqual(before);
  });
});