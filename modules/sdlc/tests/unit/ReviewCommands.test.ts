import { describe, expect, it } from 'vitest';
import { createReviewCommands } from '../../src/ReviewCommands.mjs';
const snapshot = { namespace: 'team', logicalId: 'snapshot', recordId: 's1', version: 1 };
const input = { externalIdentity: { system: 'github', externalId: 'pr-42' }, round: 1, reviewer: { kind: 'human', id: 'reviewer' }, disposition: 'approved', reviewedSnapshot: snapshot };
describe('SDLC review ingestion and invalidation', () => {
  it('appends each review round and preserves the exact reviewed snapshot', async () => {
    const [ingest] = createReviewCommands(); const writes: any[] = [];
    const output = await ingest.run(input, { namespace: 'team', dryRun: false, clock: { now: () => new Date('2026-08-03T00:00:00Z') }, records: { create: async (record) => { writes.push(record); return { logicalId: record.logicalId, recordId: 'review-v1' }; } } });
    expect(output).toMatchObject({ status: 'ingested', persisted: true }); expect(writes[0]).toMatchObject({ logicalType: 'review', payload: { reviewedSnapshot: snapshot, reviewedAt: '2026-08-03T00:00:00.000Z' } });
  });
  it('reports changed current snapshot as invalidated without mutation', async () => {
    const [, report] = createReviewCommands(); const records = { get: async () => ({ payload: { reviewedSnapshot: snapshot } }) };
    await expect(report.run({ reviewId: 'review-1', currentSnapshot: snapshot }, { namespace: 'team', records })).resolves.toMatchObject({ status: 'current' });
    await expect(report.run({ reviewId: 'review-1', currentSnapshot: { ...snapshot, recordId: 's2' } }, { namespace: 'team', records })).resolves.toMatchObject({ status: 'invalidated', reasons: ['REVIEW_SNAPSHOT_CHANGED'] });
  });
  it('plans ingestion without writing during dry-run', async () => {
    const [ingest] = createReviewCommands();
    await expect(ingest.run(input, { namespace: 'team', dryRun: true, clock: { now: () => new Date('2026-08-03T00:00:00Z') }, records: { create: async () => { throw new Error('must not write'); } } })).resolves.toMatchObject({ status: 'ingested', persisted: false, dryRun: true });
  });
  it('rejects agent approval claims before a review write', async () => { const [ingest] = createReviewCommands(); await expect(ingest.run({ ...input, reviewer: { kind: 'agent', id: 'agent' } }, { namespace: 'team', dryRun: false, clock: { now: () => new Date() }, records: { create: async () => { throw new Error('must not write'); } } })).rejects.toMatchObject({ code: 'SDLC_REVIEW_APPROVAL_REQUIRES_HUMAN' }); });
});