import { describe, expect, it } from 'vitest';
import { TemporalLifecycleTransactionCoordinator, type TemporalLifecycleTransactionPlan } from '../../../src/core/temporal/TemporalLifecycleTransactionCoordinator.js';
import { policyDigest } from '../../../src/core/temporal/TemporalPostgresRepository.js';

const policy = { carryPolicy: 'always' as const };
function fixture(stage: string, calls: string[]): TemporalLifecycleTransactionPlan {
  const fail = (name: string) => { if (stage === name) throw new Error(`${name}-failure`); };
  return {
    writeCandidateRecord: async () => { calls.push('record'); fail('record'); },
    segment: { segmentId: 'segment', canonicalRelationshipId: 'relationship', representation: 'direct', namespace: 'work', predicate: 'related', category: 'logical', sourceRecordId: 'source-v1', targetRecordId: 'target-v1', definitionRecordId: 'definition-v1', policy, policyDigest: policyDigest(policy) },
    revision: { revisionId: 'revision', segmentId: 'segment', ordinal: 1, state: 'active', supportStatus: 'direct', validTime: { kind: 'unknown', reason: 'legacy', provenance: 'backfill' }, txFrom: '2026-08-04T20:00:00.000Z', actor: { kind: 'service', id: 'test' } },
    event: { eventId: 'event', namespace: 'work', segmentId: 'segment', revisionId: 'revision', kind: 'transition', actor: { kind: 'service', id: 'test' }, createdAt: '2026-08-04T20:00:00.000Z' },
    acknowledgeProjection: async (_tx, sequence) => { calls.push(`projection:${sequence}`); fail('projection'); },
  };
}

describe('TemporalLifecycleTransactionCoordinator', () => {
  it('orders record, segment, revision, event, and projection in one root transaction', async () => {
    const calls: string[] = [];
    const tx = { query: async (sql: string) => { if (sql.includes('MAX(source_sequence)')) return [{ source_sequence: '7' }]; calls.push(sql.includes('pg_advisory_xact_lock') ? 'event-lock' : 'query'); return []; }, execute: async (sql: string) => { calls.push(sql.includes('segments') ? 'segment' : sql.includes('revisions') ? 'revision' : 'event'); return 1; } } as any;
    const coordinator = new TemporalLifecycleTransactionCoordinator({ withTransaction: async (work: any) => work(tx) } as any);
    await expect(coordinator.execute(fixture('none', calls))).resolves.toMatchObject({ sourceSequence: '7' });
    expect(calls).toEqual(['record', 'segment', 'revision', 'event-lock', 'event', 'projection:7']);
  });

  it('keeps every manifest-selected transition and one projection acknowledgement in the same root transaction', async () => {
    const calls: string[] = [];
    const tx = { query: async (sql: string) => { if (sql.includes('MAX(source_sequence)')) return [{ source_sequence: String(calls.filter((call) => call === 'event').length + 1) }]; calls.push(sql.includes('pg_advisory_xact_lock') ? 'event-lock' : 'query'); return []; }, execute: async (sql: string) => { calls.push(sql.includes('segments') ? 'segment' : sql.includes('revisions') ? 'revision' : 'event'); return 1; } } as any;
    const coordinator = new TemporalLifecycleTransactionCoordinator({ withTransaction: async (work: any) => work(tx) } as any);
    const first = fixture('none', calls); const second = fixture('none', calls);
    const receipts = await coordinator.executeMany({ writeCandidateRecord: first.writeCandidateRecord, transitions: [first, { ...second, segment: { ...second.segment, segmentId: 'segment-2', canonicalRelationshipId: 'relationship-2' }, revision: { ...second.revision, segmentId: 'segment-2', revisionId: 'revision-2' }, event: { ...second.event, segmentId: 'segment-2', revisionId: 'revision-2', eventId: 'event-2' } }], acknowledgeProjection: async (_tx, sequences) => { calls.push(`projection:${sequences.join(',')}`); } });
    expect(receipts).toHaveLength(2);
    expect(calls).toEqual(['record', 'segment', 'revision', 'event-lock', 'event', 'segment', 'revision', 'event-lock', 'event', 'projection:1,2']);
  });

  it('closes a carried predecessor revision before appending its successor segment', async () => {
    const statements: Array<{ sql: string; values: unknown[] | undefined }> = [];
    const tx = { query: async (sql: string) => sql.includes('MAX(source_sequence)') ? [{ source_sequence: '1' }] : [], execute: async (sql: string, values?: unknown[]) => { statements.push({ sql, values }); return 1; } } as any;
    const coordinator = new TemporalLifecycleTransactionCoordinator({ withTransaction: async (work: any) => work(tx) } as any);
    const transition = fixture('none', []);
    await coordinator.executeMany({ writeCandidateRecord: transition.writeCandidateRecord, transitions: [{ ...transition, predecessorSegmentId: 'predecessor-segment' }], acknowledgeProjection: async () => {} });
    expect(statements[0]).toMatchObject({ sql: expect.stringContaining('UPDATE temporal_relationship_revisions SET tx_to'), values: ['2026-08-04T20:00:00.000Z', 'predecessor-segment'] });
    expect(statements[1]?.sql).toContain('INSERT INTO temporal_relationship_segments');
  });


  for (const stage of ['record', 'segment', 'revision', 'event', 'projection']) {
    it(`propagates a ${stage} failure from the root transaction`, async () => {
      const calls: string[] = []; let committed = false;
      const tx = { query: async (sql: string) => { if (sql.includes('MAX(source_sequence)')) { if (stage === 'event') throw new Error('event-failure'); return [{ source_sequence: '1' }]; } return []; }, execute: async (sql: string) => { const name = sql.includes('segments') ? 'segment' : sql.includes('revisions') ? 'revision' : 'event'; if (stage === name) throw new Error(`${name}-failure`); return 1; } } as any;
      const coordinator = new TemporalLifecycleTransactionCoordinator({ withTransaction: async (work: any) => { try { const value = await work(tx); committed = true; return value; } catch (error) { throw error; } } } as any);
      await expect(coordinator.execute(fixture(stage, calls))).rejects.toThrow(`${stage}-failure`);
      expect(committed).toBe(false);
    });
  }
});