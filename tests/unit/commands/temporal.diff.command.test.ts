import { describe, expect, it, vi } from 'vitest';
import { temporalDiffCommand } from '../../../src/commands/temporal/diff.command.js';

describe('temporal diff command', () => {
  it('routes two closed canonical temporal scopes and returns descriptive structural output', async () => {
    const temporalDiffs = { compare: vi.fn().mockResolvedValue({
      diff: { added: ['seg_b:rev_b'], removed: [], changed: [], truncated: false },
      receipt: { namespace: 'work', before: { validAt: '2026-01-01T00:00:00Z', consistency: 'canonical' }, after: { validAt: '2026-01-02T00:00:00Z', consistency: 'canonical' }, sourceWatermark: { namespace: 'work', sourceSequence: '12' }, limit: 5, truncated: false },
    }) };
    const result = await temporalDiffCommand.run(temporalDiffCommand.parse({ from: 'before', to: 'after', validAt: '2026-01-01T00:00:00Z', toValidAt: '2026-01-02T00:00:00Z', limit: 5 }), { namespace: 'work', temporalDiffs } as never);
    expect(temporalDiffs.compare).toHaveBeenCalledWith('work', expect.objectContaining({ validAt: '2026-01-01T00:00:00Z', consistency: 'canonical' }), expect.objectContaining({ validAt: '2026-01-02T00:00:00Z', consistency: 'canonical' }), 5);
    expect(result).toMatchObject({ success: true, action: 'diff', result: { from: 'before', to: 'after', diff: { added: ['seg_b:rev_b'] } } });
    expect(JSON.stringify(result)).not.toMatch(/caus|approv|evidence/i);
  });

  it('rejects malformed temporal cuts before calling the diff façade', async () => {
    const temporalDiffs = { compare: vi.fn() };
    const result = await temporalDiffCommand.run(temporalDiffCommand.parse({ from: 'before', to: 'after', recordedAt: '2026-01-01T00:00:00Z' }), { namespace: 'work', temporalDiffs } as never);
    expect(temporalDiffs.compare).not.toHaveBeenCalled();
    expect(result).toMatchObject({ success: false, action: 'diff', error: { code: 'TEMPORAL_SCOPE_INVALID' } });
  });
});