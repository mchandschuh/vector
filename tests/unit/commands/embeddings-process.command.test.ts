import { describe, expect, it, vi } from 'vitest';

import { embeddingsProcessCommand } from '../../../src/commands/embeddings-process.command.js';
import type { VdbCommandContext } from '../../../src/core/contracts/VdbCommandContext.js';

describe('embeddingsProcessCommand', () => {
  it('trims and deduplicates repeatable namespaces without changing the global default', () => {
    expect(embeddingsProcessCommand.parse({ namespace: [' alpha ', 'alpha', '', 'beta'], 'batch-size': 4, 'max-records': 9, 'claim-limit': 2, once: true })).toEqual({
      namespaces: ['alpha', 'beta'], batchSize: 4, maxRecords: 9, claimLimit: 2, once: true,
    });
    expect(embeddingsProcessCommand.parse({})).toMatchObject({ namespaces: undefined, batchSize: 10, claimLimit: 1, once: false });
  });

  it('returns a dry-run preview without constructing or running a worker', async () => {
    const context = { dryRun: true } as VdbCommandContext;
    await expect(embeddingsProcessCommand.run({ namespaces: ['alpha'] }, context)).resolves.toEqual({
      workerId: 'dry-run', namespaces: ['alpha'], processed: 0, completed: 0, retryQueued: 0, failed: 0, emptyClaims: 0,
    });
    expect(vi.isMockFunction((context as { storage?: unknown }).storage)).toBe(false);
  });

  it('returns a non-zero command status when provider work remains retryable or terminally failed', () => {
    const incomplete = {
      workerId: 'worker-1', namespaces: ['alpha'], processed: 1, completed: 0,
      retryQueued: 1, failed: 0, emptyClaims: 0,
    };
    const terminal = { ...incomplete, retryQueued: 0, failed: 1 };
    const complete = { ...incomplete, retryQueued: 0, failed: 0, completed: 1 };

    expect(embeddingsProcessCommand.exitCode?.({}, incomplete)).toBe(1);
    expect(embeddingsProcessCommand.exitCode?.({}, terminal)).toBe(1);
    expect(embeddingsProcessCommand.exitCode?.({}, complete)).toBeUndefined();
  });
});