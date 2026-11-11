import { describe, expect, it, vi } from 'vitest';
import {
  classifyEmbeddingRow,
  EmbeddingReconciliation,
  type EmbeddingReconciliationRow,
} from '../../../src/core/embeddings/EmbeddingReconciliation.js';
import { embeddingTextHash } from '../../../src/core/embeddings/EmbeddingIdentity.js';
import { buildEmbeddingTextForWorker } from '../../../src/core/embeddings/EmbeddingWorker.js';
import type { StorageProvider } from '../../../src/core/contracts/StorageProvider.js';

const expected = {
  embeddingTextHash: embeddingTextHash('namespace: test\nlogical_id: logical-1\nContent: durable content'),
  embeddingProvider: 'test-provider',
  embeddingModel: 'test-model',
  embeddingDimensions: 1536,
};

function row(overrides: Partial<EmbeddingReconciliationRow> = {}): EmbeddingReconciliationRow {
  return {
    record_id: 'record-1',
    logical_id: 'logical-1',
    namespace: 'test',
    record_kind: 'user',
    is_current: true,
    status: 'active',
    title: null,
    summary: null,
    content: 'durable content',
    payload: null,
    tags: [],
    embedding_state: 'completed',
    embedding_text_hash: expected.embeddingTextHash,
    embedding_provider: expected.embeddingProvider,
    embedding_model: expected.embeddingModel,
    embedding_dimensions: expected.embeddingDimensions,
    has_embedding: true,
    queue_record_id: 'record-1',
    queue_namespace: 'test',
    queue_logical_id: 'logical-1',
    queue_status: 'completed',
    queue_claimed_at: null,
    ...overrides,
  };
}

describe('EmbeddingReconciliation classification', () => {
  it('classifies complete, missing vector, missing identity, and stale identity deterministically', () => {
    expect(classifyEmbeddingRow(row(), expected, false).category).toBe('complete');
    expect(classifyEmbeddingRow(row({ has_embedding: false }), expected, false).category).toBe('missing-vector');
    expect(classifyEmbeddingRow(row({ embedding_text_hash: null }), expected, false).category).toBe('missing-identity');
    expect(classifyEmbeddingRow(row({ embedding_model: 'old-model' }), expected, false)).toMatchObject({
      category: 'stale-identity',
      reasons: ['EMBEDDING_MODEL_MISMATCH'],
    });
  });

  it('distinguishes failed/pending queue states, stale leases, policy exclusions, and empty records', () => {
    expect(classifyEmbeddingRow(row({ embedding_state: 'failed', has_embedding: false, queue_status: 'failed' }), expected, false).category).toBe('failed-with-queue');
    expect(classifyEmbeddingRow(row({ embedding_state: 'failed', has_embedding: false, queue_record_id: null, queue_status: null }), expected, false).category).toBe('failed-without-queue');
    expect(classifyEmbeddingRow(row({ embedding_state: 'pending', has_embedding: false, queue_record_id: null, queue_status: null }), expected, false).category).toBe('pending-without-queue');
    expect(classifyEmbeddingRow(row({ embedding_state: 'failed', has_embedding: false, queue_status: 'pending' }), expected, false).category).toBe('queue-record-mismatch');
    expect(classifyEmbeddingRow(row({ embedding_state: 'pending', has_embedding: false, queue_status: 'in_progress', queue_claimed_at: '2020-01-01T00:00:00.000Z' }), expected, false).category).toBe('stale-lease');
    expect(classifyEmbeddingRow(row({ record_kind: 'system', embedding_state: 'pending', has_embedding: false, queue_record_id: null, queue_status: null }), expected, false).category).toBe('excluded-by-policy');
    expect(classifyEmbeddingRow(row({ content: null, title: null, summary: null, payload: null, tags: [], embedding_state: 'pending', has_embedding: false, queue_record_id: null, queue_status: null }), expected, false).category).toBe('empty-record');
  });

  it('uses the worker canonical text builder for the expected identity', () => {
    const candidate = row();
    expect(embeddingTextHash(buildEmbeddingTextForWorker(candidate))).toBe(expected.embeddingTextHash);
  });
});

describe('EmbeddingReconciliation dry-run', () => {
  it('reports candidates without opening a write transaction', async () => {
    const candidate = row({ embedding_state: 'failed', has_embedding: false, queue_record_id: null, queue_status: null });
    const query = vi.fn().mockResolvedValue([candidate]);
    const storage = {
      query,
      withTransaction: vi.fn(),
    } as unknown as StorageProvider;
    const embeddings = {
      modelInfo: vi.fn().mockResolvedValue({ provider: 'test-provider', model: 'test-model', dimensions: 1536, supportsBatch: false }),
    };

    const result = await new EmbeddingReconciliation({ storage, embeddings: embeddings as never }).reconcile({ dryRun: true });

    expect(result).toMatchObject({ dryRun: true, scanned: 1, candidates: 1, requeued: 0, categories: { 'failed-without-queue': 1 } });
    expect(storage.withTransaction).not.toHaveBeenCalled();
    expect(query).toHaveBeenCalledOnce();
  });
});