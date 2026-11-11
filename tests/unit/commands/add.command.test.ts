/**
 * Unit tests for the add command module.
 */

import { describe, it, expect, vi } from 'vitest';
import { addCommand } from '../../../src/commands/add.command.js';
import type { VdbCommandContext } from '../../../src/core/contracts/VdbCommandContext.js';
import type { RecordService, CreateRecordResult } from '../../../src/core/storage/RecordService.js';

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

describe('addCommand', () => {
  it('parses the required arguments', () => {
    const input = addCommand.parse({
      namespace: 'myns',
      type: 'decision',
      content: 'My decision content',
    }, {} as VdbCommandContext);

    expect(input.namespace).toBe('myns');
    expect(input.logicalType).toBe('decision');
    expect(input.content).toBe('My decision content');
    expect(input.payload).toBeUndefined();
  });

  it('parses payload as alternative to content', () => {
    const input = addCommand.parse({
      namespace: 'myns',
      type: 'note',
      payload: '{"key":"value"}',
    }, {} as VdbCommandContext);

    expect(input.content).toBeUndefined();
    expect(input.payload).toBe('{"key":"value"}');
  });

  it('parses optional arguments', () => {
    const input = addCommand.parse({
      namespace: 'myns',
      type: 'decision',
      content: 'content',
      title: 'My Title',
      summary: 'Brief summary',
      metadata: '{"source":"cli"}',
      tags: ['tag1', 'tag2'],
      logicalId: 'log_custom123',
      'record-kind': 'system',
    }, {} as VdbCommandContext);

    expect(input.title).toBe('My Title');
    expect(input.summary).toBe('Brief summary');
    expect(input.metadata).toBe('{"source":"cli"}');
    expect(input.tags).toEqual(['tag1', 'tag2']);
    expect(input.logicalId).toBe('log_custom123');
    expect(input['record-kind']).toBe('system');
  });

  it('run calls records.create with correct input', async () => {
    const mockResult: CreateRecordResult = {
      logicalId: 'log_test123',
      recordId: 'rec_test456',
      namespace: 'myns',
      logicalType: 'decision',
      version: 1,
      embeddingState: 'completed',
      createdAt: '2024-01-01T00:00:00Z',
    };

    const mockRecords = {
      create: vi.fn().mockResolvedValue(mockResult),
    } as unknown as RecordService;

    const context = makeContext(mockRecords);
    const input = {
      namespace: 'myns',
      logicalType: 'decision',
      content: 'My decision',
    };

    const result = await addCommand.run(input, context);

    expect(mockRecords.create).toHaveBeenCalledOnce();
    const callArg = mockRecords.create.mock.calls[0][0];
    expect(callArg.namespace).toBe('myns');
    expect(callArg.logicalType).toBe('decision');
    expect(callArg.content).toBe('My decision');
    expect(result).toBe(mockResult);
  });

  it('run in dry-run mode returns preview without calling service', async () => {
    const mockRecords = {
      create: vi.fn().mockResolvedValue({}),
    } as unknown as RecordService;

    const context = makeContext(mockRecords);
    context.dryRun = true;

    const input = {
      namespace: 'myns',
      logicalType: 'decision',
      content: 'My decision',
    };

    const result = await addCommand.run(input, context);

    expect(mockRecords.create).not.toHaveBeenCalled();
    expect(result.logicalId).toBe('would-be-generated');
    expect(result.dryRun).toBeUndefined(); // Not in result, but dry-run was honored
    expect(result.namespace).toBe('myns');
    expect(result.logicalType).toBe('decision');
  });
});