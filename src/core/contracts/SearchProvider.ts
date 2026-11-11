/**
 * Input for vector similarity search.
 */
export interface VectorSearchInput {
  /** The query text (will be embedded by provider) or pre-computed vector */
  query: number[] | string;
  /** Namespace to search within */
  namespace?: string;
  /** Filter by logical types */
  logicalTypes?: string[];
  /** Filter by tags (any match) */
  tagsAny?: string[];
  /** Filter by tags (all match) */
  tagsAll?: string[];
  /** Additional JSONB filters */
  filters?: Array<{
    path: string;
    op: 'eq' | 'ne' | 'gt' | 'gte' | 'lt' | 'lte' | 'contains' | 'exists';
    value: unknown;
  }>;
  /** Maximum number of results */
  limit?: number;
  /** Include deleted records */
  includeDeleted?: boolean;
  /** Include system records */
  includeSystem?: boolean;
  /** Only return system records */
  onlySystem?: boolean;
  /** `automatic` uses the replacement when available, otherwise retained prior vector. */
  vectorSource?: 'automatic' | 'current' | 'prior';
}

/**
 * A single vector search hit.
 */
export interface VectorSearchHit {
  recordId: string;
  logicalId: string;
  namespace: string;
  logicalType: string;
  title: string;
  summary: string | null;
  score: number;
  distance?: number;
}

/**
 * Input for keyword/full-text search.
 */
export interface KeywordSearchInput {
  /** The keyword query string */
  query: string;
  /** Namespace to search within */
  namespace?: string;
  /** Filter by logical types */
  logicalTypes?: string[];
  /** Filter by tags */
  tagsAny?: string[];
  /** Filter by tags (all match) */
  tagsAll?: string[];
  /** Additional JSONB filters */
  filters?: Array<{
    path: string;
    op: 'eq' | 'ne' | 'gt' | 'gte' | 'lt' | 'lte' | 'contains' | 'exists';
    value: unknown;
  }>;
  /** Maximum number of results */
  limit?: number;
  /** Include deleted records */
  includeDeleted?: boolean;
  /** Include system records */
  includeSystem?: boolean;
}

/**
 * A single keyword search hit.
 */
export interface KeywordSearchHit {
  recordId: string;
  logicalId: string;
  namespace: string;
  logicalType: string;
  title: string;
  summary: string | null;
  rank: number;
  score: number;
}

/**
 * Input for hybrid search (combining vector and keyword).
 */
export interface HybridSearchInput {
  /** The query string (will be embedded for vector search) */
  query: string;
  /** Namespace to search within */
  namespace?: string;
  /** Filter by logical types */
  logicalTypes?: string[];
  /** Filter by tags */
  tagsAny?: string[];
  /** Filter by tags (all match) */
  tagsAll?: string[];
  /** Additional JSONB filters */
  filters?: Array<{
    path: string;
    op: 'eq' | 'ne' | 'gt' | 'gte' | 'lt' | 'lte' | 'contains' | 'exists';
    value: unknown;
  }>;
  /** Maximum number of results */
  limit?: number;
  /** Include deleted records */
  includeDeleted?: boolean;
  /** Include system records */
  includeSystem?: boolean;
  /** Hybrid fusion method */
  fusion?: 'rrf' | 'weighted' | 'cross_encoder';
  /** Weight for vector results (0-1) */
  vectorWeight?: number;
  /** Weight for keyword results (0-1) */
  keywordWeight?: number;
}

/**
 * A single hybrid search hit.
 */
export interface HybridSearchHit {
  recordId: string;
  logicalId: string;
  namespace: string;
  logicalType: string;
  title: string;
  summary: string | null;
  score: number;
  vectorScore?: number;
  keywordScore?: number;
}

/**
 * Search provider for vector and keyword search operations.
 * Supports vector similarity search, keyword search, and hybrid search.
 */
export interface SearchProvider {
  /**
   * Perform vector similarity search.
   * @param input Vector search parameters
   * @returns Array of search hits sorted by relevance
   */
  vectorSearch(input: VectorSearchInput): Promise<VectorSearchHit[]>;

  /**
   * Perform keyword/full-text search.
   * @param input Keyword search parameters
   * @returns Array of search hits sorted by relevance
   */
  keywordSearch(input: KeywordSearchInput): Promise<KeywordSearchHit[]>;

  /**
   * Perform hybrid search combining vector and keyword results.
   * @param input Hybrid search parameters
   * @returns Array of search hits sorted by combined relevance
   */
  hybridSearch?(input: HybridSearchInput): Promise<HybridSearchHit[]>;
}