/**
 * Unit tests for the update command module.
 */

import { describe, it, expect, vi } from 'vitest';
import { updateCommand } from '../../../src/commands/update.command.js';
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
    namespace: 'default',
    jsonMode: false,
    registry: { get: vi.fn(), has: vi.fn(), register: vi.fn(), getAll: vi.fn(), getNames: vi.fn() },
    cwd: '/tmp',
  } as unknown as VdbCommandContext;
}

describe('updateCommand', () => {
  it('parses the logical-id argument', () => {
    const input = updateCommand.parse({
      'logical-id': 'log_abc123',
    }, {} as VdbCommandContext);

    expect(input.logicalId).toBe('log_abc123');
    expect(input.title).toBeUndefined();
  });

  it('parses all update options', () => {
    const input = updateCommand.parse({
      'logical-id': 'log_abc123',
      title: 'New Title',
      summary: 'New Summary',
      content: 'New Content',
      payload: '{"key":"value"}',
      metadata: '{"source":"cli"}',
      tags: ['tag1', 'tag2'],
      'change-reason': 'Updated for accuracy',
    }, {} as VdbCommandContext);

    expect(input.logicalId).toBe('log_abc123');
    expect(input.title).toBe('New Title');
    expect(input.summary).toBe('New Summary');
    expect(input.content).toBe('New Content');
    expect(input.payload).toBe('{"key":"value"}');
    expect(input.metadata).toBe('{"source":"cli"}');
    expect(input.tags).toEqual(['tag1', 'tag2']);
    expect(input.changeReason).toBe('Updated for accuracy');
  });

  it('parses and forwards a closed temporal record-update transition', async () => {
    const transition = JSON.stringify({
      actor: { kind: 'service', id: 'cli' },
      validTime: { kind: 'unknown', reason: 'operator-unknown', provenance: 'unit-test' },
      projectionName: 'temporal-read-model',
      correlationId: 'corr-unit',
      decisions: [],
    });
    const input = updateCommand.parse({ 'logical-id': 'log_abc123', 'temporal-transition': transition }, {} as VdbCommandContext);
    const mockRecords = { update: vi.fn().mockResolvedValue({ version: 2 }) } as unknown as RecordService;

    await updateCommand.run(input, makeContext(mockRecords));

    expect(mockRecords.update).toHaveBeenCalledWith('log_abc123', expect.objectContaining({
      temporalTransition: expect.objectContaining({
        route: 'record-update',
        kind: 'record-update-transition',
        projectionName: 'temporal-read-model',
        correlationId: 'corr-unit',
      }),
    }), 'default');
  });

  it('rejects malformed temporal transition JSON before calling records', async () => {
    const mockRecords = { update: vi.fn() } as unknown as RecordService;
    await expect(updateCommand.run({ logicalId: 'log_abc123', temporalTransition: '{bad' }, makeContext(mockRecords)))
      .rejects.toThrow('temporal-transition must be valid JSON');
    expect(mockRecords.update).not.toHaveBeenCalled();
  });

  it('run calls records.update with correct input', async () => {
    const mockResult: CreateRecordResult = {
      logicalId: 'log_abc123',
      recordId: 'rec_new456',
      namespace: 'myns',
      logicalType: 'decision',
      version: 2,
      embeddingState: 'completed',
      createdAt: '2024-01-02T00:00:00Z',
    };

    const mockRecords = {
      update: vi.fn().mockResolvedValue(mockResult),
    } as unknown as RecordService;

    const context = makeContext(mockRecords);
    const input = { logicalId: 'log_abc123', title: 'Updated Title' };

    const result = await updateCommand.run(input, context);

    expect(mockRecords.update).toHaveBeenCalledOnce();
    const callArg = mockRecords.update.mock.calls[0][1];
    expect(callArg.title).toBe('Updated Title');
    expect(result.version).toBe(2);
  });

  it('run parses JSON payload and metadata', async () => {
    const mockRecords = {
      update: vi.fn().mockResolvedValue({ version: 2 }),
    } as unknown as RecordService;

    const context = makeContext(mockRecords);
    const input = { 
      logicalId: 'log_abc123', 
      payload: '{"key":"value"}',
      metadata: '{"source":"cli"}',
    };

    await updateCommand.run(input, context);

    const callArg = mockRecords.update.mock.calls[0][1];
    expect(callArg.payload).toEqual({ key: 'value' });
    expect(callArg.metadata).toEqual({ source: 'cli' });
  });

  it('run in dry-run mode returns preview', async () => {
    const mockRecords = {
      update: vi.fn().mockResolvedValue({}),
    } as unknown as RecordService;

    const context = makeContext(mockRecords);
    context.dryRun = true;

    const input = { logicalId: 'log_abc123', title: 'Updated Title' };

    const result = await updateCommand.run(input, context);

    expect(mockRecords.update).not.toHaveBeenCalled();
    expect(result.logicalId).toBe('log_abc123');
    expect(result.version).toBe(1);
  });
});