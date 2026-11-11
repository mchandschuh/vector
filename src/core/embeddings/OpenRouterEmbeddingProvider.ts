/**
 * OpenRouter Embedding Provider
 *
 * Generates text embeddings using the OpenRouter unified embeddings API.
 * Supports single and batched inputs, retries with backoff, and respects
 * Retry-After on rate-limited responses.
 */

import {
  EmbeddingProvider,
  EmbeddingModelInfo,
  EmbeddingRequest,
  EmbeddingResult,
  EmbeddingBatchRequest,
  EmbeddingBatchResult,
} from '../contracts/EmbeddingProvider.js';
import { VdbErrorCode } from '../contracts/ErrorMapper.js';
import { VdbResolvedConfig } from '../config/configTypes.js';

const DEFAULT_BASE_URL = 'https://openrouter.ai/api/v1';
const DEFAULT_MODEL = 'openai/text-embedding-3-small';
const DEFAULT_MAX_RETRIES = 3;
const DEFAULT_INITIAL_BACKOFF_MS = 500;

/**
 * Error thrown by the embedding provider with a mapped error code.
 */
export class EmbeddingProviderError extends Error {
  readonly code: VdbErrorCode;
  readonly status?: number;
  readonly cause?: unknown;

  constructor(code: VdbErrorCode, message: string, status?: number, cause?: unknown) {
    super(message);
    this.name = 'EmbeddingProviderError';
    this.code = code;
    this.status = status;
    this.cause = cause;
  }
}

/**
 * Options for configuring the OpenRouter embedding provider.
 */
export interface OpenRouterEmbeddingProviderOptions {
  /** OpenRouter API key (bearer token). */
  apiKey?: string;
  /** Default model identifier. */
  model?: string;
  /** Base URL for the OpenRouter API. */
  baseUrl?: string;
  /** Expected embedding dimensions (informational). */
  dimensions?: number;
  /** Provider routing order (OpenRouter `provider.order`). */
  providerOrder?: string[];
  /** Whether OpenRouter may fall back to other providers. */
  allowFallbacks?: boolean;
  /** Maximum number of retry attempts on transient failures. */
  maxRetries?: number;
  /** Initial backoff in milliseconds (doubled each retry). */
  initialBackoffMs?: number;
  /** Optional HTTP-Referer header sent to OpenRouter. */
  referer?: string;
  /** Optional X-Title header sent to OpenRouter. */
  title?: string;
  /** Injectable fetch implementation (defaults to global fetch). */
  fetchImpl?: typeof fetch;
  /** Injectable sleep implementation (defaults to setTimeout). */
  sleepImpl?: (ms: number) => Promise<void>;
}

interface OpenRouterEmbeddingResponseItem {
  embedding: number[];
  index: number;
}

interface OpenRouterEmbeddingResponse {
  data: OpenRouterEmbeddingResponseItem[];
  model?: string;
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

export class OpenRouterEmbeddingProvider implements EmbeddingProvider {
  readonly providerName = 'openrouter';

  private readonly apiKey?: string;
  private readonly model: string;
  private readonly baseUrl: string;
  private readonly dimensions?: number;
  private readonly providerOrder?: string[];
  private readonly allowFallbacks?: boolean;
  private readonly maxRetries: number;
  private readonly initialBackoffMs: number;
  private readonly referer?: string;
  private readonly title?: string;
  private readonly fetchImpl: typeof fetch;
  private readonly sleepImpl: (ms: number) => Promise<void>;

  constructor(options: OpenRouterEmbeddingProviderOptions = {}) {
    this.apiKey = options.apiKey;
    this.model = options.model || DEFAULT_MODEL;
    this.baseUrl = (options.baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '');
    this.dimensions = options.dimensions;
    this.providerOrder = options.providerOrder;
    this.allowFallbacks = options.allowFallbacks;
    this.maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
    this.initialBackoffMs = options.initialBackoffMs ?? DEFAULT_INITIAL_BACKOFF_MS;
    this.referer = options.referer;
    this.title = options.title;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
    this.sleepImpl = options.sleepImpl ?? defaultSleep;

    if (!this.fetchImpl) {
      throw new EmbeddingProviderError(
        VdbErrorCode.EMBEDDING_ERROR,
        'No fetch implementation available. Provide options.fetchImpl or use a runtime with global fetch.'
      );
    }
  }

  async modelInfo(): Promise<EmbeddingModelInfo> {
    return {
      provider: this.providerName,
      model: this.model,
      dimensions: this.dimensions,
      supportsBatch: true,
      maxInputTokens: 8192,
    };
  }

  async embed(request: EmbeddingRequest): Promise<EmbeddingResult> {
    const model = request.model || this.model;
    const { vectors, responseModel } = await this.requestEmbeddings(model, [request.input]);
    const vector = vectors[0];

    if (!vector) {
      throw new EmbeddingProviderError(
        VdbErrorCode.EMBEDDING_PROVIDER_ERROR,
        'OpenRouter returned no embedding for the requested input.'
      );
    }

    return {
      vector,
      provider: this.providerName,
      model: responseModel || model,
      dimensions: vector.length,
      embeddedAt: new Date().toISOString(),
    };
  }

  async embedBatch(request: EmbeddingBatchRequest): Promise<EmbeddingBatchResult> {
    const model = request.model || this.model;

    if (request.input.length === 0) {
      return {
        vectors: [],
        provider: this.providerName,
        model,
        dimensions: this.dimensions ?? 0,
        embeddedAt: new Date().toISOString(),
      };
    }

    const { vectors, responseModel } = await this.requestEmbeddings(model, request.input);

    if (vectors.length !== request.input.length) {
      throw new EmbeddingProviderError(
        VdbErrorCode.EMBEDDING_PROVIDER_ERROR,
        `OpenRouter returned ${vectors.length} embeddings for ${request.input.length} inputs.`
      );
    }

    return {
      vectors,
      provider: this.providerName,
      model: responseModel || model,
      dimensions: vectors[0]?.length ?? this.dimensions ?? 0,
      embeddedAt: new Date().toISOString(),
    };
  }

  /**
   * Build the OpenRouter request body.
   */
  private buildRequestBody(model: string, input: string[]): Record<string, unknown> {
    const body: Record<string, unknown> = {
      model,
      input,
    };

    if (this.providerOrder || this.allowFallbacks !== undefined) {
      const provider: Record<string, unknown> = {};
      if (this.providerOrder) provider.order = this.providerOrder;
      if (this.allowFallbacks !== undefined) provider.allow_fallbacks = this.allowFallbacks;
      body.provider = provider;
    }

    return body;
  }

  /**
   * Make the embeddings request with retry/backoff and error mapping.
   */
  private async requestEmbeddings(
    model: string,
    input: string[]
  ): Promise<{ vectors: number[][]; responseModel?: string }> {
    if (!this.apiKey) {
      throw new EmbeddingProviderError(
        VdbErrorCode.EMBEDDING_PROVIDER_ERROR,
        'OpenRouter API key is not configured. Set the embedding apiKey or OPENROUTER_API_KEY.'
      );
    }

    const url = `${this.baseUrl}/embeddings`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${this.apiKey}`,
    };
    if (this.referer) headers['HTTP-Referer'] = this.referer;
    if (this.title) headers['X-Title'] = this.title;

    const body = JSON.stringify(this.buildRequestBody(model, input));

    let lastError: unknown;

    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      let response: Response;

      try {
        response = await this.fetchImpl(url, {
          method: 'POST',
          headers,
          body,
        });
      } catch (error) {
        // Network-level failure; retry if attempts remain.
        lastError = error;
        if (attempt < this.maxRetries) {
          await this.sleepImpl(this.backoffMs(attempt));
          continue;
        }
        throw new EmbeddingProviderError(
          VdbErrorCode.EMBEDDING_PROVIDER_ERROR,
          `Failed to reach OpenRouter: ${error instanceof Error ? error.message : String(error)}`,
          undefined,
          error
        );
      }

      if (response.ok) {
        return this.parseResponse(response);
      }

      // Handle retryable status codes (429, 503).
      if ((response.status === 429 || response.status === 503) && attempt < this.maxRetries) {
        const retryAfterMs = this.parseRetryAfter(response) ?? this.backoffMs(attempt);
        await this.sleepImpl(retryAfterMs);
        continue;
      }

      // Non-retryable or out of retries: map and throw.
      throw await this.mapErrorResponse(response);
    }

    // Should not be reachable, but guard anyway.
    throw new EmbeddingProviderError(
      VdbErrorCode.EMBEDDING_PROVIDER_ERROR,
      `OpenRouter request failed after ${this.maxRetries + 1} attempts.`,
      undefined,
      lastError
    );
  }

  /**
   * Parse a successful response body into vectors.
   */
  private async parseResponse(
    response: Response
  ): Promise<{ vectors: number[][]; responseModel?: string }> {
    let payload: OpenRouterEmbeddingResponse;

    try {
      payload = (await response.json()) as OpenRouterEmbeddingResponse;
    } catch (error) {
      throw new EmbeddingProviderError(
        VdbErrorCode.EMBEDDING_PROVIDER_ERROR,
        'Failed to parse OpenRouter response as JSON.',
        response.status,
        error
      );
    }

    if (!payload || !Array.isArray(payload.data)) {
      throw new EmbeddingProviderError(
        VdbErrorCode.EMBEDDING_PROVIDER_ERROR,
        'OpenRouter response did not contain an embeddings data array.',
        response.status
      );
    }

    // Sort by index to guarantee input ordering, then extract vectors.
    const sorted = [...payload.data].sort((a, b) => a.index - b.index);
    const vectors = sorted.map((item) => item.embedding);

    return { vectors, responseModel: payload.model };
  }

  /**
   * Map a failed HTTP response to an EmbeddingProviderError.
   */
  private async mapErrorResponse(response: Response): Promise<EmbeddingProviderError> {
    let detail = '';
    try {
      const text = await response.text();
      detail = this.redactSecrets(text);
    } catch {
      // Ignore body read failures.
    }

    const status = response.status;

    if (status === 401 || status === 403) {
      return new EmbeddingProviderError(
        VdbErrorCode.EMBEDDING_PROVIDER_ERROR,
        `OpenRouter authentication failed (HTTP ${status}). Check the API key.`,
        status
      );
    }

    if (status === 402) {
      return new EmbeddingProviderError(
        VdbErrorCode.EMBEDDING_PROVIDER_ERROR,
        `OpenRouter reported insufficient credits (HTTP ${status}).`,
        status
      );
    }

    if (status === 429) {
      return new EmbeddingProviderError(
        VdbErrorCode.EMBEDDING_RATE_LIMITED,
        `OpenRouter rate limit exceeded (HTTP ${status}).`,
        status
      );
    }

    if (status === 404) {
      return new EmbeddingProviderError(
        VdbErrorCode.EMBEDDING_MODEL_UNAVAILABLE,
        `OpenRouter model not found (HTTP ${status}).`,
        status
      );
    }

    return new EmbeddingProviderError(
      VdbErrorCode.EMBEDDING_PROVIDER_ERROR,
      `OpenRouter request failed (HTTP ${status})${detail ? `: ${detail}` : ''}.`,
      status
    );
  }

  /**
   * Parse a Retry-After header into milliseconds.
   * Supports both delta-seconds and HTTP-date formats.
   */
  private parseRetryAfter(response: Response): number | undefined {
    const header = response.headers.get('retry-after');
    if (!header) return undefined;

    const seconds = Number(header);
    if (!Number.isNaN(seconds)) {
      return Math.max(0, seconds * 1000);
    }

    const dateMs = Date.parse(header);
    if (!Number.isNaN(dateMs)) {
      return Math.max(0, dateMs - Date.now());
    }

    return undefined;
  }

  /**
   * Compute exponential backoff for a given attempt.
   */
  private backoffMs(attempt: number): number {
    return this.initialBackoffMs * Math.pow(2, attempt);
  }

  /**
   * Redact obvious secrets (bearer tokens, api keys) from logged text.
   */
  private redactSecrets(text: string): string {
    if (this.apiKey && text.includes(this.apiKey)) {
      text = text.split(this.apiKey).join('***');
    }
    return text
      .replace(/(Bearer\s+)[A-Za-z0-9._-]+/gi, '$1***')
      .replace(/(sk-[A-Za-z0-9._-]{4})[A-Za-z0-9._-]+/g, '$1***');
  }
}

/**
 * Create an OpenRouterEmbeddingProvider from a resolved vdb config.
 *
 * Reads the embedding API key from config first, falling back to the
 * OPENROUTER_API_KEY environment variable, and honours optional routing
 * settings from VDB_OPENROUTER_* environment variables.
 */
export function createOpenRouterEmbeddingProvider(
  config: VdbResolvedConfig,
  overrides: Partial<OpenRouterEmbeddingProviderOptions> = {}
): OpenRouterEmbeddingProvider {
  const providerOrderEnv = process.env.VDB_OPENROUTER_PROVIDER_ORDER;
  const allowFallbacksEnv = process.env.VDB_OPENROUTER_ALLOW_FALLBACKS;

  return new OpenRouterEmbeddingProvider({
    apiKey: config.embedding.apiKey || process.env.OPENROUTER_API_KEY,
    model: config.embedding.model,
    baseUrl: config.embedding.baseUrl || process.env.VDB_OPENROUTER_BASE_URL,
    dimensions: config.embedding.dimensions,
    providerOrder: providerOrderEnv
      ? providerOrderEnv.split(',').map((s) => s.trim()).filter(Boolean)
      : undefined,
    allowFallbacks: allowFallbacksEnv ? allowFallbacksEnv === 'true' : undefined,
    ...overrides,
  });
}
