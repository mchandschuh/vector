import { describe, expect, it, vi } from 'vitest';
import { SchemaResolver } from '../../../src/core/schemas/SchemaResolver.js';
import type { SchemaService } from '../../../src/core/schemas/SchemaService.js';
import { SchemaModuleCompatibilityError } from '../../../src/core/schemas/SchemaService.js';

describe('SchemaResolver', () => {
  it('prefers namespace-local schema over default fallback', async () => {
    const local = {
      logicalId: 'schema_local_decision',
      recordId: 'rec1',
      namespace: 'myns',
      version: 1,
      isCurrent: true,
      status: 'active',
      payload: {
        targetLogicalType: 'decision',
        schemaFormat: 'json-schema',
        schemaDialect: 'https://json-schema.org/draft/2020-12/schema',
        jsonSchema: { type: 'object' },
      },
      metadata: {},
      createdAt: '2024-01-01T00:00:00Z',
      createdBy: 'cli',
    } as const;

    const getByTargetType = vi
      .fn()
      .mockResolvedValueOnce(local)
      .mockResolvedValueOnce(null);

    const service = { getByTargetType, assertEligibleForResolution: vi.fn() } as unknown as SchemaService;
    const resolver = new SchemaResolver(service);

    const resolved = await resolver.resolve({ targetLogicalType: 'decision', namespace: 'myns' });
    expect(resolved?.logicalId).toBe('schema_local_decision');
  });

  it('falls back to default namespace schema when local is missing', async () => {
    const fallback = {
      logicalId: 'schema_default_decision',
      recordId: 'rec2',
      namespace: 'default',
      version: 1,
      isCurrent: true,
      status: 'active',
      payload: {
        targetLogicalType: 'decision',
        schemaFormat: 'json-schema',
        schemaDialect: 'https://json-schema.org/draft/2020-12/schema',
        jsonSchema: { type: 'object' },
      },
      metadata: {},
      createdAt: '2024-01-01T00:00:00Z',
      createdBy: 'cli',
    } as const;

    const getByTargetType = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(fallback);

    const service = { getByTargetType, assertEligibleForResolution: vi.fn() } as unknown as SchemaService;
    const resolver = new SchemaResolver(service);

    const resolved = await resolver.resolve({ targetLogicalType: 'decision', namespace: 'myns' });
    expect(resolved?.logicalId).toBe('schema_default_decision');
  });

  it('validateRecord returns valid=true when no schema exists', async () => {
    const service = {
      getByTargetType: vi.fn().mockResolvedValue(null),
      assertEligibleForResolution: vi.fn(),
    } as unknown as SchemaService;
    const resolver = new SchemaResolver(service);

    const result = await resolver.validateRecord(
      { targetLogicalType: 'unknown', namespace: 'myns' },
      { hello: 'world' }
    );

    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it('invalidate clears cached entries by target type', async () => {
    const schema = {
      logicalId: 'schema_default_note',
      recordId: 'rec3',
      namespace: 'default',
      version: 1,
      isCurrent: true,
      status: 'active',
      payload: {
        targetLogicalType: 'note',
        schemaFormat: 'json-schema',
        schemaDialect: 'https://json-schema.org/draft/2020-12/schema',
        jsonSchema: { type: 'object' },
      },
      metadata: {},
      createdAt: '2024-01-01T00:00:00Z',
      createdBy: 'cli',
    } as const;

    const getByTargetType = vi.fn().mockResolvedValue(schema);
    const service = { getByTargetType, assertEligibleForResolution: vi.fn() } as unknown as SchemaService;
    const resolver = new SchemaResolver(service);

    await resolver.resolve({ targetLogicalType: 'note', namespace: 'myns' });
    resolver.invalidate('note');
    await resolver.resolve({ targetLogicalType: 'note', namespace: 'myns' });

    // Local+fallback called twice each run due to invalidation causing refetch.
    expect(getByTargetType.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('fails closed when a default-namespace module schema would leak into another namespace', async () => {
    const moduleSchema = { logicalId: 'schema_module_task', recordId: 'rec_module', namespace: 'default', version: 1, isCurrent: true, status: 'active', payload: { targetLogicalType: 'task', schemaFormat: 'json-schema', schemaDialect: 'https://json-schema.org/draft/2020-12/schema', jsonSchema: { type: 'object' } }, metadata: { moduleId: 'demo', moduleVersion: '1.0.0' }, createdAt: '2024-01-01T00:00:00Z', createdBy: 'module-install' } as const;
    const service = { getByTargetType: vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(moduleSchema), assertEligibleForResolution: vi.fn().mockRejectedValue(new SchemaModuleCompatibilityError({ schemaLogicalId: 'schema_module_task', schemaNamespace: 'default', requestedNamespace: 'work', moduleId: 'demo', schemaModuleVersion: '1.0.0', reason: 'module-schema-cannot-fallback' })) } as unknown as SchemaService;
    await expect(new SchemaResolver(service).resolve({ targetLogicalType: 'task', namespace: 'work' })).rejects.toMatchObject({ details: { reason: 'module-schema-cannot-fallback', moduleId: 'demo' } });
  });

  it('treats omitted namespace as the local default namespace for module schemas', async () => {
    const moduleSchema = { logicalId: 'schema_module_task', recordId: 'rec_module', namespace: 'default', version: 1, isCurrent: true, status: 'active', payload: { targetLogicalType: 'task', schemaFormat: 'json-schema', schemaDialect: 'https://json-schema.org/draft/2020-12/schema', jsonSchema: { type: 'object' } }, metadata: { moduleId: 'demo', moduleVersion: '1.0.0' }, createdAt: '2024-01-01T00:00:00Z', createdBy: 'module-install' } as const;
    const eligible = vi.fn(); const getByTargetType = vi.fn().mockResolvedValue(moduleSchema);
    const resolved = await new SchemaResolver({ getByTargetType, assertEligibleForResolution: eligible } as unknown as SchemaService).resolveWithPath({ targetLogicalType: 'task' });
    expect(resolved).toMatchObject({ schema: { logicalId: 'schema_module_task' }, resolution: 'local' });
    expect(eligible).toHaveBeenCalledWith(moduleSchema, 'default', 'local');
  });
});
