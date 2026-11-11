import { describe, expect, it, vi } from 'vitest';
import { policyDigest, TemporalPostgresRepository } from '../../../src/core/temporal/TemporalPostgresRepository.js';

const policy = { carryPolicy: 'untilInvalidated' as const, dependencySelectors: { source: ['/status'] } };
const segment = () => ({ segmentId: 'seg_1', canonicalRelationshipId: 'rel_1', representation: 'direct' as const, namespace: 'temporal', predicate: 'dependsOn', category: 'logical' as const, sourceRecordId: 'rec_source', targetRecordId: 'rec_target', definitionRecordId: 'rec_definition', policy, policyDigest: policyDigest(policy) });

describe('TemporalPostgresRepository', () => {
  it('rejects a policy whose captured bytes do not match its digest before any write', async () => {
    const tx = { execute: vi.fn(), query: vi.fn() };
    const repository = new TemporalPostgresRepository({ withTransaction: async (work: any) => work(tx) } as never);
    await expect(repository.createSegment({ ...segment(), policyDigest: 'sha256:wrong' })).rejects.toThrow('TEMPORAL_POLICY_PROVENANCE_INVALID');
    expect(tx.execute).not.toHaveBeenCalled();
  });

  it('writes immutable identity, known/unknown revisions, and a namespace-locked numeric event', async () => {
    const tx = { execute: vi.fn(), query: vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([{ source_sequence: '41' }]) };
    const repository = new TemporalPostgresRepository({ withTransaction: async (work: any) => work(tx) } as never);
    await repository.createSegment(segment());
    await repository.appendRevisionInTransaction(tx as never, { revisionId: 'rev_known', segmentId: 'seg_1', ordinal: 1, state: 'active', supportStatus: 'direct', validTime: { from: '2026-01-01T00:00:00.000Z' }, txFrom: '2026-01-02T00:00:00.000Z', actor: { kind: 'service', id: 'test' } });
    await repository.appendRevisionInTransaction(tx as never, { revisionId: 'rev_unknown', segmentId: 'seg_1', ordinal: 2, state: 'pending-revalidation', supportStatus: 'inherited-unverified', validTime: { kind: 'unknown', reason: 'legacy', provenance: 'backfill' }, txFrom: '2026-01-03T00:00:00.000Z', actor: { kind: 'service', id: 'test' } });
    await expect(repository.appendEventInTransaction(tx as never, { eventId: 'event_1', namespace: 'temporal', segmentId: 'seg_1', revisionId: 'rev_unknown', kind: 'transition', actor: { kind: 'service', id: 'test' }, createdAt: '2026-01-03T00:00:00.000Z' })).resolves.toBe('41');
    expect(tx.execute).toHaveBeenCalledTimes(4);
    expect(tx.query.mock.calls[0][0]).toContain('pg_advisory_xact_lock');
    expect(tx.query.mock.calls[1][0]).toContain('MAX(source_sequence)');
    expect(tx.execute.mock.calls[1][1]).toEqual(expect.arrayContaining(['known', '2026-01-01T00:00:00.000Z']));
    expect(tx.execute.mock.calls[2][1]).toEqual(expect.arrayContaining(['unknown', null, null, 'legacy', 'backfill']));
    expect(tx.execute.mock.calls[3][1]).toEqual(expect.arrayContaining(['41']));
  });

  it('closes the exact effective revision before appending its correction and event', async () => {
    const tx = { execute: vi.fn().mockResolvedValueOnce(1).mockResolvedValue(1), query: vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([{ next_ordinal: 2 }]).mockResolvedValueOnce([]).mockResolvedValueOnce([{ source_sequence: '2' }]) };
    const repository = new TemporalPostgresRepository({ withTransaction: async (work: any) => work(tx) } as never);
    await repository.correctInTransaction(tx as never, { expectedRevisionId: 'rev_1', revisionId: 'rev_2', segmentId: 'seg_1', namespace: 'temporal', eventId: 'event_2', kind: 'correct', state: 'active', supportStatus: 'direct', validTime: { kind: 'unknown', reason: 'correction', provenance: 'operator' }, txFrom: '2026-01-04T00:00:00.000Z', actor: { kind: 'service', id: 'test' }, createdAt: '2026-01-04T00:00:00.000Z' });
    expect(tx.execute.mock.calls[0][0]).toContain('WHERE revision_id = $2 AND segment_id = $3 AND tx_to IS NULL');
    expect(tx.execute.mock.calls[1][1]).toEqual(expect.arrayContaining(['rev_2', 'seg_1', 2, 'rev_1']));
  });

  it('rejects stale corrections before appending a revision or event', async () => {
    const tx = { execute: vi.fn().mockResolvedValue(0), query: vi.fn().mockResolvedValue([]) };
    const repository = new TemporalPostgresRepository({ withTransaction: async (work: any) => work(tx) } as never);
    await expect(repository.correctInTransaction(tx as never, { expectedRevisionId: 'stale', revisionId: 'new', segmentId: 'seg_1', namespace: 'temporal', eventId: 'event', kind: 'correct', state: 'active', supportStatus: 'direct', validTime: { kind: 'unknown', reason: 'correction', provenance: 'operator' }, txFrom: '2026-01-04T00:00:00.000Z', actor: { kind: 'service', id: 'test' }, createdAt: '2026-01-04T00:00:00.000Z' })).rejects.toThrow('TEMPORAL_STALE_REVISION');
    expect(tx.execute).toHaveBeenCalledTimes(1);
  });
});