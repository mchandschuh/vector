import { describe, expect, it, vi } from 'vitest';
import { TemporalQueryService } from '../../../src/core/temporal/TemporalQueryService.js';

describe('TemporalQueryService', () => {
  it('uses canonical cuts, keeps unknown-valid rows separate, and returns a resolved receipt', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce([{ source_sequence: '12' }])
      .mockResolvedValueOnce([
        {
          segmentId: 's1',
          revisionId: 'r1',
          revisionOrdinal: 1,
          canonicalRelationshipId: 'rel_1',
          logicalRelationshipId: 'logical-rel-1',
          predecessorRelationshipId: 'rel_0',
          inheritedFromSegmentId: 's0',
          predicate: 'tracks',
          state: 'active',
          supportStatus: 'direct',
          sourceRecordId: 'source_v1',
          targetRecordId: 'target_v1',
          policyDigest: 'sha256:x',
          validTimeKind: 'known',
          ownerAvailabilityState: 'version-mismatch',
          ownerModuleId: 'demo',
          expectedModuleVersion: '1.0.0',
          actualModuleVersion: '2.0.0',
        },
      ])
      .mockResolvedValueOnce([
        {
          segmentId: 's2',
          revisionId: 'r2',
          predicate: 'tracks',
          state: 'active',
          supportStatus: 'direct',
          sourceRecordId: 'source_v1',
          targetRecordId: 'target_v1',
          policyDigest: 'sha256:y',
          validTimeKind: 'unknown',
          validTimeReason: 'legacy',
          validTimeProvenance: 'backfill',
        },
      ]);

    const result = await new TemporalQueryService({ query }).list('work', {
      validAt: '2026-01-01T00:00:00Z',
      recordedAt: '2026-01-02T00:00:00Z',
      includeIndeterminate: true,
    });

    expect(query.mock.calls[1]?.[0]).toContain("r.valid_time_kind = 'known'");
    expect(result).toMatchObject({
      sourceSequence: '12',
      matches: [expect.objectContaining({ logicalRelationshipId: 'logical-rel-1', predecessorRelationshipId: 'rel_0', inheritedFromSegmentId: 's0', ownerAvailability: { state: 'version-mismatch', moduleId: 'demo', expectedModuleVersion: '1.0.0', actualModuleVersion: '2.0.0' } })],
      indeterminate: [{ segmentId: 's2' }],
      receipt: {
        validAt: '2026-01-01T00:00:00Z',
        recordedAt: '2026-01-02T00:00:00Z',
        declaredConsistency: 'canonical',
        actualConsistency: 'canonical',
        sourceWatermark: { namespace: 'work', sourceSequence: '12' },
      },
    });
  });

  it('returns a stable continuation cursor and resumes from it', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce([{ source_sequence: '9' }])
      .mockResolvedValueOnce([
        {
          segmentId: 's1',
          revisionId: 'r1',
          revisionOrdinal: 1,
          predicate: 'tracks',
          state: 'active',
          supportStatus: 'direct',
          sourceRecordId: 'source_v1',
          targetRecordId: 'target_v1',
          policyDigest: 'sha256:x',
          validTimeKind: 'known',
        },
        {
          segmentId: 's2',
          revisionId: 'r2',
          revisionOrdinal: 1,
          predicate: 'tracks',
          state: 'active',
          supportStatus: 'direct',
          sourceRecordId: 'source_v1',
          targetRecordId: 'target_v1',
          policyDigest: 'sha256:y',
          validTimeKind: 'known',
        },
      ])
      .mockResolvedValueOnce([{ source_sequence: '9' }])
      .mockResolvedValueOnce([
        {
          segmentId: 's2',
          revisionId: 'r2',
          revisionOrdinal: 1,
          predicate: 'tracks',
          state: 'active',
          supportStatus: 'direct',
          sourceRecordId: 'source_v1',
          targetRecordId: 'target_v1',
          policyDigest: 'sha256:y',
          validTimeKind: 'known',
        },
      ]);

    const service = new TemporalQueryService({ query });
    const pageOne = await service.list('work', { validAt: '2026-01-01T00:00:00Z' }, 1);
    expect(pageOne.matches.map((row) => row.segmentId)).toEqual(['s1']);
    expect(typeof pageOne.nextCursor).toBe('string');

    const pageTwo = await service.list('work', { validAt: '2026-01-01T00:00:00Z' }, 1, pageOne.nextCursor);
    expect(pageTwo.matches.map((row) => row.segmentId)).toEqual(['s2']);
    expect(pageTwo.receipt.recordedAt).toBe(pageOne.receipt.recordedAt);
    expect(pageTwo.receipt.validAt).toBe(pageOne.receipt.validAt);
  });

  it('rejects cursor reuse when valid/recorded scope, consistency, or indeterminate mode changes', async () => {
    const row = { segmentId: 's1', revisionId: 'r1', revisionOrdinal: 1, canonicalRelationshipId: 'rel_1', logicalRelationshipId: 'logical-rel-1', predicate: 'tracks', state: 'active', supportStatus: 'direct', sourceRecordId: 'source_v1', targetRecordId: 'target_v1', policyDigest: 'sha256:x', effectivePolicyDigest: 'sha256:effective', validTimeKind: 'known' as const };
    const query = vi.fn().mockResolvedValueOnce([{ source_sequence: '9' }]).mockResolvedValueOnce([row, { ...row, segmentId: 's2', revisionId: 'r2' }]);
    const service = new TemporalQueryService({ query });
    const first = await service.list('work', { validAt: '2026-01-01T00:00:00Z', recordedAt: '2026-01-02T00:00:00Z' }, 1);
    for (const changedScope of [
      { validAt: '2026-01-03T00:00:00Z', recordedAt: '2026-01-02T00:00:00Z' },
      { validAt: '2026-01-01T00:00:00Z', recordedAt: '2026-01-03T00:00:00Z' },
      { validAt: '2026-01-01T00:00:00Z', recordedAt: '2026-01-02T00:00:00Z', consistency: 'projection' as const },
      { validAt: '2026-01-01T00:00:00Z', recordedAt: '2026-01-02T00:00:00Z', includeIndeterminate: true },
    ]) await expect(service.list('work', changedScope, 1, first.nextCursor)).rejects.toThrow('TEMPORAL_SCOPE_INVALID');
  });

  it('reports projection consistency fallback metadata when projection cannot satisfy the declared cut', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce([{ source_sequence: '12' }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ source_sequence: '10', status: 'current' }]);

    const result = await new TemporalQueryService({ query }).list('work', {
      validAt: '2026-01-01T00:00:00Z',
      consistency: 'projection',
      expectedWatermark: { namespace: 'work', sourceSequence: '12' },
    });

    expect(result.receipt).toMatchObject({
      declaredConsistency: 'projection',
      actualConsistency: 'canonical',
      projectionLag: {
        reason: 'projection-watermark-lagging',
        expected: { namespace: 'work', sourceSequence: '12' },
        actual: { namespace: 'work', sourceSequence: '10' },
      },
    });
  });

  it('rejects invalid scope, namespace, bounds, and cursor values', async () => {
    const service = new TemporalQueryService({ query: vi.fn() });
    await expect(service.list('', {})).rejects.toThrow('TEMPORAL_SCOPE_INVALID');
    await expect(service.list('work', {}, 0)).rejects.toThrow('TEMPORAL_SCOPE_INVALID');
    await expect(service.list('work', { recordedAt: '2026-01-01T00:00:00Z' })).rejects.toThrow('TEMPORAL_SCOPE_INVALID');
    await expect(service.list('work', { expectedWatermark: { namespace: 'other', sourceSequence: '1' } })).rejects.toThrow('TEMPORAL_SCOPE_INVALID');
    await expect(service.list('work', { validAt: '2026-01-01T00:00:00Z' }, 1, 'not-a-cursor')).rejects.toThrow('TEMPORAL_SCOPE_INVALID');
  });
});
