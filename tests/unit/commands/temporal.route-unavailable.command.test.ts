import { describe, expect, it } from 'vitest';
import { temporalRelationshipCloseCommand } from '../../../src/commands/temporal/relationship-close.command.js';
import { temporalRelationshipSupersedeCommand } from '../../../src/commands/temporal/relationship-supersede.command.js';
import { temporalRelationshipCorrectCommand } from '../../../src/commands/temporal/relationship-correct.command.js';
import { temporalRelationshipDisputeCommand } from '../../../src/commands/temporal/relationship-dispute.command.js';

describe('temporal route-unavailable command surfaces', () => {
  it('returns a stable TEMPORAL_ROUTE_UNAVAILABLE failure envelope for planned command routes', async () => {
    const commands = [
      temporalRelationshipCloseCommand,
      temporalRelationshipSupersedeCommand,
      temporalRelationshipDisputeCommand,
    ];

    for (const command of commands) {
      const result = await command.run(command.parse({ 'segment-id': 'seg_1', from: 'a', to: 'b' }), { namespace: 'work' } as never);
      expect(result).toMatchObject({
        success: false,
        action: 'temporal route unavailable',
        error: {
          code: 'TEMPORAL_ROUTE_UNAVAILABLE',
        },
      });
      expect(command.exitCode?.({} as never, result as never)).toBe(1);
    }
  });

  it('routes correction through the core correction facade and preserves its receipt', async () => {
    const temporalCorrections = {
      correct: async () => ({ namespace: 'work', segmentId: 'seg_1', expectedRevisionId: 'rev_1', revisionId: 'rev_2', eventId: 'evt_2', recordedAt: '2026-08-13T00:00:00.000Z', correlationId: 'corr_1' }),
    };
    const result = await temporalRelationshipCorrectCommand.run(
      temporalRelationshipCorrectCommand.parse({ 'segment-id': 'seg_1', ifRevision: 'rev_1', correlationId: 'corr_1' }),
      { namespace: 'work', temporalCorrections } as never,
    );
    expect(result).toMatchObject({ success: true, action: 'relationship correct', result: { revisionId: 'rev_2', correlationId: 'corr_1' } });
  });

  it('fails without a correction CAS revision before invoking the facade', async () => {
    const temporalCorrections = { correct: async () => { throw new Error('must not run'); } };
    const result = await temporalRelationshipCorrectCommand.run(
      temporalRelationshipCorrectCommand.parse({ 'segment-id': 'seg_1' }),
      { namespace: 'work', temporalCorrections } as never,
    );
    expect(result).toMatchObject({ success: false, error: { code: 'TEMPORAL_SCOPE_INVALID' } });
  });

  it('rejects a reversed correction valid interval before invoking the facade', async () => {
    const temporalCorrections = { correct: async () => { throw new Error('must not run'); } };
    const result = await temporalRelationshipCorrectCommand.run(
      temporalRelationshipCorrectCommand.parse({ 'segment-id': 'seg_1', ifRevision: 'rev_1', validFrom: '2026-02-01T00:00:00Z', validTo: '2026-01-01T00:00:00Z' }),
      { namespace: 'work', temporalCorrections } as never,
    );
    expect(result).toMatchObject({ success: false, error: { code: 'TEMPORAL_SCOPE_INVALID' } });
  });
});
