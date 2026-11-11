import { describe, expect, it, vi } from 'vitest';
import { schemaListCommand } from '../../../src/commands/schema-list.command.js';
import { schemaShowCommand } from '../../../src/commands/schema-show.command.js';
import { schemaRegisterCommand } from '../../../src/commands/schema-register.command.js';
import { schemaValidateCommand } from '../../../src/commands/schema-validate.command.js';
import { SchemaAssertionError } from '../../../src/commands/schema-validate.command.js';
import { schemaHistoryCommand } from '../../../src/commands/schema-history.command.js';
import { schemaRestoreCommand } from '../../../src/commands/schema-restore.command.js';
import type { VdbCommandContext } from '../../../src/core/contracts/VdbCommandContext.js';

function makeContext(overrides: Partial<VdbCommandContext> = {}): VdbCommandContext {
  const schemas = {
    list: vi.fn().mockResolvedValue([]),
    get: vi.fn(),
    register: vi.fn(),
    getHistory: vi.fn().mockResolvedValue([]),
    restore: vi.fn(),
  };

  const schemaResolver = {
    validateRecord: vi.fn().mockResolvedValue({ valid: true, errors: [] }),
    invalidate: vi.fn(),
    getValidator: vi.fn().mockReturnValue({
      validate: vi.fn().mockReturnValue({ valid: true, errors: [] }),
    }),
  };

  return {
    config: { database: { database: 'vdb_test' } },
    dryRun: false,
    storage: {},
    search: {},
    embeddings: {},
    formatter: { format: vi.fn(), formatError: vi.fn() },
    errors: { map: vi.fn() },
    clock: { now: () => new Date().toISOString() },
    ids: {
      generate: () => 'id_test',
      generateRecordId: () => 'rec_test',
      generateLogicalId: () => 'log_test',
      generateRelationshipId: () => 'rel_test',
      generateNamespaceId: () => 'ns_test',
    },
    records: {},
    relationships: {},
    schemas,
    schemaResolver,
    jsonMode: false,
    registry: { get: vi.fn(), has: vi.fn(), register: vi.fn(), getAll: vi.fn(), getNames: vi.fn() },
    cwd: '/tmp',
    ...overrides,
  } as unknown as VdbCommandContext;
}

describe('schema commands', () => {
  it('schema list parses and runs', async () => {
    const context = makeContext();
    const schemas = [{ logicalId: 'schema_decision' }];
    context.schemas.list = vi.fn().mockResolvedValue(schemas);

    const input = schemaListCommand.parse({ namespace: 'default' });
    expect(input.namespace).toBe('default');

    const result = await schemaListCommand.run(input, context);
    expect(context.schemas.list).toHaveBeenCalledWith('default');
    expect(result.total).toBe(1);
  });

  it('schema show parses and runs', async () => {
    const context = makeContext();
    context.schemas.get = vi.fn().mockResolvedValue({ logicalId: 'schema_decision' });

    const input = schemaShowCommand.parse({ 'logical-id': 'schema_decision' });
    const result = await schemaShowCommand.run(input, context);

    expect(context.schemas.get).toHaveBeenCalledWith('schema_decision');
    expect(result.schema.logicalId).toBe('schema_decision');
  });

  it('schema register parses and runs', async () => {
    const context = makeContext();
    context.schemas.register = vi.fn().mockResolvedValue({
      logicalId: 'schema_note',
      recordId: 'rec_1',
      namespace: 'default',
      targetLogicalType: 'note',
      version: 1,
      createdAt: '2024-01-01T00:00:00Z',
    });

    const input = schemaRegisterCommand.parse({
      namespace: 'default',
      target: 'note',
      schema: '{"type":"object"}',
    });

    const result = await schemaRegisterCommand.run(input, context);
    expect(context.schemas.register).toHaveBeenCalled();
    expect(context.schemaResolver.invalidate).toHaveBeenCalled();
    expect(result.logicalId).toBe('schema_note');
  });

  it('schema validate with explicit schema logical id uses schema + validator', async () => {
    const context = makeContext();
    context.schemas.get = vi.fn().mockResolvedValue({
      logicalId: 'schema_decision',
      namespace: 'default',
      payload: {
        targetLogicalType: 'decision',
        jsonSchema: { type: 'object' },
      },
    });

    const validate = vi.fn().mockReturnValue({ valid: false, errors: [{ path: '/', message: 'bad', keyword: 'type' }] });
    context.schemaResolver.getValidator = vi.fn().mockReturnValue({ validate });

    const input = schemaValidateCommand.parse({
      'schema-logical-id': 'schema_decision',
      data: '{"title":123}',
    });

    const result = await schemaValidateCommand.run(input, context);
    expect(validate).toHaveBeenCalled();
    expect(result.valid).toBe(false);
    expect(result.schemaLogicalId).toBe('schema_decision');
  });

  it('schema validate assertion mode throws typed validation error for invalid data', async () => {
    const context = makeContext();
    context.schemas.get = vi.fn().mockResolvedValue({
      logicalId: 'schema_decision', namespace: 'default', payload: { targetLogicalType: 'decision', jsonSchema: {} },
    });
    context.schemaResolver.getValidator = vi.fn().mockReturnValue({
      validate: vi.fn().mockReturnValue({ valid: false, errors: [{ path: '/', message: 'bad', keyword: 'type' }] }),
    });

    const input = schemaValidateCommand.parse({
      'schema-logical-id': 'schema_decision', data: '{}', 'assert-valid': true,
    });

    const failure = schemaValidateCommand.run(input, context);
    await expect(failure).rejects.toThrow(SchemaAssertionError);
    await expect(failure).rejects.toMatchObject({
      code: 'SCHEMA_VALIDATION_FAILED',
      details: {
        targetLogicalType: 'decision', namespace: 'default', schemaLogicalId: 'schema_decision',
        errors: [{ path: '/', message: 'bad', keyword: 'type' }],
      },
    });
  });

  it('schema history and schema restore run', async () => {
    const context = makeContext();
    context.schemas.getHistory = vi.fn().mockResolvedValue([{ version: 2 }]);
    context.schemas.restore = vi.fn().mockResolvedValue({
      logicalId: 'schema_decision',
      recordId: 'rec_3',
      namespace: 'default',
      targetLogicalType: 'decision',
      version: 3,
      createdAt: '2024-01-01T00:00:00Z',
    });

    const historyInput = schemaHistoryCommand.parse({ 'logical-id': 'schema_decision' });
    const historyResult = await schemaHistoryCommand.run(historyInput, context);
    expect(historyResult.versions).toHaveLength(1);

    const restoreInput = schemaRestoreCommand.parse({ 'logical-id': 'schema_decision', 'schema-version': 1 });
    const restoreResult = await schemaRestoreCommand.run(restoreInput, context);
    expect(context.schemas.restore).toHaveBeenCalledWith('schema_decision', 1);
    expect(restoreResult.version).toBe(3);
  });

  it('schema restore uses --schema-version rather than the CLI-wide --version flag', () => {
    const input = schemaRestoreCommand.parse({
      'logical-id': 'schema_decision',
      'schema-version': 2,
      version: true,
    });

    expect(input).toEqual({ logicalId: 'schema_decision', version: 2 });
  });
});
