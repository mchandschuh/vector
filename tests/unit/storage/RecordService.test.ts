/**
 * Unit tests for the RecordService.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ContentTooLargeError,
  MAX_EMBEDDING_TEXT_LENGTH,
  RecordService,
  SchemaValidationError,
  ValidationError,
} from '../../../src/core/storage/RecordService.js';
import { DomainValidationError } from '../../../src/core/relationships/index.js';
import { TemporalLifecycleUnavailableError } from '../../../src/core/temporal/TemporalLifecycleService.js';

describe('RecordService', () => {
  let mockStorage: {
    query: ReturnType<typeof vi.fn>;
    execute: ReturnType<typeof vi.fn>;
    withTransaction: ReturnType<typeof vi.fn>;
    close: ReturnType<typeof vi.fn>;
  };
  let mockIds: { generateLogicalId: ReturnType<typeof vi.fn>; generateRecordId: ReturnType<typeof vi.fn> };
  let mockClock: { now: ReturnType<typeof vi.fn> };
  let service: RecordService;

  beforeEach(() => {
    mockStorage = {
      query: vi.fn().mockImplementation((sql: string) =>
        sql.includes('FROM namespaces') ? [{ name: 'myns' }] : []
      ),
      execute: vi.fn().mockResolvedValue(1),
      withTransaction: vi.fn().mockImplementation(async (fn) => {
        const tx = { query: mockStorage.query, execute: mockStorage.execute };
        return fn(tx as never);
      }),
      close: vi.fn(),
    };
    mockIds = {
      generateLogicalId: vi.fn().mockReturnValue('log_test123'),
      generateRecordId: vi.fn().mockReturnValue('rec_test456'),
    };
    mockClock = {
      now: vi.fn().mockReturnValue('2024-01-01T00:00:00Z'),
    };
    service = new RecordService(mockStorage as never, mockIds as never, mockClock as never, undefined);
  });

  describe('create', () => {
    it('leaves an eligible write pending for the durable embedding worker', async () => {
      const embeddings = { modelInfo: vi.fn().mockResolvedValue({ model: 'test-model' }), embed: vi.fn().mockResolvedValue({ vector: [0.1, 0.2], embeddedAt: '2024-01-01T00:00:01Z' }) };
      const embedded = new RecordService(mockStorage as never, mockIds as never, mockClock as never, embeddings as never);
      mockStorage.query.mockImplementation((sql: string) => sql.includes('FROM namespaces') ? [{ name: 'myns' }] : []);

      await expect(embedded.create({ namespace: 'myns', logicalType: 'decision', content: 'test content' })).resolves.toMatchObject({ embeddingState: 'pending' });
      expect(embeddings.embed).not.toHaveBeenCalled();
      expect(mockStorage.execute.mock.calls.find(([sql]) => String(sql).includes('INSERT INTO embedding_queue'))).toBeDefined();
    });

    it('does not invoke a provider for a payload-only write', async () => {
      const embeddings = { modelInfo: vi.fn().mockResolvedValue({ model: 'test-model' }), embed: vi.fn().mockResolvedValue({ vector: [0.1, 0.2], embeddedAt: '2024-01-01T00:00:01Z' }) };
      const embedded = new RecordService(mockStorage as never, mockIds as never, mockClock as never, embeddings as never);
      mockStorage.query.mockImplementation((sql: string) => sql.includes('FROM namespaces') ? [{ name: 'myns' }] : []);

      await expect(embedded.create({ namespace: 'myns', logicalType: 'decision', payload: { decision: 'picked postgres', reason: 'mvcc' } })).resolves.toMatchObject({ embeddingState: 'pending' });
      expect(embeddings.embed).not.toHaveBeenCalled();
    });

    it('does not send metadata to a provider during a write', async () => {
      const embeddings = { modelInfo: vi.fn().mockResolvedValue({ model: 'test-model' }), embed: vi.fn().mockResolvedValue({ vector: [0.1, 0.2], embeddedAt: '2024-01-01T00:00:01Z' }) };
      const embedded = new RecordService(mockStorage as never, mockIds as never, mockClock as never, embeddings as never);
      mockStorage.query.mockImplementation((sql: string) => sql.includes('FROM namespaces') ? [{ name: 'myns' }] : []);

      await embedded.create({
        namespace: 'myns',
        logicalType: 'decision',
        content: 'public content',
        metadata: { apiKey: 'secret-shhh-not-for-embedding', internalId: 42 },
      });
      expect(embeddings.embed).not.toHaveBeenCalled();
    });

    it('regression: an existing content-bearing record remains queued for worker embedding', async () => {
      const embeddings = { modelInfo: vi.fn().mockResolvedValue({ model: 'test-model' }), embed: vi.fn().mockResolvedValue({ vector: [0.1, 0.2], embeddedAt: '2024-01-01T00:00:01Z' }) };
      const embedded = new RecordService(mockStorage as never, mockIds as never, mockClock as never, embeddings as never);
      mockStorage.query.mockImplementation((sql: string) => sql.includes('FROM namespaces') ? [{ name: 'myns' }] : []);

      await expect(embedded.create({ namespace: 'myns', logicalType: 'decision', content: 'test content' })).resolves.toMatchObject({ embeddingState: 'pending' });
      expect(embeddings.embed).not.toHaveBeenCalled();
      expect(mockStorage.execute.mock.calls.find(([sql]) => String(sql).includes('INSERT INTO embedding_queue'))).toBeDefined();
    });

    it('compound/mutation-plan write enqueues an embedding_queue row for an eligible version (P5A-04)', async () => {
      const tx = { query: mockStorage.query, execute: mockStorage.execute };

      await service.createInTransaction(tx, { namespace: 'myns', logicalType: 'decision', content: 'compound-write-content' });

      expect(mockStorage.withTransaction).not.toHaveBeenCalled();
      const queueCall = mockStorage.execute.mock.calls.find(([sql]) => String(sql).includes('INSERT INTO embedding_queue'));
      expect(queueCall).toBeDefined();
      expect(String(queueCall![0])).toContain('ON CONFLICT (record_id) DO NOTHING');
      expect(queueCall![1]).toEqual(['rec_test456', 'myns', 'log_test123']);
      const recordVersionsIdx = mockStorage.execute.mock.calls.findIndex(([sql]) => String(sql).includes('INSERT INTO record_versions'));
      const queueIdx = mockStorage.execute.mock.calls.findIndex(([sql]) => String(sql).includes('INSERT INTO embedding_queue'));
      expect(recordVersionsIdx).toBeGreaterThanOrEqual(0);
      expect(queueIdx).toBeGreaterThan(recordVersionsIdx);
    });

    it('system record_kind never enqueues an embedding_queue row (P5A-04)', async () => {
      const tx = { query: mockStorage.query, execute: mockStorage.execute };

      await service.createInTransaction(tx, { namespace: 'myns', logicalType: 'decision', content: 'sys-write', recordKind: 'system' });

      expect(mockStorage.execute.mock.calls.some(([sql]) => String(sql).includes('INSERT INTO embedding_queue'))).toBe(false);
      expect(mockStorage.execute.mock.calls.some(([sql]) => String(sql).includes('INSERT INTO logical_records'))).toBe(true);
      expect(mockStorage.execute.mock.calls.some(([sql]) => String(sql).includes('INSERT INTO record_versions'))).toBe(true);
    });

    it('internal record_kind never enqueues an embedding_queue row (P5A-04)', async () => {
      const tx = { query: mockStorage.query, execute: mockStorage.execute };

      await service.createInTransaction(tx, { namespace: 'myns', logicalType: 'decision', content: 'internal-write', recordKind: 'internal' });

      expect(mockStorage.execute.mock.calls.some(([sql]) => String(sql).includes('INSERT INTO embedding_queue'))).toBe(false);
      expect(mockStorage.execute.mock.calls.some(([sql]) => String(sql).includes('INSERT INTO logical_records'))).toBe(true);
      expect(mockStorage.execute.mock.calls.some(([sql]) => String(sql).includes('INSERT INTO record_versions'))).toBe(true);
    });

    it('write succeeds with no embedding provider configured and still creates a durable queue row (P5A-04)', async () => {
      // service is constructed with `undefined` embeddings in beforeEach; writes remain queued.
      const result = await service.create({ namespace: 'myns', logicalType: 'decision', content: 'no-provider-content' });

      expect(result).toMatchObject({ embeddingState: 'pending' });
      expect(mockStorage.execute.mock.calls.some(([sql]) => String(sql).includes('INSERT INTO embedding_queue'))).toBe(true);
    });


    it('does not call the embedding provider when the record transaction rolls back', async () => {
      const embeddings = { modelInfo: vi.fn(), embed: vi.fn() };
      const embedded = new RecordService(mockStorage as never, mockIds as never, mockClock as never, embeddings as never);
      mockStorage.withTransaction.mockRejectedValueOnce(new Error('injected rollback'));

      await expect(embedded.create({ namespace: 'myns', logicalType: 'decision', content: 'test content' })).rejects.toThrow('injected rollback');
      expect(embeddings.embed).not.toHaveBeenCalled();
      expect(embeddings.modelInfo).not.toHaveBeenCalled();
    });

    it('uses the caller transaction for an internal create without opening a nested transaction', async () => {
      const tx = { query: mockStorage.query, execute: mockStorage.execute };

      await service.createInTransaction(tx, { namespace: 'myns', logicalType: 'decision', content: 'test' });

      expect(mockStorage.withTransaction).not.toHaveBeenCalled();
      expect(mockStorage.execute).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO logical_records'), expect.any(Array));
    });
    it('persists the exact preallocated identity supplied by a compound mutation plan', async () => {
      const input = { namespace: 'myns', logicalType: 'decision', logicalId: 'decision.preallocated', payload: { state: 'draft' } };
      const prepared = service.prepareCreateReference(input);
      const tx = { query: mockStorage.query, execute: mockStorage.execute };

      await service.createInTransaction(tx, input, prepared.namespace, prepared.logicalType, false, {
        logicalId: prepared.logicalId,
        recordId: prepared.recordId,
      });

      const logicalInsert = mockStorage.execute.mock.calls.find(([sql]) => String(sql).includes('INSERT INTO logical_records'));
      const versionInsert = mockStorage.execute.mock.calls.find(([sql]) => String(sql).includes('INSERT INTO record_versions'));
      expect(logicalInsert?.[1]).toEqual(expect.arrayContaining([prepared.logicalId, prepared.recordId]));
      expect(versionInsert?.[1]).toEqual(expect.arrayContaining([prepared.logicalId, prepared.recordId]));
    });
    it('validates namespace is required', async () => {
      await expect(
        service.create({ namespace: '', logicalType: 'decision', content: 'test' })
      ).rejects.toThrow(ValidationError);
    });

    it('rejects writes to an unknown namespace without inserting it', async () => {
      mockStorage.query.mockImplementationOnce(() => []);
      await expect(service.create({
        namespace: 'myns',
        logicalType: 'decision',
        content: 'test content',
      })).rejects.toThrow("Namespace 'myns' does not exist");
      expect(mockStorage.execute).not.toHaveBeenCalled();
    });

    it('validates logical_type is required', async () => {
      await expect(
        service.create({ namespace: 'myns', logicalType: '', content: 'test' })
      ).rejects.toThrow(ValidationError);
    });

    it('validates content or payload is required', async () => {
      await expect(
        service.create({ namespace: 'myns', logicalType: 'decision' })
      ).rejects.toThrow(ValidationError);
    });

    it('validates content does not exceed max length', async () => {
      const longContent = 'a'.repeat(MAX_EMBEDDING_TEXT_LENGTH + 1);
      await expect(
        service.create({ namespace: 'myns', logicalType: 'decision', content: longContent })
      ).rejects.toThrow(ContentTooLargeError);
    });

    it('validates record_kind is valid', async () => {
      await expect(
        service.create({ namespace: 'myns', logicalType: 'decision', content: 'test', recordKind: 'invalid' as never })
      ).rejects.toThrow(ValidationError);
    });

    it('creates record with default record_kind', async () => {
      await service.create({
        namespace: 'myns',
        logicalType: 'decision',
        content: 'test content',
      });

      const executeCall = mockStorage.execute.mock.calls.find(
        (call: unknown[]) => (call[0] as string).includes('INSERT INTO logical_records')
      );
      expect(executeCall).toBeDefined();
    });

    it('runs schema validation and throws canonical structured details when invalid', async () => {
      const schemaResolver = {
        validateRecord: vi.fn().mockResolvedValue({
          valid: false,
          errors: [{ path: '/title', message: 'must be string', keyword: 'type' }],
        }),
      };

      const schemaAwareService = new RecordService(
        mockStorage as never,
        mockIds as never,
        mockClock as never,
        undefined,
        undefined,
        schemaResolver as never
      );

      const failure = schemaAwareService.create({ namespace: 'myns', logicalType: 'decision', content: 'test content' });
      await expect(failure).rejects.toThrow(SchemaValidationError);
      await expect(failure).rejects.toMatchObject({
        code: 'SCHEMA_VALIDATION_FAILED',
        details: { targetLogicalType: 'decision', namespace: 'myns', errors: [{ path: '/title', message: 'must be string', keyword: 'type' }] },
      });

      expect(schemaResolver.validateRecord).toHaveBeenCalledOnce();
      expect(mockStorage.withTransaction).not.toHaveBeenCalled();
    });

    it('adds a clock-owned timestamp before schema validation and persistence', async () => {
      const schemaResolver = { validateRecord: vi.fn().mockResolvedValue({ valid: true, errors: [] }) };
      const schemaAwareService = new RecordService(
        mockStorage as never, mockIds as never, mockClock as never, undefined, undefined, schemaResolver as never
      );

      await schemaAwareService.create({
        namespace: 'myns', logicalType: 'decision', content: 'test content',
        metadata: { source: 'test', timestamp: 'caller-controlled' },
      });

      expect(schemaResolver.validateRecord.mock.calls[0][1]).toMatchObject({
        metadata: { source: 'test', timestamp: '2024-01-01T00:00:00Z' },
      });
      expect(schemaResolver.validateRecord.mock.calls[0][1]).not.toHaveProperty('summary');
      expect(schemaResolver.validateRecord.mock.calls[0][1]).not.toHaveProperty('tags');
      const versionInsert = mockStorage.execute.mock.calls.find((call) => String(call[0]).includes('INSERT INTO record_versions'));
      expect(JSON.parse(versionInsert![1][9])).toEqual({ source: 'test', timestamp: '2024-01-01T00:00:00Z' });
      expect(schemaResolver.validateRecord).toHaveBeenCalledOnce();
    });
  });

  describe('temporal update admission', () => {
    it('rejects an attempted temporal successor before it queries or mutates record state', async () => {
      const tx = { query: mockStorage.query, execute: mockStorage.execute };

      await expect(service.updateInTransaction(tx as never, 'log_test', {
        content: 'new', temporalTransition: { route: 'record-update', kind: 'automatic-carry', carryPolicy: 'always' },
      }, 'myns')).rejects.toThrow(TemporalLifecycleUnavailableError);

      expect(mockStorage.query).not.toHaveBeenCalled();
      expect(mockStorage.execute).not.toHaveBeenCalled();
    });
  });

  describe('list', () => {
    it('returns all records when namespace is not specified', async () => {
      const result = await service.list({});
      expect(result).toEqual({ records: [], total: 0, limit: 20, offset: 0 });
    });

    it('validates limit >= 1', async () => {
      await expect(service.list({ namespace: 'myns', limit: 0 })).rejects.toThrow(ValidationError);
    });

    it('validates offset >= 0', async () => {
      await expect(service.list({ namespace: 'myns', offset: -1 })).rejects.toThrow(ValidationError);
    });
  });

  describe('get', () => {
    it('validates logical_id is required', async () => {
      await expect(service.get('')).rejects.toThrow(ValidationError);
    });

    it('throws RecordNotFoundError when record does not exist', async () => {
      mockStorage.query.mockResolvedValueOnce([]);

      await expect(service.get('log_nonexistent')).rejects.toThrow();
    });
  });

  describe('update', () => {
    it('uses the caller transaction for an internal update without retrying or opening a nested transaction', async () => {
      const tx = { query: mockStorage.query, execute: mockStorage.execute };
      mockStorage.query.mockImplementation((sql: string) => {
        if (sql.includes('FROM namespaces')) return [{ name: 'myns' }];
        if (sql.includes('pg_advisory_xact_lock')) return [];
        if (sql.includes('FOR UPDATE')) return [{ logical_id: 'log_test' }];
        if (sql.includes('JOIN record_versions')) return [{ logical_id: 'log_test', namespace: 'myns', logical_type: 'decision', record_kind: 'user', current_record_id: 'rec_1', latest_version: 1, title: null, summary: null, content: 'old', payload: null, metadata: {}, tags: [], embedding_state: 'pending', embedded_at: null }];
        return [];
      });

      await expect(service.updateInTransaction(tx, 'log_test', { content: 'new' }, 'myns')).resolves.toMatchObject({ version: 2 });
      expect(mockStorage.withTransaction).not.toHaveBeenCalled();
    });
    it('validates logical_id is required', async () => {
      await expect(service.update('', { content: 'new' })).rejects.toThrow(ValidationError);
    });

    it('throws RecordNotFoundError when record does not exist', async () => {
      mockStorage.query.mockResolvedValueOnce([]);

      await expect(service.update('log_nonexistent', { content: 'new' })).rejects.toThrow();
    });

    it('validates content does not exceed max length', async () => {
      const longContent = 'a'.repeat(MAX_EMBEDDING_TEXT_LENGTH + 1);
      mockStorage.query.mockResolvedValueOnce([{ logical_id: 'log_test', namespace: 'myns', logical_type: 'decision', record_kind: 'user', current_record_id: 'rec_1', latest_version: 1 }]);

      await expect(service.update('log_test', { content: longContent })).rejects.toThrow(ContentTooLargeError);
    });

    it('runs schema validation on effective record data and throws when invalid', async () => {
      mockStorage.query.mockImplementationOnce(() => [{ name: 'default' }]);
      mockStorage.query.mockImplementationOnce(() => []);
      mockStorage.query.mockImplementationOnce(() => [{ logical_id: 'log_test' }]);
      mockStorage.query.mockImplementationOnce(() => [
        {
          logical_id: 'log_test',
          namespace: 'myns',
          logical_type: 'decision',
          record_kind: 'user',
          current_record_id: 'rec_1',
          latest_version: 1,
          title: 'old title',
          summary: null,
          content: 'old content',
          payload: null,
          metadata: {},
          tags: [],
          embedding_state: 'pending',
          embedded_at: null,
        },
      ]);

      const schemaResolver = {
        validateRecord: vi.fn().mockResolvedValue({
          valid: false,
          errors: [{ path: '/content', message: 'too short', keyword: 'minLength' }],
        }),
      };

      const schemaAwareService = new RecordService(
        mockStorage as never,
        mockIds as never,
        mockClock as never,
        undefined,
        undefined,
        schemaResolver as never
      );

      const failure = schemaAwareService.update('log_test', { content: 'x' });
      await expect(failure).rejects.toThrow(SchemaValidationError);
      await expect(failure).rejects.toMatchObject({
        code: 'SCHEMA_VALIDATION_FAILED',
        details: { targetLogicalType: 'decision', namespace: 'myns', errors: [{ path: '/content', message: 'too short', keyword: 'minLength' }] },
      });
      expect(schemaResolver.validateRecord).toHaveBeenCalledOnce();
      expect(mockStorage.execute).not.toHaveBeenCalled();
    });

    it('replaces the timestamp while preserving note_time before update validation', async () => {
      mockStorage.query.mockImplementationOnce(() => [{ name: 'default' }]);
      mockStorage.query.mockImplementationOnce(() => []);
      mockStorage.query.mockImplementationOnce(() => [{ logical_id: 'log_test' }]);
      mockStorage.query.mockImplementationOnce(() => [{
        logical_id: 'log_test', namespace: 'myns', logical_type: 'note', record_kind: 'user',
        current_record_id: 'rec_1', latest_version: 1, title: 'old title', summary: null,
        content: 'old content', payload: null,
        metadata: { note_time: '2023-01-01T00:00:00Z', timestamp: 'old' }, tags: [],
        embedding_state: 'pending', embedded_at: null,
      }]);
      const schemaResolver = { validateRecord: vi.fn().mockResolvedValue({ valid: true, errors: [] }) };
      const schemaAwareService = new RecordService(
        mockStorage as never, mockIds as never, mockClock as never, undefined, undefined, schemaResolver as never
      );

      await schemaAwareService.update('log_test', { title: 'new title' });

      expect(schemaResolver.validateRecord.mock.calls[0][1]).toMatchObject({
        metadata: { note_time: '2023-01-01T00:00:00Z', timestamp: '2024-01-01T00:00:00Z' },
      });
    });

    it('acquires the advisory lock before locking the logical-record owner', async () => {
      mockStorage.query.mockImplementation((sql: string) => {
        if (sql.includes('FROM namespaces')) return [{ name: 'myns' }];
        if (sql.includes('pg_advisory_xact_lock')) return [];
        if (sql.includes('FOR UPDATE')) return [{ logical_id: 'log_test' }];
        if (sql.includes('JOIN record_versions')) return [{
          logical_id: 'log_test', namespace: 'myns', logical_type: 'decision', record_kind: 'user',
          current_record_id: 'rec_1', latest_version: 1, title: null, summary: null, content: 'old',
          payload: null, metadata: {}, tags: [], embedding_state: 'pending', embedded_at: null,
        }];
        return [];
      });

      await service.update('log_test', { content: 'new' }, 'myns');

      const transactionQueries = mockStorage.query.mock.calls.map(([sql]) => String(sql));
      expect(transactionQueries.findIndex((sql) => sql.includes('pg_advisory_xact_lock')))
        .toBeLessThan(transactionQueries.findIndex((sql) => sql.includes('FOR UPDATE')));
      expect(mockStorage.query).toHaveBeenCalledWith(
        'SELECT pg_advisory_xact_lock(hashtext($1))',
        ['record-version:myns:log_test'],
      );
    });

    it('retries a non-CAS update after a retryable PostgreSQL deadlock', async () => {
      const deadlock = Object.assign(new Error('deadlock detected'), { code: '40P01' });
      mockStorage.withTransaction
        .mockRejectedValueOnce(deadlock)
        .mockImplementationOnce(async (fn: (tx: unknown) => Promise<unknown>) => fn({ query: mockStorage.query, execute: mockStorage.execute }));
      mockStorage.query.mockImplementation((sql: string) => {
        if (sql.includes('FROM namespaces')) return [{ name: 'myns' }];
        if (sql.includes('pg_advisory_xact_lock')) return [];
        if (sql.includes('FOR UPDATE')) return [{ logical_id: 'log_test' }];
        if (sql.includes('JOIN record_versions')) return [{
          logical_id: 'log_test', namespace: 'myns', logical_type: 'decision', record_kind: 'user',
          current_record_id: 'rec_1', latest_version: 1, title: null, summary: null, content: 'old',
          payload: null, metadata: {}, tags: [], embedding_state: 'pending', embedded_at: null,
        }];
        return [];
      });

      await expect(service.update('log_test', { content: 'new' }, 'myns')).resolves.toMatchObject({ version: 2 });
      expect(mockStorage.withTransaction).toHaveBeenCalledTimes(2);
    });

    it('retries a CAS update after a retryable PostgreSQL deadlock', async () => {
      const deadlock = Object.assign(new Error('deadlock detected'), { code: '40P01' });
      mockStorage.withTransaction
        .mockRejectedValueOnce(deadlock)
        .mockRejectedValueOnce(deadlock)
        .mockRejectedValueOnce(deadlock)
        .mockRejectedValueOnce(deadlock);

      await expect(service.update('log_test', { content: 'new', expectedVersion: 1 }, 'myns'))
        .rejects.toMatchObject({ code: 'CONCURRENT_MODIFICATION' });
      expect(mockStorage.withTransaction).toHaveBeenCalledTimes(4);
    });
  });

  describe('delete', () => {
    it('rejects deletion of an exact record version retained by assertion provenance', async () => {
      mockStorage.query.mockImplementation((sql: string) => sql.includes('FOR UPDATE')
        ? [{ logical_id: 'log_test', current_record_id: 'rec_1' }]
        : sql.includes('assertion_evidence_refs') ? [{ dependency: 'assertion_evidence', count: 2 }]
        : []);

      await expect(service.deleteInTransaction({ query: mockStorage.query, execute: mockStorage.execute }, 'log_test', 'myns', false)).rejects.toMatchObject({
        code: 'RETENTION_DEPENDENCY_BLOCKED',
        details: { namespace: 'myns', logicalId: 'log_test', recordId: 'rec_1', dependencies: { assertion_evidence: 2 } },
      });
      expect(mockStorage.execute).not.toHaveBeenCalled();
    });

    it('uses the caller transaction for internal delete', async () => {
      const tx = { query: mockStorage.query, execute: mockStorage.execute };
      mockStorage.query.mockImplementation((sql: string) => sql.includes('FROM namespaces') ? [{ name: 'myns' }] : sql.includes('FOR UPDATE') ? [{ logical_id: 'log_test', current_record_id: 'rec_1' }] : []);
      await service.deleteInTransaction(tx, 'log_test', 'myns');
      expect(mockStorage.withTransaction).not.toHaveBeenCalled();
    });
    it('runs applicable domain validation before deleting and blocks orphaning errors', async () => {
      const runner = { validateMutation: vi.fn().mockResolvedValue({ violations: [{ severity: 'error', code: 'REQUIRED_EDGE_ORPHANED', message: 'Cannot orphan a required edge.' }], executedValidatorIds: ['demo/required-edge'], hasBlockingViolations: true }) };
      const validationTransactions = { create: () => ({ getRecord: vi.fn().mockResolvedValue({ recordId: 'rec_1', logicalId: 'log_test', namespace: 'myns', logicalType: 'work-item', recordKind: 'user', version: 1, isCurrent: true, status: 'active', metadata: {}, tags: [], schemaResolution: 'none', embeddingState: 'pending', createdAt: 'now', createdBy: 'cli' }), listRelationships: async () => [], listAssertions: async () => [], getModuleInstallation: async () => null }) };
      const validated = new RecordService(mockStorage as never, mockIds as never, mockClock as never, undefined, undefined, undefined, runner as never, validationTransactions as never);
      mockStorage.query.mockImplementation((sql: string) => sql.includes('FOR UPDATE') ? [{ logical_id: 'log_test', current_record_id: 'rec_1' }] : sql.includes('record_id = ANY') ? [{ record_id: 'rec_1', version: 1 }] : []);

      await expect(validated.deleteInTransaction({ query: mockStorage.query, execute: mockStorage.execute }, 'log_test', 'myns', false)).rejects.toBeInstanceOf(DomainValidationError);
      expect(runner.validateMutation).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ operation: 'record-delete', record: expect.objectContaining({ logicalType: 'work-item' }) }));
      expect(mockStorage.execute).not.toHaveBeenCalled();
    });
    it('validates logical_id is required', async () => {
      await expect(service.delete('')).rejects.toThrow(ValidationError);
    });
  });

  describe('restore', () => {
    it('uses the caller transaction for internal restore', async () => {
      const tx = { query: mockStorage.query, execute: mockStorage.execute };
      mockStorage.query.mockImplementation((sql: string) => sql.includes('FROM namespaces') ? [{ name: 'myns' }] : sql.includes('FOR UPDATE') ? [{ logical_id: 'log_test' }] : sql.includes('SELECT record_id FROM record_versions') ? [{ record_id: 'rec_1' }] : []);
      await service.restoreInTransaction(tx, 'log_test', 'myns');
      expect(mockStorage.withTransaction).not.toHaveBeenCalled();
    });
    it('runs restore validation transactionally but permits advisory warnings', async () => {
      const runner = { validateMutation: vi.fn().mockResolvedValue({ violations: [{ severity: 'warning', code: 'RELATIONSHIP_REVIEW_REQUIRED', message: 'Review related edges.' }], executedValidatorIds: ['demo/relationship-review'], hasBlockingViolations: false }) };
      const validationTransactions = { create: () => ({ getRecord: vi.fn().mockResolvedValue({ recordId: 'rec_1', logicalId: 'log_test', namespace: 'myns', logicalType: 'work-item', recordKind: 'user', version: 1, isCurrent: false, status: 'active', metadata: {}, tags: [], schemaResolution: 'none', embeddingState: 'pending', createdAt: 'now', createdBy: 'cli' }), listRelationships: async () => [], listAssertions: async () => [], getModuleInstallation: async () => null }) };
      const validated = new RecordService(mockStorage as never, mockIds as never, mockClock as never, undefined, undefined, undefined, runner as never, validationTransactions as never);
      mockStorage.query.mockImplementation((sql: string) => sql.includes('FOR UPDATE') ? [{ logical_id: 'log_test', current_record_id: 'rec_1' }] : sql.includes('SELECT record_id FROM record_versions') ? [{ record_id: 'rec_1' }] : sql.includes('record_id = ANY') ? [{ record_id: 'rec_1', version: 1 }] : []);

      await validated.restoreInTransaction({ query: mockStorage.query, execute: mockStorage.execute }, 'log_test', 'myns', false);
      expect(runner.validateMutation).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ operation: 'record-restore' }));
      expect(mockStorage.execute).toHaveBeenCalledWith(expect.stringContaining("SET is_current = true, status = 'active'"), expect.any(Array));
    });
    it('validates logical_id is required', async () => {
      await expect(service.restore('')).rejects.toThrow(ValidationError);
    });
  });

  describe('getHistory', () => {
    it('validates logical_id is required', async () => {
      await expect(service.getHistory('')).rejects.toThrow(ValidationError);
    });
  });

  describe('getLineage', () => {
    const version = (recordId: string, versionNumber: number, status: string, isCurrent: boolean, previousVersionId?: string) => ({
      record_id: recordId, logical_id: 'log_lineage', namespace: 'myns', logical_type: 'decision', record_kind: 'user',
      version: versionNumber, is_current: isCurrent, status, title: null, summary: null, content: null, payload: null,
      metadata: {}, tags: [], schema_logical_id: null, schema_record_id: null, schema_version: null, change_reason: null,
      embedding_state: 'pending', embedded_at: null, created_at: '2024-01-01T00:00:00Z', created_by: 'cli', previous_version_id: previousVersionId ?? null,
    });

    it('normalizes legacy edges, returns a version-ordered chain, and preserves previous-version metadata', async () => {
      mockStorage.query.mockImplementation((sql: string) => {
        if (sql.includes('FROM namespaces')) return [{ name: 'myns' }];
        if (sql.includes('FROM logical_records')) return [{ latest_version: 3 }];
        if (sql.includes('FROM record_versions rv')) return [version('rec_3', 3, 'active', true, 'rec_2'), version('rec_2', 2, 'superseded', false, 'rec_1'), version('rec_1', 1, 'superseded', false)];
        if (sql.includes('FROM relationships')) return [{ relationship_type: 'previous_version', from_ref_id: 'log_lineage', to_ref_id: 'rec_2' }, { relationship_type: 'previous-version', from_ref_id: 'rec_2', to_ref_id: 'rec_1' }];
        return [];
      });

      const result = await service.getLineage('log_lineage', {}, 'myns');

      expect(result.nodes.map((node) => node.recordId)).toEqual(['rec_1', 'rec_2', 'rec_3']);
      expect(result.nodes.find((node) => node.recordId === 'rec_3')).toMatchObject({ previousVersionId: 'rec_2' });
      expect(result.edges).toEqual(expect.arrayContaining([
        { type: 'previous-version', from: 'rec_3', to: 'rec_2' },
        { type: 'previous-version', from: 'rec_2', to: 'rec_1' },
      ]));
    });

    it('is bounded, cycle-safe, and does not duplicate graph entries', async () => {
      let relationCalls = 0;
      mockStorage.query.mockImplementation((sql: string) => {
        if (sql.includes('FROM namespaces')) return [{ name: 'myns' }];
        if (sql.includes('FROM logical_records')) return [{ latest_version: 1 }];
        if (sql.includes('FROM record_versions rv')) return [version('rec_1', 1, 'active', true)];
        if (sql.includes('FROM relationships')) { relationCalls++; return [{ relationship_type: 'merged-from', from_ref_id: 'rec_1', to_ref_id: 'rec_external' }, { relationship_type: 'split-from', from_ref_id: 'rec_external', to_ref_id: 'rec_1' }]; }
        if (sql.includes('record_id = ANY')) return [{ record_id: 'rec_external', logical_id: 'log_external', version: 1, status: 'active', is_current: true, previous_version_id: null }];
        return [];
      });

      const result = await service.getLineage('log_lineage', { depth: 1 }, 'myns');
      expect(relationCalls).toBe(1);
      expect(new Set(result.edges.map((edge) => `${edge.type}:${edge.from}:${edge.to}`)).size).toBe(result.edges.length);
      await expect(service.getLineage('log_lineage', { depth: 0 }, 'myns')).rejects.toThrow(ValidationError);
    });

    it('filters inactive nodes and dangling edges with activeOnly', async () => {
      mockStorage.query.mockImplementation((sql: string) => {
        if (sql.includes('FROM namespaces')) return [{ name: 'myns' }];
        if (sql.includes('FROM logical_records')) return [{ latest_version: 2 }];
        if (sql.includes('FROM record_versions rv')) return [version('rec_2', 2, 'active', true, 'rec_1'), version('rec_1', 1, 'superseded', false)];
        if (sql.includes('FROM relationships')) return [{ relationship_type: 'previous-version', from_ref_id: 'rec_2', to_ref_id: 'rec_1' }];
        return [];
      });
      const result = await service.getLineage('log_lineage', { activeOnly: true }, 'myns');
      expect(result.nodes).toEqual([expect.objectContaining({ recordId: 'rec_2' })]);
      expect(result.edges).toEqual([]);
      expect(result.nodes[0]).toMatchObject({ previousVersionPruned: true });
      expect(result.nodes[0].previousVersionId).toBeUndefined();
    });

    it('never returns an edge or previous-version reference outside the visible nodes', async () => {
      mockStorage.query.mockImplementation((sql: string) => {
        if (sql.includes('FROM namespaces')) return [{ name: 'myns' }];
        if (sql.includes('FROM logical_records')) return [{ latest_version: 2 }];
        if (sql.includes('FROM record_versions rv')) return [version('rec_2', 2, 'active', true, 'rec_1'), version('rec_1', 1, 'superseded', false)];
        if (sql.includes('FROM relationships')) return [{ relationship_type: 'previous-version', from_ref_id: 'rec_2', to_ref_id: 'rec_1', created_at: '2024-01-01T00:00:01Z' }];
        return [];
      });
      const result = await service.getLineage('log_lineage', { activeOnly: true }, 'myns');
      const ids = new Set(result.nodes.map((node) => node.recordId));
      expect(result.edges.every((edge) => ids.has(edge.from) && ids.has(edge.to))).toBe(true);
      expect(result.nodes.every((node) => !node.previousVersionId || ids.has(node.previousVersionId))).toBe(true);
    });
  });
});
