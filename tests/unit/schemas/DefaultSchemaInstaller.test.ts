import { describe, expect, it, vi } from 'vitest';
import { DefaultSchemaInstaller } from '../../../src/core/schemas/DefaultSchemaInstaller.js';
import { DEFAULT_SCHEMA_NAMESPACE, loadCoreBootstrapContributions } from '../../../src/core/schemas/defaultSchemas.js';
import { SchemaNotFoundError, type SchemaRecord } from '../../../src/core/schemas/SchemaService.js';

async function definitions() { return (await loadCoreBootstrapContributions()).schemas; }

function currentFor(definition: Awaited<ReturnType<typeof definitions>>[number]): SchemaRecord {
  return {
    logicalId: definition.logicalId,
    recordId: `rec_${definition.logicalId}`,
    namespace: DEFAULT_SCHEMA_NAMESPACE,
    version: 1,
    isCurrent: true,
    status: 'active',
    title: definition.title,
    summary: definition.summary,
    content: definition.content,
    payload: {
      targetLogicalType: definition.targetLogicalType,
      schemaFormat: 'json-schema',
      schemaDialect: 'https://json-schema.org/draft/2020-12/schema',
      jsonSchema: definition.jsonSchema,
      embedding: definition.embedding,
    },
    metadata: { ...definition.metadata, timestamp: '2024-01-01T00:00:00Z' },
    createdAt: '2024-01-01T00:00:00Z',
    createdBy: 'system',
  };
}

describe('DefaultSchemaInstaller', () => {
  it('installs every catalog definition when no default schemas exist', async () => {
    const items = await definitions();
    const schemas = {
      get: vi.fn().mockRejectedValue(new SchemaNotFoundError('missing')),
      register: vi.fn().mockResolvedValue({}),
    };

    const result = await new DefaultSchemaInstaller(schemas as never, items).install();

    const ids = items.map((definition) => definition.logicalId);
    expect(result).toEqual({ installed: ids, upgraded: [], unchanged: [] });
    expect(schemas.register).toHaveBeenCalledTimes(ids.length);
    expect(schemas.register.mock.calls[0][0]).toMatchObject({
      namespace: DEFAULT_SCHEMA_NAMESPACE,
      logicalId: 'schema_schema',
      targetLogicalType: 'schema',
    });
  });

  it('leaves equivalent catalog definitions unchanged despite volatile timestamps', async () => {
    const items = await definitions();
    const schemas = {
      get: vi.fn().mockImplementation((logicalId: string) =>
        Promise.resolve(currentFor(items.find((definition) => definition.logicalId === logicalId)!))
      ),
      register: vi.fn(),
    };

    const result = await new DefaultSchemaInstaller(schemas as never, items).install();

    expect(result).toEqual({
      installed: [],
      upgraded: [],
      unchanged: items.map((definition) => definition.logicalId),
    });
    expect(schemas.register).not.toHaveBeenCalled();
  });

  it('upgrades only definitions whose managed contract differs', async () => {
    const items = await definitions();
    const schemas = {
      get: vi.fn().mockImplementation((logicalId: string) => {
        const schema = currentFor(items.find((definition) => definition.logicalId === logicalId)!);
        if (logicalId === 'schema_schema') schema.content = 'legacy schema body';
        return Promise.resolve(schema);
      }),
      register: vi.fn().mockResolvedValue({}),
    };

    const result = await new DefaultSchemaInstaller(schemas as never, items).install();

    expect(result.upgraded).toEqual(['schema_schema']);
    expect(result.unchanged).toEqual(items.slice(1).map((definition) => definition.logicalId));
    expect(schemas.register).toHaveBeenCalledTimes(1);
    expect(schemas.register).toHaveBeenCalledWith(expect.objectContaining({ logicalId: 'schema_schema' }));
  });

  it('propagates unexpected lookup failures', async () => {
    const items = await definitions();
    const schemas = {
      get: vi.fn().mockRejectedValue(new Error('database unavailable')),
      register: vi.fn(),
    };

    await expect(new DefaultSchemaInstaller(schemas as never, items).install()).rejects.toThrow('database unavailable');
    expect(schemas.register).not.toHaveBeenCalled();
  });

  it('selects only the four protected core schemas and category-specific default relationship policies', async () => {
    const core = await loadCoreBootstrapContributions();
    expect(core.schemas.map((definition) => definition.targetLogicalType)).toEqual(['schema', 'module-installation', 'relationship-type-definition', 'relationship-assertion']);
    expect(core.relationshipDefinitions).toEqual([
      expect.objectContaining({ logicalId: 'relationship_definition_core_default', category: 'logical', isDefault: true }),
      expect.objectContaining({ logicalId: 'relationship_definition_core_evidentiary_default', category: 'evidentiary', isDefault: true }),
    ]);
    expect(core.schemas.flatMap((definition) => [definition.logicalId, definition.targetLogicalType]).join(' ')).not.toMatch(/sdlc|decision|note|log_entry|namespace|system-config/i);
  });

  it('fails before registration when the protected self-hosting schema is malformed', async () => {
    const items = await definitions();
    const malformed = structuredClone(items);
    const meta = malformed.find((definition) => definition.logicalId === 'schema_schema')!;
    (meta.jsonSchema.required as string[]).push('notPersisted');
    const schemas = { get: vi.fn(), register: vi.fn() };

    await expect(new DefaultSchemaInstaller(schemas as never, malformed).install())
      .rejects.toThrow('does not validate itself');
    expect(schemas.get).not.toHaveBeenCalled();
    expect(schemas.register).not.toHaveBeenCalled();
  });
});