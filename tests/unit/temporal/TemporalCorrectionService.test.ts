import { describe, expect, it, vi } from 'vitest';
import { TemporalCorrectionService } from '../../../src/core/temporal/TemporalCorrectionService.js';

describe('TemporalCorrectionService', () => {
  it('takes recorded transaction time exclusively from the core clock', async () => {
    const tx = {
      execute: vi.fn().mockResolvedValueOnce(1).mockResolvedValue(1),
      query: vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([{ next_ordinal: 2 }]).mockResolvedValueOnce([]).mockResolvedValueOnce([{ source_sequence: '1' }]),
    };
    const storage = { withTransaction: async (work: (transaction: typeof tx) => Promise<void>) => work(tx) };
    const service = new TemporalCorrectionService(storage as never, { generate: vi.fn((prefix: string) => prefix === 'rev_' ? 'rev_clock' : 'evt_clock') } as never, { now: () => '2026-04-01T00:00:00.000Z', nowDate: () => new Date('2026-04-01T00:00:00.000Z') });

    await expect(service.correct({ namespace: 'work', segmentId: 'seg_1', expectedRevisionId: 'rev_1', validTime: { from: '2026-01-01T00:00:00.000Z', to: '2026-02-01T00:00:00.000Z' }, actor: { kind: 'service', id: 'test' } })).resolves.toMatchObject({ recordedAt: '2026-04-01T00:00:00.000Z', revisionId: 'rev_clock', eventId: 'evt_clock' });
    expect(tx.execute.mock.calls[0][1]).toEqual(['2026-04-01T00:00:00.000Z', 'rev_1', 'seg_1']);
    expect(tx.execute.mock.calls[1][1]).toEqual(expect.arrayContaining(['2026-04-01T00:00:00.000Z']));
    expect(tx.execute.mock.calls[2][1]).toEqual(expect.arrayContaining(['2026-04-01T00:00:00.000Z']));
  });
});