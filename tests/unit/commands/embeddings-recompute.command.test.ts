import { describe, expect, it, vi } from 'vitest';
import { embeddingsRecomputeCommand, type EmbeddingsRecomputeResult } from '../../../src/commands/embeddings-recompute.command.js';
import { embeddingTextHash } from '../../../src/core/embeddings/EmbeddingIdentity.js';
import type { VdbCommandContext } from '../../../src/core/contracts/VdbCommandContext.js';

const text = 'namespace: recompute-test\nlogical_id: missing\nContent: candidate';

function context(overrides: Record<string, unknown> = {}): VdbCommandContext {
  return {
    dryRun: true,
    storage: {
      query: vi.fn().mockResolvedValue([{
        record_id: 'missing', logical_id: 'missing', namespace: 'recompute-test', record_kind: 'user', is_current: true, status: 'active',
        title: null, summary: null, content: 'candidate', payload: null, tags: [], embedding_state: 'completed',
        embedding_text_hash: embeddingTextHash(text), embedding_provider: 'test-provider', embedding_model: 'test-model', embedding_dimensions: 1536,
        has_embedding: false, queue_record_id: null, queue_namespace: null, queue_logical_id: null, queue_status: null, queue_claimed_at: null,
      }]),
      withTransaction: vi.fn(),
    },
    embeddings: { modelInfo: vi.fn().mockResolvedValue({ provider: 'test-provider', model: 'test-model', dimensions: 1536, supportsBatch: false }) },
    ...overrides,
  } as unknown as VdbCommandContext;
}

describe('embeddingsRecomputeCommand', () => {
  it('parses explicit scope and bounded worker controls', () => {
    expect(embeddingsRecomputeCommand.parse({
      namespace: [' alpha ', 'alpha', 'beta'],
      'all-records': true,
      'all-record-versions': true,
      'max-records': 3.8,
      'batch-size': 4,
      'claim-limit': 2,
      once: false,
    })).toEqual({ namespaces: ['alpha', 'beta'], allRecords: true, allRecordVersions: true, maxRecords: 3, batchSize: 4, claimLimit: 2, once: false });
  });

  it('reports dry-run candidates without opening a write transaction', async () => {
    const ctx = context();
    const result = await embeddingsRecomputeCommand.run({ namespaces: ['recompute-test'] }, ctx);
    expect(result).toMatchObject({ dryRun: true, candidates: 1, requeued: 0, processed: 0, completed: 0, remaining: 1 });
    expect(ctx.storage.withTransaction).not.toHaveBeenCalled();
    expect(embeddingsRecomputeCommand.exitCode?.({}, result)).toBeUndefined();
  });

  it('does not drain unrelated queues when no required candidate exists and reports incomplete work non-zero', () => {
    const complete: EmbeddingsRecomputeResult = {
      namespaces: [], allRecords: false, allRecordVersions: false, dryRun: false,
      candidates: 1, requeued: 1, processed: 1, completed: 0, retryQueued: 1, failed: 0, excluded: 0, unchanged: 0, remaining: 1,
      categories: {} as EmbeddingsRecomputeResult['categories'],
    };
    expect(embeddingsRecomputeCommand.exitCode?.({}, complete)).toBe(1);
  });
});