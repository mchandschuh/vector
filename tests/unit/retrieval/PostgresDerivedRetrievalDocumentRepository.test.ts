import { describe, expect, it, vi } from 'vitest';

import { embeddingTextHash } from '../../../src/core/embeddings/EmbeddingIdentity.js';
import { PostgresDerivedRetrievalDocumentRepository } from '../../../src/core/retrieval/PostgresDerivedRetrievalDocumentRepository.js';
import type { DerivedRetrievalDocumentInput } from '../../../src/core/retrieval/contracts.js';
import type { StorageProvider, StorageProviderTx } from '../../../src/core/contracts/StorageProvider.js';

const input = (): DerivedRetrievalDocumentInput => ({
  documentId: 'derived_1', namespace: 'derived-test', content: 'source → target', sourceWatermark: '7',
  sourceAssertionIds: ['assert_2', 'assert_1'], sourceVersionIds: ['rec_source_v1', 'rec_target_v1'],
  validScope: { kind: 'all-current' }, transactionScope: { recordedAt: '2026-09-14T00:00:00.000Z' },
  embeddingProvider: 'test', embeddingModel: 'test-model', embeddingDimensions: 1536,
  embeddingTextHash: embeddingTextHash('source → target'), algorithmVersion: 'generic-v1',
  createdAt: '2026-09-14T00:00:00.000Z',
});

function repository(tx: StorageProviderTx): PostgresDerivedRetrievalDocumentRepository {
  return new PostgresDerivedRetrievalDocumentRepository({
    withTransaction: vi.fn(async (work) => work(tx)), query: vi.fn(),
  } as unknown as StorageProvider);
}

describe('PostgresDerivedRetrievalDocumentRepository', () => {
  it('writes exact ordered assertion/version provenance in the caller transaction', async () => {
    const tx = { execute: vi.fn().mockResolvedValue(1), query: vi.fn() } as unknown as StorageProviderTx;

    await expect(repository(tx).createInTransaction(tx, input())).resolves.toMatchObject({
      documentId: 'derived_1', state: 'active', sourceAssertionIds: ['assert_2', 'assert_1'],
      sourceVersionIds: ['rec_source_v1', 'rec_target_v1'],
    });

    expect(tx.execute).toHaveBeenNthCalledWith(1, expect.stringContaining('INSERT INTO derived_retrieval_documents'), expect.arrayContaining(['derived_1', 'derived-test', '7']));
    expect(tx.execute).toHaveBeenNthCalledWith(2, expect.stringContaining('derived_retrieval_document_assertions'), ['derived_1', 'assert_2', 0]);
    expect(tx.execute).toHaveBeenNthCalledWith(3, expect.stringContaining('derived_retrieval_document_assertions'), ['derived_1', 'assert_1', 1]);
    expect(tx.execute).toHaveBeenNthCalledWith(4, expect.stringContaining('derived_retrieval_document_versions'), ['derived_1', 'rec_source_v1', 0]);
    expect(tx.execute).toHaveBeenNthCalledWith(5, expect.stringContaining('derived_retrieval_document_versions'), ['derived_1', 'rec_target_v1', 1]);
  });

  it('rejects invalid provenance before opening a persistence write', async () => {
    const tx = { execute: vi.fn(), query: vi.fn() } as unknown as StorageProviderTx;
    const invalid = { ...input(), sourceAssertionIds: ['assert_1', 'assert_1'] };

    await expect(repository(tx).createInTransaction(tx, invalid)).rejects.toThrow('source assertion IDs');
    expect(tx.execute).not.toHaveBeenCalled();
  });

  it('invalidates active documents in the assertion namespace', async () => {
    const tx = { execute: vi.fn().mockResolvedValue(2), query: vi.fn() } as unknown as StorageProviderTx;

    await expect(repository(tx).invalidateActiveInNamespaceInTransaction(tx, 'derived-test', 'assert_new', '2026-09-14T01:00:00.000Z')).resolves.toBe(2);
    expect(tx.execute).toHaveBeenCalledWith(expect.stringContaining("namespace = $3 AND state = 'active'"), ['2026-09-14T01:00:00.000Z', 'assert_new', 'derived-test']);
  });
});