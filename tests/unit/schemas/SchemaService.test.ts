import { describe, expect, it, vi, beforeEach } from 'vitest';
import {
  SchemaNotFoundError,
  SchemaModuleCompatibilityError,
  SchemaService,
  SchemaServiceValidationError,
  SchemaTargetBindingExistsError,
} from '../../../src/core/schemas/SchemaService.js';
import { SchemaCompatibilityError } from '../../../src/core/schemas/SchemaRevalidationService.js';

const schemaMetaPayload = {
  targetLogicalType: 'schema', schemaFormat: 'json-schema', schemaDialect: 'https://json-schema.org/draft/2020-12/schema',
  jsonSchema: {
    type: 'object', required: ['title', 'content', 'payload', 'metadata'], properties: {
      title: { type: 'string' }, content: { type: 'string' }, metadata: { type: 'object', required: ['timestamp'] },
      payload: { type: 'object', required: ['targetLogicalType', 'schemaFormat', 'schemaDialect', 'jsonSchema'], additionalProperties: false, properties: {
        targetLogicalType: { type: 'string' }, schemaFormat: { const: 'json-schema' }, schemaDialect: { const: 'https://json-schema.org/draft/2020-12/schema' }, jsonSchema: { type: 'object' }, embedding: { type: 'object' },
      } },
    },
  },
};

describe('SchemaService', () => {
  let mockStorage: {
    query: ReturnType<typeof vi.fn>;
    execute: ReturnType<typeof vi.fn>;
    withTransaction: ReturnType<typeof vi.fn>;
    close: ReturnType<typeof vi.fn>;
  };
  let mockIds: { generate: ReturnType<typeof vi.fn>; generateRecordId: ReturnType<typeof vi.fn> };
  let mockClock: { now: ReturnType<typeof vi.fn> };
  let revalidation: { assertCompatible: ReturnType<typeof vi.fn> };
  let service: SchemaService;

  beforeEach(() => {
    mockStorage = {
      query: vi.fn().mockImplementation((sql: string, params?: unknown[]) => {
        if (sql.includes('FROM namespaces')) return [{ name: 'default' }];
        if (sql.includes('WHERE lr.logical_id = $1') && params?.[0] === 'schema_schema') return [{
          logical_id: 'schema_schema', current_record_id: 'rec_schema_schema', namespace: 'default', latest_version: 1,
          updated_at: '2024-01-01T00:00:00Z', created_at: '2024-01-01T00:00:00Z', created_by: 'bootstrap', is_current: true, status: 'active',
          title: 'Schema meta-schema', summary: null, content: 'Schema for schema records', payload: schemaMetaPayload, metadata: { timestamp: '2024-01-01T00:00:00Z' },
        }];
        return [];
      }),
      execute: vi.fn().mockResolvedValue(1),
      withTransaction: vi.fn().mockImplementation(async (fn) => {
        const tx = { query: mockStorage.query, execute: mockStorage.execute };
        return fn(tx as never);
      }),
      close: vi.fn(),
    };

    mockIds = {
      generate: vi.fn().mockReturnValue('slug_123'),
      generateRecordId: vi.fn().mockReturnValue('rec_schema_1'),
    };

    mockClock = {
      now: vi.fn().mockReturnValue('2024-01-01T00:00:00Z'),
    };
    revalidation = { assertCompatible: vi.fn().mockResolvedValue({ outcome: 'compatible' }) };

    service = new SchemaService(mockStorage as never, mockIds as never, mockClock as never, revalidation as never);
  });

  it('rejects unsupported or uncompilable JSON Schemas before any persistence', async () => {
    await expect(service.register({ namespace: 'default', targetLogicalType: 'note', schemaDialect: 'http://example.com/draft', jsonSchema: {} }))
      .rejects.toThrow('Unsupported schema dialect');
    await expect(service.register({ namespace: 'default', targetLogicalType: 'note', jsonSchema: { type: 42 } }))
      .rejects.toThrow('Invalid JSON Schema');
    expect(mockStorage.execute).not.toHaveBeenCalled();
  });

  it('register creates a schema when none exists', async () => {
    const result = await service.register({
      namespace: 'default',
      targetLogicalType: 'decision',
      jsonSchema: { type: 'object' },
    });

    expect(result.namespace).toBe('default');
    expect(result.targetLogicalType).toBe('decision');
    expect(result.version).toBe(1);
    expect(result.recordId).toBe('rec_schema_1');
    expect(mockStorage.withTransaction).toHaveBeenCalledOnce();
    const versionInsert = mockStorage.execute.mock.calls.find((call) => String(call[0]).includes('INSERT INTO record_versions'));
    expect(JSON.parse(versionInsert![1][8])).toEqual({ timestamp: '2024-01-01T00:00:00Z' });
  });

  it('validates user schema envelopes against the current schema meta-schema before persistence', async () => {
    const invalidMeta = structuredClone(schemaMetaPayload);
    (invalidMeta.jsonSchema.properties as Record<string, unknown>).payload = {
      type: 'object', required: ['targetLogicalType'], additionalProperties: false,
      properties: { targetLogicalType: { type: 'string' } },
    };
    mockStorage.query.mockImplementation((sql: string, params?: unknown[]) => {
      if (sql.includes('FROM namespaces')) return [{ name: 'default' }];
      if (sql.includes('WHERE lr.logical_id = $1') && params?.[0] === 'schema_schema') return [{
        logical_id: 'schema_schema', current_record_id: 'rec_schema_schema', namespace: 'default', latest_version: 1,
        updated_at: '2024-01-01T00:00:00Z', created_at: '2024-01-01T00:00:00Z', created_by: 'bootstrap', is_current: true, status: 'active',
        title: 'Schema meta-schema', summary: null, content: 'Schema for schema records', payload: invalidMeta, metadata: { timestamp: '2024-01-01T00:00:00Z' },
      }];
      return [];
    });

    await expect(service.register({ namespace: 'default', targetLogicalType: 'decision', jsonSchema: { type: 'object' } }))
      .rejects.toThrow('Schema record does not satisfy schema meta-schema');
    expect(mockStorage.withTransaction).not.toHaveBeenCalled();
    expect(mockStorage.execute).not.toHaveBeenCalled();
  });

  it('allows the protected installer to replace only a non-self-hosting legacy schema_schema with a self-hosting candidate', async () => {
    const legacyMeta = structuredClone(schemaMetaPayload);
    (legacyMeta.jsonSchema.properties as Record<string, unknown>).payload = {
      type: 'object', required: ['targetLogicalType', 'jsonSchema'], additionalProperties: false,
      properties: { targetLogicalType: { type: 'string' }, jsonSchema: { type: 'object' } },
    };
    mockStorage.query.mockImplementation((sql: string, params?: unknown[]) => {
      if (sql.includes('FROM namespaces')) return [{ name: 'default' }];
      if (sql.includes('WHERE lr.logical_id = $1') && params?.[0] === 'schema_schema') return [{
        logical_id: 'schema_schema', current_record_id: 'rec_schema_schema', namespace: 'default', latest_version: 1,
        updated_at: '2024-01-01T00:00:00Z', created_at: '2024-01-01T00:00:00Z', created_by: 'bootstrap', is_current: true, status: 'active',
        title: 'Schema meta-schema', summary: null, content: 'Schema for schema records', payload: legacyMeta, metadata: { timestamp: '2024-01-01T00:00:00Z' },
      }];
      if (sql.includes('FROM logical_records')) return [{ logical_id: 'schema_schema', current_record_id: 'rec_schema_schema', latest_version: 1 }];
      return [];
    });

    await expect(service.register({ namespace: 'default', targetLogicalType: 'schema', logicalId: 'schema_schema', jsonSchema: schemaMetaPayload.jsonSchema, bootstrapMetaSchema: true })).resolves.toMatchObject({ version: 2 });
    expect(mockStorage.withTransaction).toHaveBeenCalledOnce();
  });

  it('overwrites a caller-provided timestamp while preserving other schema metadata', async () => {
    await service.register({
      namespace: 'default', targetLogicalType: 'decision', jsonSchema: { type: 'object' },
      metadata: { owner: 'platform', timestamp: 'caller-controlled' },
    });

    const versionInsert = mockStorage.execute.mock.calls.find((call) => String(call[0]).includes('INSERT INTO record_versions'));
    expect(JSON.parse(versionInsert![1][8])).toEqual({ owner: 'platform', timestamp: '2024-01-01T00:00:00Z' });
  });

  it('register creates a new version when schema already exists', async () => {
    mockStorage.query.mockImplementation((sql: string, params?: unknown[]) => {
      if (sql.includes('FROM namespaces')) return [{ name: 'default' }];
      if (sql.includes('WHERE lr.logical_id = $1') && params?.[0] === 'schema_schema') return [{
        logical_id: 'schema_schema', current_record_id: 'rec_schema_schema', namespace: 'default', latest_version: 1,
        updated_at: '2024-01-01T00:00:00Z', created_at: '2024-01-01T00:00:00Z', created_by: 'bootstrap', is_current: true, status: 'active',
        title: 'Schema meta-schema', summary: null, content: 'Schema for schema records', payload: schemaMetaPayload, metadata: { timestamp: '2024-01-01T00:00:00Z' },
      }];
      if (sql.includes('FROM logical_records')) return [{ logical_id: 'schema_decision', current_record_id: 'rec_schema_old', latest_version: 2 }];
      return [];
    });

    const result = await service.register({
      namespace: 'default',
      targetLogicalType: 'decision',
      jsonSchema: { type: 'object', required: ['title'] },
    });

    expect(result.logicalId).toBe('schema_decision');
    expect(result.version).toBe(3);
    expect(mockStorage.withTransaction).toHaveBeenCalledOnce();
    expect(revalidation.assertCompatible).toHaveBeenCalledWith(expect.objectContaining({ schemaLogicalId: 'schema_decision', schemaRecordId: 'rec_schema_1', namespace: 'default' }));
  });

  it('locks the schema target before choosing the durable binding', async () => {
    mockStorage.query.mockImplementation((sql: string) => {
      if (sql.includes('FROM namespaces')) return [{ name: 'default' }];
      if (sql.includes('WHERE lr.logical_id = $1')) return [{
        logical_id: 'schema_schema', current_record_id: 'rec_schema_schema', namespace: 'default', latest_version: 1,
        updated_at: '2024-01-01T00:00:00Z', created_at: '2024-01-01T00:00:00Z', created_by: 'bootstrap', is_current: true, status: 'active',
        title: 'Schema meta-schema', summary: null, content: 'Schema for schema records', payload: schemaMetaPayload, metadata: { timestamp: '2024-01-01T00:00:00Z' },
      }];
      if (sql.includes('pg_advisory_xact_lock')) return [];
      if (sql.includes('FOR UPDATE OF lr')) return [];
      return [];
    });

    await service.register({ namespace: 'default', targetLogicalType: 'decision', jsonSchema: { type: 'object' } });

    const queries = mockStorage.query.mock.calls.map(([sql]) => String(sql));
    expect(queries.findIndex((sql) => sql.includes('pg_advisory_xact_lock')))
      .toBeLessThan(queries.findIndex((sql) => sql.includes('FOR UPDATE OF lr')));
    expect(mockStorage.query).toHaveBeenCalledWith(
      'SELECT pg_advisory_xact_lock(hashtext($1))',
      ['schema-target:default:decision'],
    );
  });

  it('rejects a distinct logical ID claiming an already bound target with stable details', async () => {
    mockStorage.query.mockImplementation((sql: string) => {
      if (sql.includes('FROM namespaces')) return [{ name: 'default' }];
      if (sql.includes('FROM logical_records') || sql.includes('FOR UPDATE OF lr')) return [{
        logical_id: 'schema_incumbent', current_record_id: 'rec_incumbent', latest_version: 1,
      }];
      return [];
    });

    await expect(service.register({
      namespace: 'default', targetLogicalType: 'decision', logicalId: 'schema_challenger', jsonSchema: { type: 'object' },
    })).rejects.toMatchObject({
      code: 'ALREADY_EXISTS',
      details: { namespace: 'default', targetLogicalType: 'decision', conflict: 'CURRENT_SCHEMA_TARGET_BINDING' },
    } satisfies Partial<SchemaTargetBindingExistsError>);
    expect(mockStorage.execute).not.toHaveBeenCalled();
  });

  it('maps the schema-target unique index violation to the stable duplicate error', async () => {
    const unique = Object.assign(new Error('duplicate key value violates unique constraint'), {
      code: '23505', constraint: 'uq_current_managed_schema_target_per_namespace',
    });
    mockStorage.withTransaction.mockRejectedValueOnce(unique);

    await expect(service.register({ namespace: 'default', targetLogicalType: 'decision', jsonSchema: { type: 'object' } }))
      .rejects.toMatchObject({
        code: 'ALREADY_EXISTS',
        details: { conflict: 'CURRENT_SCHEMA_TARGET_BINDING' },
      });
  });

  it('does not mistake an unrelated unique violation for a schema-target binding conflict', async () => {
    const unique = Object.assign(new Error('duplicate key value violates unique constraint'), { code: '23505', constraint: 'unrelated_constraint' });
    mockStorage.withTransaction.mockRejectedValueOnce(unique);
    await expect(service.register({ namespace: 'default', targetLogicalType: 'decision', jsonSchema: { type: 'object' } })).rejects.toBe(unique);
  });

  it('does not activate an incompatible candidate schema and retains the prior current pointer', async () => {
    mockStorage.query.mockImplementation((sql: string, params?: unknown[]) => {
      if (sql.includes('FROM namespaces')) return [{ name: 'default' }];
      if (sql.includes('WHERE lr.logical_id = $1') && params?.[0] === 'schema_schema') return [{
        logical_id: 'schema_schema', current_record_id: 'rec_schema_schema', namespace: 'default', latest_version: 1,
        updated_at: '2024-01-01T00:00:00Z', created_at: '2024-01-01T00:00:00Z', created_by: 'bootstrap', is_current: true, status: 'active',
        title: 'Schema meta-schema', summary: null, content: 'Schema for schema records', payload: schemaMetaPayload, metadata: { timestamp: '2024-01-01T00:00:00Z' },
      }];
      if (sql.includes('FROM logical_records')) return [{ logical_id: 'schema_decision', current_record_id: 'rec_schema_old', latest_version: 2 }];
      return [];
    });
    revalidation.assertCompatible.mockRejectedValue(new SchemaCompatibilityError({ reportId: 'schema_revalidation_schema_decision_1', schemaLogicalId: 'schema_decision', schemaRecordId: 'rec_schema_candidate', namespace: 'default', targetLogicalType: 'decision', scanned: 1, valid: 0, invalid: 1, outcome: 'incompatible', findings: [{ recordId: 'rec_decision_1', logicalId: 'decision-1', recordVersion: 1, errors: [{ path: '/payload/status', keyword: 'required', message: 'must have required property' }] }] }));

    await expect(service.register({ namespace: 'default', targetLogicalType: 'decision', jsonSchema: { type: 'object', required: ['payload'] } })).rejects.toBeInstanceOf(SchemaCompatibilityError);
    expect(mockStorage.withTransaction).not.toHaveBeenCalled();
    expect(mockStorage.execute).not.toHaveBeenCalled();
  });

  it('getByTargetType returns null when missing', async () => {
    const result = await service.getByTargetType('missing', 'default');
    expect(result).toBeNull();
  });

  it('requires an active same-version local installation before resolving a module-owned schema', async () => {
    const schema = { logicalId: 'schema_demo_task', namespace: 'work', metadata: { moduleId: 'demo', moduleVersion: '1.0.0' } } as never;
    mockStorage.query.mockResolvedValueOnce([{ module_version: '1.0.0' }]);
    await expect(service.assertEligibleForResolution(schema, 'work', 'local')).resolves.toBeUndefined();
    expect(mockStorage.query).toHaveBeenCalledWith(expect.stringContaining('FROM installed_modules'), ['work', 'demo', 'active']);

    mockStorage.query.mockResolvedValueOnce([{ module_version: '2.0.0' }]);
    await expect(service.assertEligibleForResolution(schema, 'work', 'local')).rejects.toMatchObject({ details: { reason: 'module-version-mismatch', installationModuleVersion: '2.0.0' } } satisfies Partial<SchemaModuleCompatibilityError>);
  });

  it('throws validation error for invalid register input', async () => {
    await expect(
      service.register({
        namespace: '',
        targetLogicalType: 'decision',
        jsonSchema: { type: 'object' },
      })
    ).rejects.toThrow(SchemaServiceValidationError);
  });

  it('throws not found for unknown schema get()', async () => {
    mockStorage.query.mockImplementationOnce(() => [{ name: 'default' }]);
    mockStorage.query.mockImplementationOnce(() => []);
    await expect(service.get('schema_missing')).rejects.toThrow(SchemaNotFoundError);
  });
});
