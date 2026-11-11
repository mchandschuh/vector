import { describe, expect, it, vi } from 'vitest';
import { TemporalProjectionService } from '../../../src/core/temporal/TemporalProjectionService.js';

describe('TemporalProjectionService', () => {
  it('rebuilds only derived rows at a numeric canonical watermark and reports idempotence', async () => {
    const tx = {
      query: vi.fn()
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{ source_sequence: '12' }])
        .mockResolvedValueOnce([{ segment_id: 'seg_a', revision_id: 'rev_a' }])
        .mockResolvedValueOnce([{ segment_id: 'seg_a', revision_id: 'rev_a' }]),
      execute: vi.fn().mockResolvedValue(1),
    };
    const service = new TemporalProjectionService({ withTransaction: async (work) => work(tx as never) });

    await expect(service.rebuild('work', 'current', '12', '2026-08-13T00:00:00.000Z')).resolves.toEqual({
      namespace: 'work', projectionName: 'current', sourceWatermark: { namespace: 'work', sourceSequence: '12' }, projectedSegmentIds: ['seg_a'], idempotent: true,
    });
    expect(tx.query.mock.calls[0][1]).toEqual(['temporal-projection:work:current']);
    expect(tx.execute.mock.calls.map(([sql]) => String(sql))).toEqual(expect.arrayContaining([
      expect.stringContaining('DELETE FROM temporal_relationship_projection_rows'),
      expect.stringContaining('INSERT INTO temporal_relationship_projection_rows'),
      expect.stringContaining('INSERT INTO projection_watermarks'),
    ]));
    expect(tx.execute.mock.calls.map(([sql]) => String(sql)).join('\n')).not.toContain('temporal_relationship_segments SET');
  });

  it('reports exact missing and unexpected projection rows without authoring canonical data', async () => {
    const tx = {
      query: vi.fn()
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{ source_sequence: '12' }])
        .mockResolvedValueOnce([{ segment_id: 'seg_a', revision_id: 'rev_a' }, { segment_id: 'seg_b', revision_id: 'rev_b' }])
        .mockResolvedValueOnce([{ segment_id: 'seg_a', revision_id: 'rev_wrong' }, { segment_id: 'seg_extra', revision_id: 'rev_extra' }])
        .mockResolvedValueOnce([{ source_sequence: '11' }]),
      execute: vi.fn(),
    };
    const service = new TemporalProjectionService({ withTransaction: async (work) => work(tx as never) });

    await expect(service.verify('work', 'current', '12')).resolves.toMatchObject({
      canonicalWatermark: { namespace: 'work', sourceSequence: '12' },
      projectionWatermark: { namespace: 'work', sourceSequence: '11' },
      consistent: false,
      missingSegmentIds: ['seg_a', 'seg_b'],
      unexpectedSegmentIds: ['seg_a', 'seg_extra'],
    });
    expect(tx.execute).not.toHaveBeenCalled();
  });

  it('compares the projection watermark as a numeric source sequence rather than raw text', async () => {
    const tx = {
      query: vi.fn()
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{ source_sequence: '10' }])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{ source_sequence: '010' }]),
      execute: vi.fn(),
    };
    const service = new TemporalProjectionService({ withTransaction: async (work) => work(tx as never) });
    await expect(service.verify('work', 'current', '10')).rejects.toThrow('TEMPORAL_SCOPE_INVALID');
    expect(tx.execute).not.toHaveBeenCalled();
  });

  it('rejects a requested watermark ahead of canonical history before derived writes', async () => {
    const tx = {
      query: vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([{ source_sequence: '9' }]),
      execute: vi.fn(),
    };
    const service = new TemporalProjectionService({ withTransaction: async (work) => work(tx as never) });

    await expect(service.rebuild('work', 'current', '10')).rejects.toThrow('TEMPORAL_SCOPE_INVALID');
    expect(tx.execute).not.toHaveBeenCalled();
  });
});