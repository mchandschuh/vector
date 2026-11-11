/**
 * Unit tests for OpenRouterEmbeddingProvider
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  OpenRouterEmbeddingProvider,
  EmbeddingProviderError,
} from '../../../src/core/embeddings/OpenRouterEmbeddingProvider.js';
import { VdbErrorCode } from '../../../src/core/contracts/ErrorMapper.js';

/**
 * Build a mock Response-like object.
 */
function makeResponse(
  options: {
    ok?: boolean;
    status?: number;
    json?: unknown;
    text?: string;
    headers?: Record<string, string>;
  } = {}
): Response {
  const headers = new Headers(options.headers || {});
  return {
    ok: options.ok ?? true,
    status: options.status ?? 200,
    headers,
    json: async () => options.json,
    text: async () => options.text ?? '',
  } as unknown as Response;
}

const apiKey = 'test-api-key';

describe('OpenRouterEmbeddingProvider', () => {
  let fetchImpl: ReturnType<typeof vi.fn>;
  let sleepImpl: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchImpl = vi.fn();
    sleepImpl = vi.fn().mockResolvedValue(undefined);
  });

  function createProvider(overrides = {}) {
    return new OpenRouterEmbeddingProvider({
      apiKey,
      fetchImpl: fetchImpl as unknown as typeof fetch,
      sleepImpl: sleepImpl as unknown as (ms: number) => Promise<void>,
      ...overrides,
    });
  }

  describe('providerName', () => {
    it('should be openrouter', () => {
      const provider = createProvider();
      expect(provider.providerName).toBe('openrouter');
    });
  });

  describe('modelInfo', () => {
    it('should return model info with batch support', async () => {
      const provider = createProvider({ model: 'openai/text-embedding-3-small', dimensions: 1536 });
      const info = await provider.modelInfo();

      expect(info.provider).toBe('openrouter');
      expect(info.model).toBe('openai/text-embedding-3-small');
      expect(info.dimensions).toBe(1536);
      expect(info.supportsBatch).toBe(true);
    });

    it('should default to text-embedding-3-small', async () => {
      const provider = createProvider();
      const info = await provider.modelInfo();
      expect(info.model).toBe('openai/text-embedding-3-small');
    });
  });

  describe('embed', () => {
    it('should return a single embedding', async () => {
      fetchImpl.mockResolvedValue(
        makeResponse({
          json: {
            model: 'openai/text-embedding-3-small',
            data: [{ index: 0, embedding: [0.1, 0.2, 0.3] }],
          },
        })
      );

      const provider = createProvider();
      const result = await provider.embed({ model: 'openai/text-embedding-3-small', input: 'hello' });

      expect(result.vector).toEqual([0.1, 0.2, 0.3]);
      expect(result.provider).toBe('openrouter');
      expect(result.model).toBe('openai/text-embedding-3-small');
      expect(result.dimensions).toBe(3);
      expect(result.embeddedAt).toBeDefined();
    });

    it('should send correct request shape', async () => {
      fetchImpl.mockResolvedValue(
        makeResponse({ json: { data: [{ index: 0, embedding: [1, 2] }] } })
      );

      const provider = createProvider();
      await provider.embed({ model: 'my-model', input: 'text' });

      expect(fetchImpl).toHaveBeenCalledTimes(1);
      const [url, init] = fetchImpl.mock.calls[0];
      expect(url).toBe('https://openrouter.ai/api/v1/embeddings');
      expect(init.method).toBe('POST');
      expect(init.headers['Authorization']).toBe(`Bearer ${apiKey}`);
      expect(init.headers['Content-Type']).toBe('application/json');

      const body = JSON.parse(init.body);
      expect(body.model).toBe('my-model');
      expect(body.input).toEqual(['text']);
    });

    it('should include provider routing options when configured', async () => {
      fetchImpl.mockResolvedValue(
        makeResponse({ json: { data: [{ index: 0, embedding: [1] }] } })
      );

      const provider = createProvider({
        providerOrder: ['openai', 'azure'],
        allowFallbacks: false,
      });
      await provider.embed({ model: 'm', input: 'text' });

      const body = JSON.parse(fetchImpl.mock.calls[0][1].body);
      expect(body.provider).toEqual({ order: ['openai', 'azure'], allow_fallbacks: false });
    });

    it('should throw EMBEDDING_PROVIDER_ERROR when no api key configured', async () => {
      const provider = new OpenRouterEmbeddingProvider({
        fetchImpl: fetchImpl as unknown as typeof fetch,
      });

      await expect(provider.embed({ model: 'm', input: 'text' })).rejects.toMatchObject({
        code: VdbErrorCode.EMBEDDING_PROVIDER_ERROR,
      });
      expect(fetchImpl).not.toHaveBeenCalled();
    });
  });

  describe('embedBatch', () => {
    it('should return embeddings sorted by index', async () => {
      fetchImpl.mockResolvedValue(
        makeResponse({
          json: {
            data: [
              { index: 1, embedding: [0.4, 0.5] },
              { index: 0, embedding: [0.1, 0.2] },
            ],
          },
        })
      );

      const provider = createProvider();
      const result = await provider.embedBatch({ model: 'm', input: ['a', 'b'] });

      expect(result.vectors).toEqual([
        [0.1, 0.2],
        [0.4, 0.5],
      ]);
      expect(result.dimensions).toBe(2);
    });

    it('should return empty result for empty input without calling fetch', async () => {
      const provider = createProvider();
      const result = await provider.embedBatch({ model: 'm', input: [] });

      expect(result.vectors).toEqual([]);
      expect(fetchImpl).not.toHaveBeenCalled();
    });

    it('should throw when returned count does not match input count', async () => {
      fetchImpl.mockResolvedValue(
        makeResponse({ json: { data: [{ index: 0, embedding: [1] }] } })
      );

      const provider = createProvider();
      await expect(
        provider.embedBatch({ model: 'm', input: ['a', 'b'] })
      ).rejects.toMatchObject({ code: VdbErrorCode.EMBEDDING_PROVIDER_ERROR });
    });
  });

  describe('error handling', () => {
    it('should map 401 to EMBEDDING_PROVIDER_ERROR', async () => {
      fetchImpl.mockResolvedValue(makeResponse({ ok: false, status: 401, text: 'unauthorized' }));

      const provider = createProvider();
      await expect(provider.embed({ model: 'm', input: 't' })).rejects.toMatchObject({
        code: VdbErrorCode.EMBEDDING_PROVIDER_ERROR,
        status: 401,
      });
    });

    it('should map 402 to EMBEDDING_PROVIDER_ERROR (insufficient credits)', async () => {
      fetchImpl.mockResolvedValue(makeResponse({ ok: false, status: 402, text: 'no credits' }));

      const provider = createProvider();
      await expect(provider.embed({ model: 'm', input: 't' })).rejects.toMatchObject({
        code: VdbErrorCode.EMBEDDING_PROVIDER_ERROR,
        status: 402,
      });
    });

    it('should map 404 to EMBEDDING_MODEL_UNAVAILABLE', async () => {
      fetchImpl.mockResolvedValue(makeResponse({ ok: false, status: 404, text: 'not found' }));

      const provider = createProvider();
      await expect(provider.embed({ model: 'm', input: 't' })).rejects.toMatchObject({
        code: VdbErrorCode.EMBEDDING_MODEL_UNAVAILABLE,
        status: 404,
      });
    });

    it('should map exhausted 429 to EMBEDDING_RATE_LIMITED', async () => {
      fetchImpl.mockResolvedValue(makeResponse({ ok: false, status: 429, text: 'slow down' }));

      const provider = createProvider({ maxRetries: 1 });
      await expect(provider.embed({ model: 'm', input: 't' })).rejects.toMatchObject({
        code: VdbErrorCode.EMBEDDING_RATE_LIMITED,
        status: 429,
      });
    });

    it('should redact api key from error detail', async () => {
      fetchImpl.mockResolvedValue(
        makeResponse({ ok: false, status: 500, text: `failure with ${apiKey}` })
      );

      const provider = createProvider();
      try {
        await provider.embed({ model: 'm', input: 't' });
        expect.fail('should have thrown');
      } catch (error) {
        expect(error).toBeInstanceOf(EmbeddingProviderError);
        expect((error as Error).message).not.toContain(apiKey);
        expect((error as Error).message).toContain('***');
      }
    });
  });

  describe('retry behavior', () => {
    it('should retry on 429 and succeed', async () => {
      fetchImpl
        .mockResolvedValueOnce(makeResponse({ ok: false, status: 429 }))
        .mockResolvedValueOnce(
          makeResponse({ json: { data: [{ index: 0, embedding: [1, 2, 3] }] } })
        );

      const provider = createProvider();
      const result = await provider.embed({ model: 'm', input: 't' });

      expect(result.vector).toEqual([1, 2, 3]);
      expect(fetchImpl).toHaveBeenCalledTimes(2);
      expect(sleepImpl).toHaveBeenCalledTimes(1);
    });

    it('should respect Retry-After header (seconds)', async () => {
      fetchImpl
        .mockResolvedValueOnce(
          makeResponse({ ok: false, status: 503, headers: { 'retry-after': '2' } })
        )
        .mockResolvedValueOnce(
          makeResponse({ json: { data: [{ index: 0, embedding: [1] }] } })
        );

      const provider = createProvider();
      await provider.embed({ model: 'm', input: 't' });

      expect(sleepImpl).toHaveBeenCalledWith(2000);
    });

    it('should retry on network error and succeed', async () => {
      fetchImpl
        .mockRejectedValueOnce(new Error('network down'))
        .mockResolvedValueOnce(
          makeResponse({ json: { data: [{ index: 0, embedding: [9] }] } })
        );

      const provider = createProvider();
      const result = await provider.embed({ model: 'm', input: 't' });

      expect(result.vector).toEqual([9]);
      expect(fetchImpl).toHaveBeenCalledTimes(2);
    });

    it('should throw after exhausting retries on network error', async () => {
      fetchImpl.mockRejectedValue(new Error('network down'));

      const provider = createProvider({ maxRetries: 2 });
      await expect(provider.embed({ model: 'm', input: 't' })).rejects.toMatchObject({
        code: VdbErrorCode.EMBEDDING_PROVIDER_ERROR,
      });
      // initial + 2 retries = 3 attempts
      expect(fetchImpl).toHaveBeenCalledTimes(3);
    });
  });

  describe('response parsing', () => {
    it('should throw when response data is not an array', async () => {
      fetchImpl.mockResolvedValue(makeResponse({ json: { data: 'nope' } }));

      const provider = createProvider();
      await expect(provider.embed({ model: 'm', input: 't' })).rejects.toMatchObject({
        code: VdbErrorCode.EMBEDDING_PROVIDER_ERROR,
      });
    });

    it('should throw when JSON parsing fails', async () => {
      const badResponse = {
        ok: true,
        status: 200,
        headers: new Headers(),
        json: async () => {
          throw new Error('invalid json');
        },
        text: async () => '',
      } as unknown as Response;
      fetchImpl.mockResolvedValue(badResponse);

      const provider = createProvider();
      await expect(provider.embed({ model: 'm', input: 't' })).rejects.toMatchObject({
        code: VdbErrorCode.EMBEDDING_PROVIDER_ERROR,
      });
    });
  });

  describe('baseUrl handling', () => {
    it('should strip trailing slashes from baseUrl', async () => {
      fetchImpl.mockResolvedValue(
        makeResponse({ json: { data: [{ index: 0, embedding: [1] }] } })
      );

      const provider = createProvider({ baseUrl: 'https://custom.example.com/api/v1/' });
      await provider.embed({ model: 'm', input: 't' });

      expect(fetchImpl.mock.calls[0][0]).toBe('https://custom.example.com/api/v1/embeddings');
    });
  });
});
