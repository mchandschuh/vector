import { describe, expect, it, vi } from 'vitest';

import { embeddingTextHash } from '../../../src/core/embeddings/EmbeddingIdentity.js';
import { DerivedRetrievalDocumentService } from '../../../src/core/retrieval/DerivedRetrievalDocumentService.js';
import type { MaterializeDerivedRetrievalDocumentInput } from '../../../src/core/retrieval/contracts.js';

const assertions = {
  assert_b: { assertionId: 'assert_b', namespace: 'work', predicate: 'validates', source: { namespace: 'work', logicalId: 'test', recordId: 'rec_test', version: 1 }, target: { namespace: 'work', logicalId: 'requirement', recordId: 'rec_requirement', version: 2 }, definition: { namespace: 'work', definitionLogicalId: 'def_validates', definitionVersion: 3 }, evidenceRefs: [{ namespace: 'work', logicalId: 'run', recordId: 'rec_run', version: 1 }], snapshotRef: { namespace: 'work', logicalId: 'snapshot', recordId: 'rec_snapshot', version: 1 } },
  assert_a: { assertionId: 'assert_a', namespace: 'work', predicate: 'implements', source: { namespace: 'work', logicalId: 'artifact', recordId: 'rec_artifact', version: 1 }, target: { namespace: 'work', logicalId: 'requirement', recordId: 'rec_requirement', version: 2 }, definition: { namespace: 'work', definitionLogicalId: 'def_implements', definitionVersion: 1 } },
} as const;
const content = 'artifact --implements--> requirement\ntest --validates--> requirement';
const input = (): MaterializeDerivedRetrievalDocumentInput => ({
  namespace: 'work', sourceAssertionIds: ['assert_b', 'assert_a'], validScope: { kind: 'all-current' }, transactionScope: {},
  embeddingProvider: 'test', embeddingModel: 'model', embeddingDimensions: 1536,
  embeddingTextHash: embeddingTextHash(content), algorithmVersion: 'generic-v1',
});

function service() {
  const query = vi.fn(async (sql: string, params?: unknown[]) => {
    if (sql.includes('logical_id = $2')) return [{ record_id: `rec_${String(params?.[1])}_v${String(params?.[2])}` }];
    if (sql.includes('MAX(ingestion_sequence)')) return [{ source_watermark: '9' }];
    return [];
  });
  const documents = { create: vi.fn(async (value) => ({ ...value, state: 'active' })), list: vi.fn() };
  return {
    service: new DerivedRetrievalDocumentService({ query } as never, { get: vi.fn(async (id: keyof typeof assertions) => assertions[id]) } as never, documents as never, { generate: () => 'derived_1' } as never, { now: () => '2026-09-14T00:00:00.000Z' } as never),
    query, documents,
  };
}

describe('DerivedRetrievalDocumentService', () => {
  it('materializes deterministic graph content with every exact source version and watermark', async () => {
    const state = service();
    await expect(state.service.materialize(input())).resolves.toMatchObject({
      documentId: 'derived_1', content, sourceAssertionIds: ['assert_a', 'assert_b'], sourceWatermark: '9',
      sourceVersionIds: ['rec_artifact', 'rec_def_implements_v1', 'rec_def_validates_v3', 'rec_requirement', 'rec_run', 'rec_snapshot', 'rec_test'],
    });
    expect(state.documents.create).toHaveBeenCalledOnce();
  });

  it('rejects a supplied hash that does not identify generated document content before persistence', async () => {
    const state = service();
    await expect(state.service.materialize({ ...input(), embeddingTextHash: embeddingTextHash('forged') })).rejects.toThrow('does not match generated content');
    expect(state.documents.create).not.toHaveBeenCalled();
  });

  it('rejects an unavailable exact definition version before persistence', async () => {
    const state = service();
    state.query.mockImplementation(async (sql: string) => sql.includes('logical_id = $2') ? [] : [{ source_watermark: '9' }]);
    await expect(state.service.materialize(input())).rejects.toThrow('definition version is unavailable');
    expect(state.documents.create).not.toHaveBeenCalled();
  });
  it('uses the Phase 04 traversal policy before materializing a foreign endpoint', async () => {
    const state = service();
    const foreign = { ...assertions.assert_a, source: { ...assertions.assert_a.source, namespace: 'other' } };
    const guarded = new DerivedRetrievalDocumentService({ query: state.query } as never, { get: vi.fn(async () => foreign) } as never, state.documents as never, { generate: () => 'derived_1' } as never, { now: () => 'now' } as never, { canCreate: async () => ({ allowed: false }), canTraverse: async () => ({ allowed: false, reasonCode: 'DENIED' }) });
    await expect(guarded.materialize({ ...input(), sourceAssertionIds: ['assert_a'] })).rejects.toThrow('denied: DENIED');
    expect(state.documents.create).not.toHaveBeenCalled();
  });
});