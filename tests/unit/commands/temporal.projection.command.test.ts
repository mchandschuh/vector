import { describe, expect, it, vi } from 'vitest';
import { temporalProjectionRebuildCommand } from '../../../src/commands/temporal/projection-rebuild.command.js';
import { temporalProjectionVerifyCommand } from '../../../src/commands/temporal/projection-verify.command.js';

describe('temporal projection commands', () => {
  const clock = { now: () => '2026-08-13T00:00:00.000Z' };

  it('routes rebuild through the generic projection façade and preserves a dry-run boundary', async () => {
    const temporalProjections = { rebuild: vi.fn().mockResolvedValue({ sourceWatermark: { namespace: 'work', sourceSequence: '12' }, idempotent: false }) };
    const result = await temporalProjectionRebuildCommand.run(
      temporalProjectionRebuildCommand.parse({ throughWatermark: '12', projectionName: 'temporal-read-model' }),
      { namespace: 'work', clock, dryRun: false, temporalProjections } as never,
    );
    expect(temporalProjections.rebuild).toHaveBeenCalledWith('work', 'temporal-read-model', '12', '2026-08-13T00:00:00.000Z');
    expect(result).toMatchObject({ success: true, action: 'projection rebuild', result: { sourceWatermark: { sourceSequence: '12' } } });

    const dryRun = await temporalProjectionRebuildCommand.run(
      temporalProjectionRebuildCommand.parse({ projectionName: 'temporal-read-model' }),
      { namespace: 'work', clock, dryRun: true, temporalProjections } as never,
    );
    expect(temporalProjections.rebuild).toHaveBeenCalledTimes(1);
    expect(dryRun).toMatchObject({ success: true, action: 'projection rebuild', result: { dryRun: true } });
  });

  it('routes verification and maps an invalid watermark to a stable temporal failure', async () => {
    const temporalProjections = {
      verify: vi.fn()
        .mockResolvedValueOnce({ consistent: true, canonicalWatermark: { namespace: 'work', sourceSequence: '12' } })
        .mockRejectedValueOnce(new Error('TEMPORAL_SCOPE_INVALID: bad watermark')),
    };
    const context = { namespace: 'work', temporalProjections } as never;
    await expect(temporalProjectionVerifyCommand.run(temporalProjectionVerifyCommand.parse({ expectedWatermark: '12' }), context)).resolves.toMatchObject({ success: true, action: 'projection verify', result: { consistent: true } });
    await expect(temporalProjectionVerifyCommand.run(temporalProjectionVerifyCommand.parse({ expectedWatermark: 'bad' }), context)).resolves.toMatchObject({ success: false, action: 'projection verify', error: { code: 'TEMPORAL_SCOPE_INVALID' } });
  });
});