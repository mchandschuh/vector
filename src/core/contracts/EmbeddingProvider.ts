/**
 * Information about an embedding model.
 */
export interface EmbeddingModelInfo {
  /** Provider name (e.g., 'openrouter', 'openai', 'cohere') */
  provider: string;
  /** Model identifier (e.g., 'openai/text-embedding-3-small') */
  model: string;
  /** Number of dimensions in the embedding vector */
  dimensions?: number;
  /** Whether the model supports batch embedding */
  supportsBatch: boolean;
  /** Maximum input tokens */
  maxInputTokens?: number;
}

/**
 * Request for generating a single embedding.
 */
export interface EmbeddingRequest {
  /** Model identifier */
  model: string;
  /** Text to embed */
  input: string;
}

/**
 * Result of generating a single embedding.
 */
export interface EmbeddingResult {
  /** The embedding vector */
  vector: number[];
  /** Provider that generated the embedding */
  provider: string;
  /** Model used to generate the embedding */
  model: string;
  /** Number of dimensions in the vector */
  dimensions: number;
  /** When the embedding was generated */
  embeddedAt: string;
}

/**
 * Request for generating multiple embeddings in a batch.
 */
export interface EmbeddingBatchRequest {
  /** Model identifier */
  model: string;
  /** Array of texts to embed */
  input: string[];
}

/**
 * Result of generating multiple embeddings in a batch.
 */
export interface EmbeddingBatchResult {
  /** Array of embedding vectors */
  vectors: number[][];
  /** Provider that generated the embeddings */
  provider: string;
  /** Model used to generate the embeddings */
  model: string;
  /** Number of dimensions in each vector */
  dimensions: number;
  /** When the embeddings were generated */
  embeddedAt: string;
}

/**
 * Embedding provider for generating text embeddings.
 * Supports various embedding models through different providers.
 */
export interface EmbeddingProvider {
  /**
   * Name of the embedding provider.
   */
  readonly providerName: string;

  /**
   * Get information about the embedding model.
   * @returns Model information including dimensions and capabilities
   */
  modelInfo(): Promise<EmbeddingModelInfo>;

  /**
   * Generate an embedding for a single text.
   * @param request Embedding request with model and text
   * @returns Embedding result with vector and metadata
   */
  embed(request: EmbeddingRequest): Promise<EmbeddingResult>;

  /**
   * Generate embeddings for multiple texts in a batch.
   * @param request Batch embedding request with model and texts
   * @returns Batch embedding result with vectors and metadata
   */
  embedBatch?(request: EmbeddingBatchRequest): Promise<EmbeddingBatchResult>;
}