/**
 * Integration tests for the OpenRouter embedding provider.
 *
 * These tests exercise the real OpenRouterEmbeddingProvider against the
 * live OpenRouter embeddings API. Nothing is mocked: the provider uses the
 * runtime global fetch and issues real network requests.
 *
 * Requirements:
 *   - OPENROUTER_API_KEY must be set to a valid OpenRouter API key.
 *
 * The suite is skipped when:
 *   - OPENROUTER_API_KEY is absent (so `npm test` stays green without a key
 *     and CI does not spend credits unexpectedly), or
 *   - SKIP_INTEGRATION_TESTS=1 is set (consistent with other integration tests).
 *
 * Assertions validate structure and invariants (vector shape, dimensionality,
 * ordering, semantic sanity) rather than exact float values, since embeddings
 * can vary across provider backends and model revisions.
 */

import { describe, expect, it } from 'vitest';
import { OpenRouterEmbeddingProvider } from '../../../src/core/embeddings/OpenRouterEmbeddingProvider.js';

const apiKey = process.env.OPENROUTER_API_KEY;
const skipIntegration = process.env.SKIP_INTEGRATION_TESTS === '1';
const shouldRun = Boolean(apiKey) && !skipIntegration;

// Model under test. text-embedding-3-small produces 1536-dimensional vectors.
const MODEL = process.env.VDB_OPENROUTER_TEST_MODEL || 'openai/text-embedding-3-small';
const EXPECTED_DIMENSIONS = 1536;

// Network calls need a generous timeout; vitest defaults to 5s.
const NETWORK_TIMEOUT_MS = 30_000;

/**
 * Compute the cosine similarity between two equal-length vectors.
 */
function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  return dot / (Math.sqrt(magA) * Math.sqrt(magB));
}

/**
 * Assert that a value is a non-empty vector of finite numbers.
 */
function expectValidVector(vector: unknown): asserts vector is number[] {
  expect(Array.isArray(vector)).toBe(true);
  const vec = vector as number[];
  expect(vec.length).toBeGreaterThan(0);
  for (const value of vec) {
    expect(typeof value).toBe('number');
    expect(Number.isFinite(value)).toBe(true);
  }
}

(shouldRun ? describe : describe.skip)('OpenRouter embeddings integration (live API)', () => {
  function createProvider(): OpenRouterEmbeddingProvider {
    return new OpenRouterEmbeddingProvider({
      apiKey,
      model: MODEL,
      title: 'vdb-integration-tests',
    });
  }

  it('should report model info', async () => {
    const provider = createProvider();
    const info = await provider.modelInfo();

    expect(info.provider).toBe('openrouter');
    expect(info.model).toBe(MODEL);
    expect(info.supportsBatch).toBe(true);
  });

  it('should embed a single input',
    async () => {
      const provider = createProvider();

      const result = await provider.embed({
        model: MODEL,
        input: 'The quick brown fox jumps over the lazy dog.',
      });

      expect(result.provider).toBe('openrouter');
      expect(result.model).toBeTruthy();
      expectValidVector(result.vector);
      expect(result.dimensions).toBe(result.vector.length);
      expect(result.dimensions).toBe(EXPECTED_DIMENSIONS);
      expect(typeof result.embeddedAt).toBe('string');

      // A meaningful embedding should have a non-zero magnitude.
      const magnitude = Math.sqrt(result.vector.reduce((sum, v) => sum + v * v, 0));
      expect(magnitude).toBeGreaterThan(0);
    },
    NETWORK_TIMEOUT_MS
  );

  it('should embed multiple inputs and preserve order',
    async () => {
      const provider = createProvider();
      const inputs = [
        'Cats are small domesticated felines.',
        'The stock market rallied on Friday.',
        'Photosynthesis converts sunlight into energy.',
      ];

      const result = await provider.embedBatch({ model: MODEL, input: inputs });

      expect(result.provider).toBe('openrouter');
      expect(result.vectors).toHaveLength(inputs.length);
      expect(result.dimensions).toBe(EXPECTED_DIMENSIONS);

      for (const vector of result.vectors) {
        expectValidVector(vector);
        expect(vector.length).toBe(result.dimensions);
      }

      // Re-embed one input on its own and confirm it lands in the expected
      // batch position (verifies index-based ordering end to end).
      const single = await provider.embed({ model: MODEL, input: inputs[1] });
      const similarityToSamePosition = cosineSimilarity(single.vector, result.vectors[1]);
      expect(similarityToSamePosition).toBeGreaterThan(0.99);
    },
    NETWORK_TIMEOUT_MS
  );

  it('should produce embeddings that capture semantic similarity',
    async () => {
      const provider = createProvider();

      const result = await provider.embedBatch({
        model: MODEL,
        input: [
          'A dog is a loyal household pet.',
          'A puppy is a young domesticated canine.',
          'Quantum mechanics describes subatomic particles.',
        ],
      });

      const [dog, puppy, quantum] = result.vectors;
      const relatedSimilarity = cosineSimilarity(dog, puppy);
      const unrelatedSimilarity = cosineSimilarity(dog, quantum);

      // Related sentences should be closer than unrelated ones.
      expect(relatedSimilarity).toBeGreaterThan(unrelatedSimilarity);
    },
    NETWORK_TIMEOUT_MS
  );
});
