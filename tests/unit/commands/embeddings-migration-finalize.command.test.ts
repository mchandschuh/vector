import { describe, expect, it, vi } from 'vitest';
import { embeddingsMigrationFinalizeCommand } from '../../../src/commands/embeddings-migration-finalize.command.js';
import type { VdbCommandContext } from '../../../src/core/contracts/VdbCommandContext.js';

describe('embeddings migration finalize command', () => {
  it('deduplicates namespaces and previews without a write', async () => {
    const storage = { query: vi.fn().mockResolvedValue([{ n: 2 }]), execute: vi.fn() };
    const input = embeddingsMigrationFinalizeCommand.parse({ namespace: [' a ', 'a', 'b', ''] });
    await expect(embeddingsMigrationFinalizeCommand.run(input, { dryRun: true, storage } as unknown as VdbCommandContext)).resolves.toEqual({ namespaces: ['a', 'b'], discarded: 2, dryRun: true });
    expect(storage.execute).not.toHaveBeenCalled();
  });

  it('clears retained vectors only on explicit non-dry-run finalization', async () => {
    const storage = { query: vi.fn(), execute: vi.fn().mockResolvedValue(1) };
    await expect(embeddingsMigrationFinalizeCommand.run({ namespaces: ['a'] }, { dryRun: false, storage } as unknown as VdbCommandContext)).resolves.toEqual({ namespaces: ['a'], discarded: 1, dryRun: false });
    expect(storage.execute).toHaveBeenCalledWith(expect.stringContaining('prior_embedding = NULL'), [['a']]);
  });
});