/**
 * Unit tests for the list command module.
 */

import { describe, it, expect, vi } from 'vitest';
import { listCommand } from '../../../src/commands/list.command.js';
import type { VdbCommandContext } from '../../../src/core/contracts/VdbCommandContext.js';
import type { RecordService, ListResult, RecordOutput } from '../../../src/core/storage/RecordService.js';

function makeContext(records: RecordService): VdbCommandContext {
  return {
    config: { database: { database: 'vdb_test' } },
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

describe('listCommand', () => {
  it('parses the namespace argument', () => {
    const input = listCommand.parse({
      namespace: 'myns',
    }, {} as VdbCommandContext);

    expect(input.namespace).toBe('myns');
    expect(input.logicalType).toBeUndefined();
    expect(input.limit).toBeUndefined();
    expect(input.offset).toBeUndefined();
  });

  it('parses all options', () => {
    const input = listCommand.parse({
      namespace: 'myns',
      type: 'decision',
      limit: 50,
      offset: 10,
    }, {} as VdbCommandContext);

    expect(input.namespace).toBe('myns');
    expect(input.logicalType).toBe('decision');
    expect(input.limit).toBe(50);
    expect(input.offset).toBe(10);
  });

  it('run calls records.list with correct options', async () => {
    const mockResult: ListResult = {
      records: [
        {
          logicalId: 'log_1',
          namespace: 'myns',
          logicalType: 'decision',
          recordKind: 'user',
          currentVersion: 1,
          metadata: {},
          tags: [],
          embeddingState: 'completed',
          createdAt: '2024-01-01T00:00:00Z',
          updatedAt: '2024-01-01T00:00:00Z',
          createdBy: 'cli',
        },
      ],
      total: 1,
      limit: 20,
      offset: 0,
    };

    const mockRecords = {
      list: vi.fn().mockResolvedValue(mockResult),
    } as unknown as RecordService;

    const context = makeContext(mockRecords);
    const input = { namespace: 'myns' };

    const result = await listCommand.run(input, context);

    expect(mockRecords.list).toHaveBeenCalledOnce();
    const callArg = mockRecords.list.mock.calls[0][0];
    expect(callArg.namespace).toBe('myns');
    expect(callArg.logicalType).toBeUndefined();
    expect(result.records).toHaveLength(1);
    expect(result.total).toBe(1);
  });

  it('run passes type filter', async () => {
    const mockRecords = {
      list: vi.fn().mockResolvedValue({ records: [], total: 0, limit: 20, offset: 0 }),
    } as unknown as RecordService;

    const context = makeContext(mockRecords);
    const input = { namespace: 'myns', logicalType: 'decision' };

    await listCommand.run(input, context);

    const callArg = mockRecords.list.mock.calls[0][0];
    expect(callArg.logicalType).toBe('decision');
  });

  it('run in dry-run mode returns empty list', async () => {
    const mockRecords = {
      list: vi.fn().mockResolvedValue({}),
    } as unknown as RecordService;

    const context = makeContext(mockRecords);
    context.dryRun = true;

    const input = { namespace: 'myns', limit: 50, offset: 10 };

    const result = await listCommand.run(input, context);

    expect(mockRecords.list).not.toHaveBeenCalled();
    expect(result.records).toEqual([]);
    expect(result.total).toBe(0);
    expect(result.limit).toBe(50);
    expect(result.offset).toBe(10);
  });
});