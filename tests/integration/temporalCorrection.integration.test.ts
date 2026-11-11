import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { VdbResolvedConfig } from '../../src/core/config/configTypes.js';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.js';
import { policyDigest, TemporalPostgresRepository } from '../../src/core/temporal/TemporalPostgresRepository.js';

const skip = process.env.SKIP_INTEGRATION_TESTS === '1';
const config: VdbResolvedConfig = { provider: 'postgresql', database: { host: process.env.VDB_DB_HOST || 'localhost', port: Number(process.env.VDB_DB_PORT || 5432), database: process.env.VDB_DB_NAME || 'vdb_test', user: process.env.VDB_DB_USER || 'postgres', password: process.env.VDB_DB_PASSWORD || '', ssl: process.env.VDB_DB_SSL === 'true' }, embedding: { provider: 'openrouter', model: 'test', apiKey: 'test', dimensions: 1536 }, logging: { level: 'info', format: 'text' }, resolvedAt: new Date() };

(skip ? describe.skip : describe)('temporal correction persistence', () => {
  let storage: PostgresStorageProvider;
  const namespace = 'temporal-correction-test';

  const baseCorrectionInput = (overrides: Partial<Parameters<TemporalPostgresRepository['correctInTransaction']>[1]> = {}) => ({
    namespace,
    expectedRevisionId: 'rev_original',
    revisionId: 'rev_corrected',
    segmentId: 'seg_correct',
    eventId: 'event_corrected',
    kind: 'correct' as const,
    state: 'active' as const,
    supportStatus: 'direct' as const,
    validTime: { kind: 'unknown' as const, reason: 'correction', provenance: 'operator' },
    txFrom: '2026-02-01T00:00:00Z',
    actor: { kind: 'service' as const, id: 'operator' },
    createdAt: '2026-02-01T00:00:00Z',
    ...overrides,
  });

  const seedSegment = async (segmentId: string, revisionId: string): Promise<void> => {
    const policy = { carryPolicy: 'always' as const };
    await storage.execute(`INSERT INTO temporal_relationship_segments (segment_id,canonical_relationship_id,representation,namespace,predicate,category,source_record_id,target_record_id,definition_record_id,policy_json,policy_digest) VALUES ($1,$2,'direct',$3,'related','logical','source_v1','target_v1','definition_v1',$4::jsonb,$5)`, [segmentId, `rel_${segmentId}`, namespace, JSON.stringify(policy), policyDigest(policy)]);
    await storage.execute(`INSERT INTO temporal_relationship_revisions (revision_id,segment_id,revision_ordinal,state,support_status,valid_time_kind,valid_time_reason,valid_time_provenance,tx_from,lifecycle_actor) VALUES ($1,$2,1,'active','direct','unknown','legacy','test','2026-01-01T00:00:00Z','{"kind":"service","id":"test"}')`, [revisionId, segmentId]);
  };

  beforeAll(async () => { storage = new PostgresStorageProvider(config); await storage.migrate(); });
  afterAll(async () => { await storage.close(); });
  beforeEach(async () => {
    await storage.execute('TRUNCATE TABLE relationship_lifecycle_events, temporal_relationship_revisions, temporal_relationship_segments, record_version_temporal_revisions, projection_work, projection_watermarks CASCADE');
    await storage.execute(`INSERT INTO namespaces (name) VALUES ($1) ON CONFLICT DO NOTHING`, [namespace]);
    await storage.execute(`INSERT INTO logical_records (logical_id,namespace,logical_type,record_kind,current_record_id,latest_version,created_at,created_by,updated_at) VALUES ('source',$1,'note','user','source_v1',1,NOW(),'test',NOW()),('target',$1,'note','user','target_v1',1,NOW(),'test',NOW()),('definition',$1,'relationship-type-definition','system','definition_v1',1,NOW(),'test',NOW()) ON CONFLICT DO NOTHING`, [namespace]);
    await storage.execute(`INSERT INTO record_versions (record_id,logical_id,namespace,logical_type,record_kind,version,is_current,status,metadata,tags,evidence_mode,embedding_state,created_at,created_by) VALUES ('source_v1','source',$1,'note','user',1,true,'active','{}','{}','none-explicit','pending',NOW(),'test'),('target_v1','target',$1,'note','user',1,true,'active','{}','{}','none-explicit','pending',NOW(),'test'),('definition_v1','definition',$1,'relationship-type-definition','system',1,true,'active','{}','{}','none-explicit','pending',NOW(),'test') ON CONFLICT DO NOTHING`, [namespace]);
    await seedSegment('seg_correct', 'rev_original');
  });

  it('preserves a prior recorded cut, appends correction lineage, and rejects stale correction without an event', async () => {
    const repository = new TemporalPostgresRepository(storage);
    await storage.withTransaction((tx) => repository.correctInTransaction(tx, baseCorrectionInput()));
    expect(await storage.query(`SELECT revision_id FROM temporal_relationship_revisions WHERE segment_id = 'seg_correct' AND tx_from <= '2026-01-15T00:00:00Z' AND (tx_to IS NULL OR tx_to > '2026-01-15T00:00:00Z')`)).toEqual([{ revision_id: 'rev_original' }]);
    expect(await storage.query(`SELECT revision_id, corrected_from_revision_id FROM temporal_relationship_revisions WHERE segment_id = 'seg_correct' AND tx_to IS NULL`)).toEqual([{ revision_id: 'rev_corrected', corrected_from_revision_id: 'rev_original' }]);
    await expect(storage.withTransaction((tx) => repository.correctInTransaction(tx, baseCorrectionInput({ expectedRevisionId: 'rev_original', revisionId: 'rev_stale', eventId: 'event_stale', txFrom: '2026-03-01T00:00:00Z', createdAt: '2026-03-01T00:00:00Z' })))).rejects.toThrow('TEMPORAL_STALE_REVISION');
    expect(await storage.query(`SELECT revision_id FROM temporal_relationship_revisions WHERE revision_id = 'rev_stale'`)).toEqual([]);
    expect(await storage.query(`SELECT event_id FROM relationship_lifecycle_events WHERE event_id = 'event_stale'`)).toEqual([]);
  });

  it('appends engineering transitions (close/supersede/dispute) without correction lineage', async () => {
    const repository = new TemporalPostgresRepository(storage);

    await storage.withTransaction((tx) => repository.correctInTransaction(tx, baseCorrectionInput({ kind: 'close', state: 'closed', revisionId: 'rev_closed', eventId: 'event_closed', txFrom: '2026-02-02T00:00:00Z', createdAt: '2026-02-02T00:00:00Z' })));
    await storage.withTransaction((tx) => repository.correctInTransaction(tx, baseCorrectionInput({ expectedRevisionId: 'rev_closed', kind: 'supersede', state: 'superseded', revisionId: 'rev_superseded', eventId: 'event_superseded', txFrom: '2026-02-03T00:00:00Z', createdAt: '2026-02-03T00:00:00Z' })));
    await storage.withTransaction((tx) => repository.correctInTransaction(tx, baseCorrectionInput({ expectedRevisionId: 'rev_superseded', kind: 'dispute', state: 'disputed', revisionId: 'rev_disputed', eventId: 'event_disputed', txFrom: '2026-02-04T00:00:00Z', createdAt: '2026-02-04T00:00:00Z' })));

    expect(await storage.query(`SELECT revision_id, state, corrected_from_revision_id FROM temporal_relationship_revisions WHERE segment_id = 'seg_correct' ORDER BY revision_ordinal`)).toEqual([
      { revision_id: 'rev_original', state: 'active', corrected_from_revision_id: null },
      { revision_id: 'rev_closed', state: 'closed', corrected_from_revision_id: null },
      { revision_id: 'rev_superseded', state: 'superseded', corrected_from_revision_id: null },
      { revision_id: 'rev_disputed', state: 'disputed', corrected_from_revision_id: null },
    ]);

    expect(await storage.query(`SELECT event_kind, revision_id FROM relationship_lifecycle_events WHERE namespace = $1 ORDER BY source_sequence`, [namespace])).toEqual([
      { event_kind: 'close', revision_id: 'rev_closed' },
      { event_kind: 'supersede', revision_id: 'rev_superseded' },
      { event_kind: 'dispute', revision_id: 'rev_disputed' },
    ]);
  });

  it('serializes concurrent corrections so only one successor/event is appended', async () => {
    const repository = new TemporalPostgresRepository(storage);
    const outcomes = await Promise.allSettled([
      storage.withTransaction((tx) => repository.correctInTransaction(tx, baseCorrectionInput({ revisionId: 'rev_concurrent_a', eventId: 'event_concurrent_a', txFrom: '2026-02-10T00:00:00Z', createdAt: '2026-02-10T00:00:00Z' }))),
      storage.withTransaction((tx) => repository.correctInTransaction(tx, baseCorrectionInput({ revisionId: 'rev_concurrent_b', eventId: 'event_concurrent_b', txFrom: '2026-02-10T00:00:01Z', createdAt: '2026-02-10T00:00:01Z' }))),
    ]);

    expect(outcomes.filter((outcome) => outcome.status === 'fulfilled')).toHaveLength(1);
    expect(outcomes.filter((outcome) => outcome.status === 'rejected')).toHaveLength(1);
    const rejected = outcomes.find((outcome) => outcome.status === 'rejected');
    expect(rejected?.status).toBe('rejected');
    if (rejected?.status === 'rejected') expect(String(rejected.reason)).toContain('TEMPORAL_STALE_REVISION');

    expect(await storage.query(`SELECT revision_id, corrected_from_revision_id FROM temporal_relationship_revisions WHERE segment_id = 'seg_correct' AND revision_id IN ('rev_concurrent_a','rev_concurrent_b') ORDER BY revision_id`)).toHaveLength(1);
    expect(await storage.query(`SELECT event_id FROM relationship_lifecycle_events WHERE event_id IN ('event_concurrent_a','event_concurrent_b') ORDER BY event_id`)).toHaveLength(1);
    expect(await storage.query(`SELECT event_id FROM relationship_lifecycle_events WHERE event_id = 'event_concurrent_a' OR event_id = 'event_concurrent_b'`)).toHaveLength(1);
  });

  it('enforces valid and transaction interval ordering in both temporal revision stores without durable invalid rows', async () => {
    await expect(storage.execute(`INSERT INTO temporal_relationship_revisions (revision_id,segment_id,revision_ordinal,state,support_status,valid_time_kind,valid_from,valid_to,tx_from,lifecycle_actor) VALUES ('rev_bad_valid','seg_correct',2,'active','direct','known','2026-02-01T00:00:00Z','2026-01-01T00:00:00Z','2026-01-01T00:00:00Z','{}')`)).rejects.toThrow();
    await expect(storage.execute(`INSERT INTO temporal_relationship_revisions (revision_id,segment_id,revision_ordinal,state,support_status,valid_time_kind,valid_from,tx_from,tx_to,lifecycle_actor) VALUES ('rev_bad_tx','seg_correct',2,'active','direct','known','2026-01-01T00:00:00Z','2026-01-01T00:00:00Z','2026-01-01T00:00:00Z','{}')`)).rejects.toThrow();
    await expect(storage.execute(`INSERT INTO record_version_temporal_revisions (record_id,revision_ordinal,valid_time_kind,valid_from,valid_to,tx_from) VALUES ('source_v1',1,'known','2026-02-01T00:00:00Z','2026-01-01T00:00:00Z','2026-01-01T00:00:00Z')`)).rejects.toThrow();
    await expect(storage.execute(`INSERT INTO record_version_temporal_revisions (record_id,revision_ordinal,valid_time_kind,valid_from,tx_from,tx_to) VALUES ('source_v1',1,'known','2026-01-01T00:00:00Z','2026-01-01T00:00:00Z','2026-01-01T00:00:00Z')`)).rejects.toThrow();
    expect(await storage.query(`SELECT revision_id FROM temporal_relationship_revisions WHERE revision_id LIKE 'rev_bad_%'`)).toEqual([]);
    expect(await storage.query(`SELECT record_id FROM record_version_temporal_revisions WHERE record_id = 'source_v1'`)).toEqual([]);
  });
});