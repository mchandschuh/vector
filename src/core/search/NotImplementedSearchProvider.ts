/**
 * Placeholder SearchProvider.
 *
 * Search is implemented in a later milestone (vector/keyword/hybrid search).
 * Until then this provider satisfies the VdbCommandContext contract and throws
 * a clear, mapped error if any command attempts to use it.
 */

import type {
  SearchProvider,
  VectorSearchInput,
  VectorSearchHit,
  KeywordSearchInput,
  KeywordSearchHit,
  HybridSearchInput,
  HybridSearchHit,
} from '../contracts/SearchProvider.js';
import { VdbErrorCode } from '../contracts/ErrorMapper.js';

class NotImplementedError extends Error {
  readonly code = VdbErrorCode.SEARCH_ERROR;
  constructor() {
    super('Search is not implemented yet.');
    this.name = 'NotImplementedError';
  }
}

/**
 * SearchProvider that rejects all operations until search is implemented.
 */
export class NotImplementedSearchProvider implements SearchProvider {
  async vectorSearch(_input: VectorSearchInput): Promise<VectorSearchHit[]> {
    throw new NotImplementedError();
  }

  async keywordSearch(_input: KeywordSearchInput): Promise<KeywordSearchHit[]> {
    throw new NotImplementedError();
  }

  async hybridSearch(_input: HybridSearchInput): Promise<HybridSearchHit[]> {
    throw new NotImplementedError();
  }
}
