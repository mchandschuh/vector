import { describe, expect, it, vi } from 'vitest';
import { TemporalBackfillService } from '../../../src/core/temporal/TemporalBackfillService.js';

const candidate = (overrides: Record<string, unknown> = {}) => ({ source_kind: 'direct', source_id: 'rel_1', namespace: 'work', predicate: 'dependsOn', category: 'logical', source_record_id: 'source_v1', target_record_id: 'target_v1', definition_record_id: 'definition_v1', assertion_id: null, created_at: '2026-01-01T00:00:00Z', policy: { carryPolicy: 'always' }, ...overrides });

describe('TemporalBackfillService', () => {
  it('uses explicit temporal backfill valid-time metadata when provided', async () => {
    const tx = { query: vi.fn().mockResolvedValue([candidate({ metadata: { temporalBackfillValidTime: { from: '2026-01-01T00:00:00Z', to: '2026-02-01T00:00:00Z' } } })]), execute: vi.fn().mockResolvedValue(1) };
    const service = new TemporalBackfillService({ withTransaction: async (work) => work(tx as never) });
    await expect(service.backfillNamespace('work')).resolves.toEqual({ created: 1, repairs: 0 });
    expect(tx.execute.mock.calls[1][1]).toEqual(expect.arrayContaining(['known', '2026-01-01T00:00:00.000Z', '2026-02-01T00:00:00.000Z', null, null]));
  });

  it('routes malformed explicit valid-time metadata to repair instead of creating a canonical segment', async () => {
    const tx = { query: vi.fn().mockResolvedValue([candidate({ metadata: { temporalBackfillValidTime: { from: 'bad-timestamp' } } })]), execute: vi.fn().mockResolvedValue(1) };
    const service = new TemporalBackfillService({ withTransaction: async (work) => work(tx as never) });
    await expect(service.backfillNamespace('work')).resolves.toEqual({ created: 0, repairs: 1 });
    expect(tx.execute).toHaveBeenCalledTimes(1);
    expect(tx.execute.mock.calls[0][0]).toContain('temporal_backfill_repairs');
    expect(tx.execute.mock.calls[0][1]).toEqual(expect.arrayContaining(['legacy-invalid-valid-time']));
  });

  it('creates an unknown-valid direct segment from only exact legacy provenance', async () => {
    const tx = { query: vi.fn().mockResolvedValue([candidate()]), execute: vi.fn().mockResolvedValue(1) };
    const service = new TemporalBackfillService({ withTransaction: async (work) => work(tx as never) });
    await expect(service.backfillNamespace('work')).resolves.toEqual({ created: 1, repairs: 0 });
    expect(tx.execute.mock.calls[0][0]).toContain('temporal_relationship_segments');
    expect(tx.execute.mock.calls[1][0]).toContain('temporal_relationship_revisions');
    expect(tx.execute.mock.calls[1][1]).toEqual(expect.arrayContaining(['unknown', 'legacy-no-valid-time', 'backfill']));
  });

  it('records unresolved legacy input for repair without creating a canonical segment', async () => {
    const tx = { query: vi.fn().mockResolvedValue([candidate({ source_record_id: null })]), execute: vi.fn().mockResolvedValue(1) };
    const service = new TemporalBackfillService({ withTransaction: async (work) => work(tx as never) });
    await expect(service.backfillNamespace('work')).resolves.toEqual({ created: 0, repairs: 1 });
    expect(tx.execute).toHaveBeenCalledTimes(1);
    expect(tx.execute.mock.calls[0][0]).toContain('temporal_backfill_repairs');
    expect(tx.execute.mock.calls[0][1]).toEqual(expect.arrayContaining(['legacy-unresolved-endpoint']));
  });
});
