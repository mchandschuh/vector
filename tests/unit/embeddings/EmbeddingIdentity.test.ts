import { describe, expect, it } from 'vitest';

import {
  compareEmbeddingIdentity,
  embeddingTextHash,
  type ExpectedEmbeddingIdentity,
} from '../../../src/core/embeddings/EmbeddingIdentity.js';

const expected: ExpectedEmbeddingIdentity = {
  embeddingTextHash: embeddingTextHash('Content: revised\nPayload: {"status":"approved"}'),
  embeddingProvider: 'openrouter',
  embeddingModel: 'openai/text-embedding-3-small',
  embeddingDimensions: 1536,
};

describe('EmbeddingIdentity', () => {
  it('flags a changed content/payload embedding text hash as stale', () => {
    const stored = {
      embeddingState: 'completed' as const,
      embeddingTextHash: embeddingTextHash('Content: original\nPayload: {"status":"draft"}'),
      embeddingProvider: expected.embeddingProvider,
      embeddingModel: expected.embeddingModel,
      embeddingDimensions: expected.embeddingDimensions,
    };

    expect(compareEmbeddingIdentity(stored, expected)).toEqual({
      stale: true,
      reasons: ['EMBEDDING_TEXT_HASH_MISMATCH'],
    });
  });

  it('accepts a completed identity when every durable field matches', () => {
    expect(compareEmbeddingIdentity({
      embeddingState: 'completed',
      embeddingTextHash: expected.embeddingTextHash,
      embeddingProvider: expected.embeddingProvider,
      embeddingModel: expected.embeddingModel,
      embeddingDimensions: expected.embeddingDimensions,
    }, expected)).toEqual({ stale: false, reasons: [] });
  });

  it('reports incomplete and changed provider/model identity in stable field order', () => {
    expect(compareEmbeddingIdentity({
      embeddingState: 'pending',
      embeddingTextHash: null,
      embeddingProvider: 'other-provider',
      embeddingModel: null,
      embeddingDimensions: 768,
    }, expected)).toEqual({
      stale: true,
      reasons: [
        'EMBEDDING_NOT_COMPLETED',
        'EMBEDDING_TEXT_HASH_MISSING',
        'EMBEDDING_PROVIDER_MISMATCH',
        'EMBEDDING_MODEL_MISSING',
        'EMBEDDING_DIMENSIONS_MISMATCH',
      ],
    });
  });
});