/**
 * Unit tests for the delete command module.
 */

import { describe, it, expect, vi } from 'vitest';
import { deleteCommand } from '../../../src/commands/delete.command.js';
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

describe('deleteCommand', () => {
  it('parses the logical-id argument', () => {
    const input = deleteCommand.parse({
      'logical-id': 'log_abc123',
    });

    expect(input.logicalId).toBe('log_abc123');
    expect(input.hard).toBe(false);
    expect(input.force).toBe(false);
  });

  it('parses the hard option', () => {
    const input = deleteCommand.parse({
      'logical-id': 'log_abc123',
      hard: true,
    });

    expect(input.logicalId).toBe('log_abc123');
    expect(input.hard).toBe(true);
  });

  it('parses the force option', () => {
    const input = deleteCommand.parse({
      'logical-id': 'log_abc123',
      force: true,
    });

    expect(input.logicalId).toBe('log_abc123');
    expect(input.force).toBe(true);
  });

  it('soft deletes a record successfully', async () => {
    const mockDelete = vi.fn().mockResolvedValue(undefined);
    const mockRecordService = {
      delete: mockDelete,
    } as unknown as RecordService;

    const context = makeContext(mockRecordService);
    const input = deleteCommand.parse({
      'logical-id': 'log_abc123',
    });

    const result = await deleteCommand.run(input, context);

    expect(mockDelete).toHaveBeenCalledWith('log_abc123', 'default');
    expect(result.logicalId).toBe('log_abc123');
    expect(result.deleted).toBe(true);
    expect(result.hardDeleted).toBe(false);
    expect(result.message).toContain('soft-deleted');
  });

  it('handles delete with hard flag', async () => {
    const mockDelete = vi.fn().mockResolvedValue(undefined);
    const mockRecordService = {
      delete: mockDelete,
    } as unknown as RecordService;

    const context = makeContext(mockRecordService);
    const input = deleteCommand.parse({
      'logical-id': 'log_abc123',
      hard: true,
    });

    const result = await deleteCommand.run(input, context);

    expect(mockDelete).toHaveBeenCalledWith('log_abc123', 'default');
    expect(result.logicalId).toBe('log_abc123');
    expect(result.deleted).toBe(true);
  });

  it('handles dry-run mode', async () => {
    const mockDelete = vi.fn().mockResolvedValue(undefined);
    const mockRecordService = {
      delete: mockDelete,
    } as unknown as RecordService;

    const context = makeContext(mockRecordService);
    context.dryRun = true;

    const input = deleteCommand.parse({
      'logical-id': 'log_abc123',
    });

    const result = await deleteCommand.run(input, context);

    expect(mockDelete).not.toHaveBeenCalled();
    expect(result.deleted).toBe(false);
    expect(result.message).toContain('dry-run');
  });

  it('throws error when record service delete fails', async () => {
    const mockDelete = vi.fn().mockRejectedValue(new Error('Record not found'));
    const mockRecordService = {
      delete: mockDelete,
    } as unknown as RecordService;

    const context = makeContext(mockRecordService);
    const input = deleteCommand.parse({
      'logical-id': 'log_notfound',
    });

    await expect(deleteCommand.run(input, context)).rejects.toThrow('Record not found');
  });
});