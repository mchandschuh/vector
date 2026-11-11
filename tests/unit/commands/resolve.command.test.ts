import { describe, expect, it, vi } from 'vitest';
import { resolveCommand } from '../../../src/commands/resolve.command.js';
import { CrossNamespaceEndpointError } from '../../../src/core/relationships/crossNamespacePolicy.js';

function context(overrides: Record<string, unknown> = {}) {
  return {
    dryRun: false,
    records: {
      get: vi.fn().mockResolvedValue({ namespace: 'project-a', logicalId: 'decision-1', logicalType: 'decision', currentVersion: 2 }),
      getHistory: vi.fn().mockResolvedValue([
        { version: 1, isCurrent: false, recordId: 'rec_v1' },
        { version: 2, isCurrent: true, recordId: 'rec_v2' },
      ]),
    },
    ...overrides,
  } as never;
}

describe('resolve command', () => {
  it('parses namespace/logicalId/versionId positionals and flags', () => {
    expect(resolveCommand.parse({ namespace: 'project-a', 'logical-id': 'decision-1', 'version-id': 'rec_v2' })).toEqual({
      namespace: 'project-a',
      logicalId: 'decision-1',
      versionId: 'rec_v2',
    });
  });

  it('resolves the current qualified record identity', async () => {
    const c = context();
    const result = await resolveCommand.run({ namespace: 'project-a', logicalId: 'decision-1' }, c);
    expect(c.records.get).toHaveBeenCalledWith('decision-1', 'project-a');
    expect(result).toEqual({ namespace: 'project-a', logicalId: 'decision-1', recordId: 'rec_v2', version: 2, logicalType: 'decision' });
  });

  it('rejects a bare-shorthand malformed candidate before any record read', async () => {
    const c = context();
    await expect(resolveCommand.run({ namespace: '', logicalId: 'decision-1' }, c)).rejects.toBeInstanceOf(CrossNamespaceEndpointError);
    expect(c.records.get).not.toHaveBeenCalled();
  });

  it('returns a preview without reading any record in dry-run mode', async () => {
    const c = context({ dryRun: true });
    const result = await resolveCommand.run({ namespace: 'project-a', logicalId: 'decision-1' }, c);
    expect(c.records.get).not.toHaveBeenCalled();
    expect(result).toMatchObject({ namespace: 'project-a', logicalId: 'decision-1' });
  });
});
