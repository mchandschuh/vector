import { describe, expect, it, vi } from 'vitest';
import { temporalRelationshipsCommand } from '../../../src/commands/temporal/relationships.command.js';

describe('temporal relationships command', () => {
  it('routes a closed temporal scope and returns a normalized success envelope', async () => {
    const temporalQueries = {
      list: vi.fn().mockResolvedValue({
        matches: [{
          segmentId: 'seg_1',
          revisionId: 'rev_1',
          canonicalRelationshipId: 'rel_1',
          logicalRelationshipId: 'lrel_1',
          predicate: 'depends-on',
          state: 'active',
          supportStatus: 'verified',
          sourceRecordId: 'source_v1',
          targetRecordId: 'target_v1',
          policyDigest: 'sha256:abc',
          effectivePolicyDigest: 'sha256:effective-abc',
          validTimeKind: 'known',
        }],
        indeterminate: [{
          segmentId: 'seg_unknown',
          revisionId: 'rev_unknown',
          canonicalRelationshipId: 'rel_unknown',
          predicate: 'depends-on',
          state: 'active',
          supportStatus: 'pending',
          sourceRecordId: 'source_v1',
          targetRecordId: 'target_v2',
          policyDigest: 'sha256:def',
          effectivePolicyDigest: 'sha256:effective-def',
          validTimeKind: 'unknown',
          validTimeReason: 'legacy-no-valid-time',
          validTimeProvenance: 'backfill',
        }],
        sourceSequence: '12',
        receipt: {
          validAt: '2026-01-01T00:00:00Z',
          recordedAt: '2026-01-02T00:00:00Z',
          declaredConsistency: 'projection',
          actualConsistency: 'canonical',
          sourceWatermark: {
            namespace: 'work',
            sourceSequence: '12',
          },
        },
        nextCursor: 'cursor_1',
      }),
    };

    const result = await temporalRelationshipsCommand.run(
      temporalRelationshipsCommand.parse({
        validAt: '2026-01-01T00:00:00Z',
        cursor: 'opaque-cursor',
        consistency: 'projection',
        expectedWatermark: '11',
        includeIndeterminate: true,
        limit: 2,
      }),
      { namespace: 'work', temporalQueries } as never,
    );

    expect(temporalQueries.list).toHaveBeenCalledWith(
      'work',
      expect.objectContaining({
        validAt: '2026-01-01T00:00:00Z',
        consistency: 'projection',
        includeIndeterminate: true,
        expectedWatermark: { namespace: 'work', sourceSequence: '11' },
      }),
      2,
      'opaque-cursor',
    );
    expect(result).toMatchObject({
      success: true,
      action: 'relationships',
      result: {
        relationships: [{ segmentId: 'seg_1', effectiveRevisionId: 'rev_1', canonicalRelationshipId: 'rel_1', logicalRelationshipId: 'lrel_1', effectivePolicyDigest: 'sha256:effective-abc', validTime: { kind: 'known' } }],
        indeterminateRelationships: [{ segmentId: 'seg_unknown', validTime: { kind: 'unknown', reason: 'legacy-no-valid-time', provenance: 'backfill' } }],
        temporal: {
          validAt: '2026-01-01T00:00:00Z',
          recordedAt: '2026-01-02T00:00:00Z',
          declaredConsistency: 'projection',
          actualConsistency: 'canonical',
          sourceWatermark: { namespace: 'work', sourceSequence: '12' },
        },
        sourceSequence: '12',
        nextCursor: 'cursor_1',
      },
    });
  });

  it('fails closed when temporal scope is malformed', async () => {
    const temporalQueries = { list: vi.fn() };

    const result = await temporalRelationshipsCommand.run(
      temporalRelationshipsCommand.parse({
        recordedAt: '2026-01-01T00:00:00Z',
      }),
      { namespace: 'work', temporalQueries } as never,
    );

    expect(temporalQueries.list).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      success: false,
      action: 'relationships',
      error: {
        code: 'TEMPORAL_SCOPE_INVALID',
      },
    });
    expect(temporalRelationshipsCommand.exitCode?.({} as never, result)).toBe(1);
  });
  it('returns a temporal scope failure when the public continuation cursor is invalid', async () => {
    const temporalQueries = { list: vi.fn().mockRejectedValue(new Error('TEMPORAL_SCOPE_INVALID:cursor must be a valid temporal query cursor token.')) };
    const result = await temporalRelationshipsCommand.run(temporalRelationshipsCommand.parse({ cursor: 'invalid', limit: 1 }), { namespace: 'work', temporalQueries } as never);
    expect(temporalQueries.list).toHaveBeenCalledWith('work', expect.anything(), 1, 'invalid');
    expect(result).toMatchObject({ success: false, error: { code: 'TEMPORAL_SCOPE_INVALID' } });
  });
});