/**
 * Unit tests for the get command module.
 */

import { describe, it, expect, vi } from 'vitest';
import { getCommand } from '../../../src/commands/get.command.js';
import type { VdbCommandContext } from '../../../src/core/contracts/VdbCommandContext.js';
import type { RecordService, RecordOutput } from '../../../src/core/storage/RecordService.js';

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

describe('getCommand', () => {
  it('parses the logical-id argument', () => {
    const input = getCommand.parse({
      'logical-id': 'log_abc123',
    }, {} as VdbCommandContext);

    expect(input.logicalId).toBe('log_abc123');
    expect(input.version).toBeUndefined();
  });

  it('parses the revision option', () => {
    const input = getCommand.parse({
      'logical-id': 'log_abc123',
      revision: 2,
    }, {} as VdbCommandContext);

    expect(input.logicalId).toBe('log_abc123');
    expect(input.version).toBe(2);
  });

  it('selects an exact immutable record ID without changing existing revision behavior', async () => {
    const history = [{ recordId: 'rec_captured', logicalId: 'log_abc123', namespace: 'myns', logicalType: 'decision', recordKind: 'user' as const, version: 2, isCurrent: false, status: 'superseded' as const, metadata: {}, tags: [], embeddingState: 'completed' as const, schemaResolution: 'none' as const, createdAt: 'now', createdBy: 'cli' }];
    const records = { getHistory: vi.fn().mockResolvedValue(history) } as unknown as RecordService;

    const result = await getCommand.run({ logicalId: 'log_abc123', recordId: 'rec_captured' }, makeContext(records));

    expect(result).toMatchObject({ requestedRecordId: 'rec_captured', recordId: 'rec_captured', currentVersion: 2 });
  });

  it('run calls records.get with correct logicalId', async () => {
    const mockRecord: RecordOutput = {
      logicalId: 'log_abc123',
      namespace: 'myns',
      logicalType: 'decision',
      recordKind: 'user',
      currentVersion: 1,
      metadata: { source: 'cli' },
      tags: ['tag1'],
      embeddingState: 'completed',
      schemaProvenance: { logicalId: 'schema_decision', recordId: 'rec_schema', version: 3, namespace: 'myns', moduleId: 'planning', moduleVersion: '1.2.0' },
      embeddedAt: '2024-01-01T00:00:00Z',
      createdAt: '2024-01-01T00:00:00Z',
      updatedAt: '2024-01-01T00:00:00Z',
      createdBy: 'cli',
    };

    const mockRecords = {
      get: vi.fn().mockResolvedValue(mockRecord),
    } as unknown as RecordService;

    const context = makeContext(mockRecords);
    const input = { logicalId: 'log_abc123' };

    const result = await getCommand.run(input, context);

    expect(mockRecords.get).toHaveBeenCalledOnce();
    expect(mockRecords.get).toHaveBeenCalledWith('log_abc123', 'default');
    expect(result.logicalId).toBe('log_abc123');
    expect(result.namespace).toBe('myns');
    expect(result.schemaProvenance).toMatchObject({ moduleId: 'planning', logicalId: 'schema_decision' });
  });

  it('run with version calls records.getHistory', async () => {
    const mockHistory = [
      {
        recordId: 'rec_1',
        logicalId: 'log_abc123',
        namespace: 'myns',
        logicalType: 'decision',
        recordKind: 'user' as const,
        version: 1,
        isCurrent: false,
        status: 'superseded' as const,
        title: 'Version 1',
        metadata: {},
        tags: [],
        embeddingState: 'completed' as const,
        schemaResolution: 'local' as const,
        schemaProvenance: { logicalId: 'schema_decision', recordId: 'rec_schema', version: 2, namespace: 'myns', moduleId: 'planning' },
        createdAt: '2024-01-01T00:00:00Z',
        createdBy: 'cli',
      },
      {
        recordId: 'rec_2',
        logicalId: 'log_abc123',
        namespace: 'myns',
        logicalType: 'decision',
        recordKind: 'user' as const,
        version: 2,
        isCurrent: true,
        status: 'active' as const,
        title: 'Version 2',
        metadata: {},
        tags: [],
        embeddingState: 'completed' as const,
        schemaResolution: 'local' as const,
        schemaProvenance: { logicalId: 'schema_decision', recordId: 'rec_schema', version: 2, namespace: 'myns', moduleId: 'planning' },
        createdAt: '2024-01-02T00:00:00Z',
        createdBy: 'cli',
      },
    ];

    const mockRecords = {
      getHistory: vi.fn().mockResolvedValue(mockHistory),
    } as unknown as RecordService;

    const context = makeContext(mockRecords);
    const input = { logicalId: 'log_abc123', version: 2 };

    const result = await getCommand.run(input, context);

    expect(mockRecords.getHistory).toHaveBeenCalledOnce();
    expect(mockRecords.getHistory).toHaveBeenCalledWith('log_abc123', 'default');
    expect(result.currentVersion).toBe(2);
    expect(result.title).toBe('Version 2');
    expect(result.schemaProvenance).toMatchObject({ logicalId: 'schema_decision', moduleId: 'planning' });
  });

  it('run throws when revision not found', async () => {
    const mockRecords = {
      getHistory: vi.fn().mockResolvedValue([]),
    } as unknown as RecordService;

    const context = makeContext(mockRecords);
    const input = { logicalId: 'log_abc123', version: 99 };

    await expect(getCommand.run(input, context)).rejects.toThrow('Revision 99 not found for record log_abc123');
  });

  it('run in dry-run mode returns preview', async () => {
    const mockRecords = {
      get: vi.fn().mockResolvedValue({}),
    } as unknown as RecordService;

    const context = makeContext(mockRecords);
    context.dryRun = true;

    const input = { logicalId: 'log_abc123' };

    const result = await getCommand.run(input, context);

    expect(mockRecords.get).not.toHaveBeenCalled();
    expect(result.logicalId).toBe('log_abc123');
    expect(result.namespace).toBe('would-be-queried');
  });
});