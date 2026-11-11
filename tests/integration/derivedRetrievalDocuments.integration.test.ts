import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import type { VdbResolvedConfig } from '../../src/core/config/configTypes.js';
import { embeddingTextHash } from '../../src/core/embeddings/EmbeddingIdentity.js';
import { PostgresRelationshipAssertionRepository, RelationshipAssertionService } from '../../src/core/assertions/index.js';
import { SystemClock } from '../../src/core/contracts/Clock.js';
import { DefaultIdGenerator } from '../../src/core/ids/DefaultIdGenerator.js';
import { DerivedRetrievalDocumentService } from '../../src/core/retrieval/DerivedRetrievalDocumentService.js';
import { PostgresDerivedRetrievalDocumentRepository } from '../../src/core/retrieval/PostgresDerivedRetrievalDocumentRepository.js';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.js';

const skip = process.env.SKIP_INTEGRATION_TESTS === '1';
const namespace = `derived-retrieval-${Date.now()}_${process.pid}`;
const config: VdbResolvedConfig = {
  provider: 'postgresql',
  database: {
    host: process.env.VDB_DB_HOST || 'localhost', port: Number(process.env.VDB_DB_PORT || 5432),
    database: process.env.VDB_DB_NAME || 'vdb_test', user: process.env.VDB_DB_USER || 'postgres',
    password: process.env.VDB_DB_PASSWORD || '', ssl: process.env.VDB_DB_SSL === 'true',
  },
  embedding: { provider: 'openrouter', model: 'test', apiKey: 'test', dimensions: 1536 },
  logging: { level: 'info', format: 'text' }, resolvedAt: new Date(),
};

(skip ? describe.skip : describe)('generic derived retrieval documents (P5B-02 C1)', () => {
  let storage: PostgresStorageProvider;
  let repository: PostgresDerivedRetrievalDocumentRepository;
  let documents: DerivedRetrievalDocumentService;
  let assertions: RelationshipAssertionService;
  const sourceId = `${namespace}-source-v1`;
  const targetId = `${namespace}-target-v1`;
  const definitionId = `${namespace}-definition-v1`;
  const assertionId = `${namespace}-assertion-1`;

  beforeAll(async () => {
    storage = new PostgresStorageProvider(config);
    await storage.migrate();
    repository = new PostgresDerivedRetrievalDocumentRepository(storage);
    const assertionRepository = new PostgresRelationshipAssertionRepository(storage);
    assertions = new RelationshipAssertionService(assertionRepository, new DefaultIdGenerator(), new SystemClock());
    documents = new DerivedRetrievalDocumentService(storage, assertions, repository, new DefaultIdGenerator(), new SystemClock());
    await storage.execute('INSERT INTO namespaces (name) VALUES ($1)', [namespace]);
  });

  afterAll(async () => {
    if (!storage) return;
    await clearNamespaceState();
    await storage.execute('DELETE FROM namespaces WHERE name = $1', [namespace]);
    const remaining = await storage.query<{ name: string }>('SELECT name FROM namespaces WHERE name = $1', [namespace]);
    expect(remaining, 'fixture teardown must remove the generated namespace').toEqual([]);
    await storage.close();
  });

  async function clearNamespaceState(): Promise<void> {
    await storage.execute('DELETE FROM derived_retrieval_documents WHERE namespace = $1', [namespace]);
    // The disposable serial test database has no concurrent fixture owner. TRUNCATE
    // avoids the existing row-level temporal-history DELETE trigger, whose immutable
    // revision policy is intentionally outside P5B-02's derived-document scope.
    await storage.execute('TRUNCATE relationship_lifecycle_events, temporal_relationship_revisions, temporal_relationship_segments CASCADE');
    await storage.execute('DELETE FROM relationship_assertions WHERE namespace = $1', [namespace]);
    await storage.execute('DELETE FROM record_versions WHERE namespace = $1', [namespace]);
    await storage.execute('DELETE FROM logical_records WHERE namespace = $1', [namespace]);
  }

  beforeEach(async () => {
    await clearNamespaceState();
    await storage.execute(
      `INSERT INTO logical_records (logical_id, namespace, logical_type, record_kind, current_record_id, latest_version, created_at, created_by, updated_at)
       VALUES ('source', $1, 'note', 'user', $2, 1, NOW(), 'test', NOW()),
              ('target', $1, 'note', 'user', $3, 1, NOW(), 'test', NOW()),
              ('definition', $1, 'relationship-type-definition', 'system', $4, 1, NOW(), 'test', NOW())`,
      [namespace, sourceId, targetId, definitionId],
    );
    await storage.execute(
      `INSERT INTO record_versions (record_id, logical_id, namespace, logical_type, record_kind, version, is_current, status, payload, metadata, tags, evidence_mode, embedding_state, created_at, created_by)
       VALUES ($1, 'source', $4, 'note', 'user', 1, true, 'active', NULL, '{}'::jsonb, '{}', 'none-explicit', 'pending', NOW(), 'test'),
              ($2, 'target', $4, 'note', 'user', 1, true, 'active', NULL, '{}'::jsonb, '{}', 'none-explicit', 'pending', NOW(), 'test'),
              ($3, 'definition', $4, 'relationship-type-definition', 'system', 1, true, 'active', '{"carryPolicy":"never"}'::jsonb, '{}'::jsonb, '{}', 'none-explicit', 'pending', NOW(), 'test')`,
      [sourceId, targetId, definitionId, namespace],
    );
    await storage.execute(
      `INSERT INTO relationship_assertions (assertion_id, namespace, predicate, category, source_namespace, source_logical_id, source_record_id, target_namespace, target_logical_id, target_record_id, definition_logical_id, definition_record_id, owner_module_id, owner_module_version, actor_kind, actor_id, metadata, created_at)
       VALUES ($1, $2, 'relatedTo', 'logical', $2, 'source', $3, $2, 'target', $4, 'definition', $5, 'test', '1', 'service', 'test', '{}'::jsonb, NOW())`,
      [assertionId, namespace, sourceId, targetId, definitionId],
    );
  });

  it('persists and reloads exact provenance, scopes, and embedding identity', async () => {
    const content = 'source --relatedTo--> target';
    await repository.create({
      documentId: `${namespace}-document-1`, namespace, content, sourceWatermark: '1',
      sourceAssertionIds: [assertionId], sourceVersionIds: [sourceId, targetId],
      validScope: { kind: 'all-current' }, transactionScope: { recordedAt: '2026-09-14T00:00:00.000Z' },
      embeddingProvider: 'test', embeddingModel: 'test-model', embeddingDimensions: 1536,
      embeddingTextHash: embeddingTextHash(content), algorithmVersion: 'generic-v1',
      createdAt: '2026-09-14T00:00:00.000Z',
    });

    await expect(repository.get(`${namespace}-document-1`)).resolves.toMatchObject({
      state: 'active', sourceWatermark: '1', sourceAssertionIds: [assertionId],
      sourceVersionIds: [sourceId, targetId], validScope: { kind: 'all-current' },
      transactionScope: { recordedAt: '2026-09-14T00:00:00.000Z' },
      embeddingTextHash: embeddingTextHash(content), algorithmVersion: 'generic-v1',
    });
    await expect(storage.migrate()).resolves.toBeUndefined();
  });

  it('rejects invalid source membership and leaves no derived document persisted', async () => {
    await expect(repository.create({
      documentId: `${namespace}-invalid`, namespace, content: 'invalid', sourceWatermark: '1',
      sourceAssertionIds: [assertionId, assertionId], sourceVersionIds: [sourceId],
      validScope: {}, transactionScope: {}, embeddingProvider: 'test', embeddingModel: 'test',
      embeddingDimensions: 1536, embeddingTextHash: embeddingTextHash('invalid'), algorithmVersion: 'generic-v1',
      createdAt: '2026-09-14T00:00:00.000Z',
    })).rejects.toThrow('source assertion IDs');
    await expect(repository.get(`${namespace}-invalid`)).resolves.toBeNull();
  });

  it('invalidates a materialization atomically after a source assertion change and rebuilds a distinct document', async () => {
    const firstContent = 'source --relatedTo--> target';
    const first = await documents.materialize({
      namespace, sourceAssertionIds: [assertionId], validScope: { kind: 'all-current' }, transactionScope: {},
      embeddingProvider: 'test', embeddingModel: 'test-model', embeddingDimensions: 1536,
      embeddingTextHash: embeddingTextHash(firstContent), algorithmVersion: 'generic-v1',
    });
    expect(first.state).toBe('active');
    expect(first.sourceAssertionIds).toEqual([assertionId]);
    expect(first.sourceVersionIds).toEqual(expect.arrayContaining([sourceId, targetId, definitionId]));

    const changed = await assertions.create({
      namespace, predicate: 'constrains', category: 'logical',
      source: { namespace, logicalId: 'source', recordId: sourceId, version: 1 },
      target: { namespace, logicalId: 'target', recordId: targetId, version: 1 },
      definition: { kind: 'namespace-exact', namespace, definitionLogicalId: 'definition', definitionVersion: 1, moduleId: 'test', moduleVersion: '1' },
      actor: { kind: 'service', id: 'test' },
    });
    const invalidated = await repository.get(first.documentId);
    expect(invalidated).toMatchObject({ state: 'invalidated', invalidatedByAssertionId: changed.assertion.assertionId });
    expect(invalidated?.invalidatedAt).toBeDefined();

    const rebuiltContent = 'source --constrains--> target\nsource --relatedTo--> target';
    const rebuilt = await documents.materialize({
      namespace, sourceAssertionIds: [assertionId, changed.assertion.assertionId], validScope: { kind: 'all-current' }, transactionScope: {},
      embeddingProvider: 'test', embeddingModel: 'test-model', embeddingDimensions: 1536,
      embeddingTextHash: embeddingTextHash(rebuiltContent), algorithmVersion: 'generic-v1',
    });
    expect(rebuilt).toMatchObject({ state: 'active', sourceAssertionIds: [changed.assertion.assertionId, assertionId] });
    expect(rebuilt.documentId).not.toBe(first.documentId);
    await expect(repository.list(namespace, 'active')).resolves.toEqual([expect.objectContaining({ documentId: rebuilt.documentId })]);
  });
});