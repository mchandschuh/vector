/**
 * Unit tests for the restore command module.
 */

import { describe, it, expect, vi } from 'vitest';
import { restoreCommand } from '../../../src/commands/restore.command.js';
import type { VdbCommandContext } from '../../../src/core/contracts/VdbCommandContext.js';
import type { RecordService } from '../../../src/core/storage/RecordService.js';

function makeContext(records: RecordService): VdbCommandContext {
  return {
    config: { database: { database: 'vdb_test' } },
    namespace: 'default',
    dryRun: false,
    storage: {},
    search: {},
    embeddings: {},
    formatter: { format: vi.fn(), formatError: vi.fn() },
    errors: { map: vi.fn() },
    clock: { now: () => new Date().toISOString() },
    ids: { generate: () => 'rec_test', generateRecordId: () => 'rec_test', generateLogicalId: () => 'log_test', generateRelationshipId: () => 'rel_test', generateNamespaceId: () => 'ns_test' },
    records,
    jsonMode: false,
    registry: { get: vi.fn(), has: vi.fn(), register: vi.fn(), getAll: vi.fn(), getNames: vi.fn() },
    cwd: '/tmp',
  } as unknown as VdbCommandContext;
}

describe('restoreCommand', () => {
  it('parses the logical-id argument', () => {
    const input = restoreCommand.parse({
      'logical-id': 'log_abc123',
    });

    expect(input.logicalId).toBe('log_abc123');
  });

  it('restores a record successfully', async () => {
    const mockRestore = vi.fn().mockResolvedValue(undefined);
    const mockRecordService = {
      restore: mockRestore,
    } as unknown as RecordService;

    const context = makeContext(mockRecordService);
    const input = restoreCommand.parse({
      'logical-id': 'log_abc123',
    });

    const result = await restoreCommand.run(input, context);

    expect(mockRestore).toHaveBeenCalledWith('log_abc123', 'default');
    expect(result.logicalId).toBe('log_abc123');
    expect(result.restored).toBe(true);
    expect(result.message).toContain('restored');
  });

  it('handles dry-run mode', async () => {
    const mockRestore = vi.fn().mockResolvedValue(undefined);
    const mockRecordService = {
      restore: mockRestore,
    } as unknown as RecordService;

    const context = makeContext(mockRecordService);
    context.dryRun = true;

    const input = restoreCommand.parse({
      'logical-id': 'log_abc123',
    });

    const result = await restoreCommand.run(input, context);

    expect(mockRestore).not.toHaveBeenCalled();
    expect(result.restored).toBe(false);
    expect(result.message).toContain('dry-run');
  });

  it('returns empty string when logical-id is not provided in parse', () => {
    const input = restoreCommand.parse({});
    expect(input.logicalId).toBe('');
  });

  it('throws error when record service restore fails', async () => {
    const mockRestore = vi.fn().mockRejectedValue(new Error('No active version to restore'));
    const mockRecordService = {
      restore: mockRestore,
    } as unknown as RecordService;

    const context = makeContext(mockRecordService);
    const input = restoreCommand.parse({
      'logical-id': 'log_notfound',
    });

    await expect(restoreCommand.run(input, context)).rejects.toThrow('No active version to restore');
  });
});