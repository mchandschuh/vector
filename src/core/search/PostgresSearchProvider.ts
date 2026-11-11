/**
 * PostgreSQL Search Provider
 *
 * Implements vector, keyword, and hybrid search using PostgreSQL.
 * Uses pgvector for similarity search and PostgreSQL full-text search.
 */

import type { StorageProvider } from '../contracts/StorageProvider.js';
import type { EmbeddingProvider } from '../contracts/EmbeddingProvider.js';
import type {
  SearchProvider,
  VectorSearchInput,
  VectorSearchHit,
  KeywordSearchInput,
  KeywordSearchHit,
  HybridSearchInput,
  HybridSearchHit,
} from '../contracts/SearchProvider.js';

/**
 * Search provider using PostgreSQL.
 */
export class PostgresSearchProvider implements SearchProvider {
  constructor(
    private readonly storage: StorageProvider,
    private readonly embeddings?: EmbeddingProvider
  ) {}

  async vectorSearch(input: VectorSearchInput): Promise<VectorSearchHit[]> {
    const limit = input.limit || 10;
    const vectorExpression = input.vectorSource === 'current'
      ? 'embedding'
      : input.vectorSource === 'prior'
        ? 'prior_embedding'
        : 'COALESCE(embedding, prior_embedding)';

    // Generate embedding from query text
    let queryVector: number[];
    if (typeof input.query === 'string') {
      if (!this.embeddings) {
        throw new Error('Embeddings provider required for vector search');
      }
      const info = await this.embeddings.modelInfo();
      const result = await this.embeddings.embed({ model: info.model, input: input.query });
      queryVector = result.vector;
    } else {
      queryVector = input.query;
    }

    // Build query dynamically based on filters
    const conditions: string[] = [
      'is_current = true',
      "status = 'active'",
      `${vectorExpression} IS NOT NULL`,
    ];
    if (!input.includeSystem) conditions.push("record_kind <> 'system'");
    if (input.onlySystem) conditions.push("record_kind = 'system'");
    const params: unknown[] = [queryVector];
    let paramIndex = 2;

    if (input.namespace) {
      conditions.push(`namespace = $${paramIndex}`);
      params.push(input.namespace);
      paramIndex++;
    }

    if (input.logicalTypes?.length) {
      conditions.push(`logical_type = ANY($${paramIndex}::text[])`);
      params.push(input.logicalTypes);
      paramIndex++;
    }

    if (input.tagsAny?.length) {
      conditions.push(`tags && $${paramIndex}::text[]`);
      params.push(input.tagsAny);
      paramIndex++;
    }

    if (input.tagsAll?.length) {
      conditions.push(`tags @> $${paramIndex}::text[]`);
      params.push(input.tagsAll);
      paramIndex++;
    }

    // Convert vector to pgvector format - pgvector expects array literal format
    const vectorString = '[' + queryVector.join(',') + ']';

    const sql = `
      SELECT 
        record_id as "recordId",
        logical_id as "logicalId",
        namespace,
        logical_type as "logicalType",
        COALESCE(title, '') as title,
        summary,
        1 - (${vectorExpression} <=> $1::vector) as score
      FROM record_versions
      WHERE ${conditions.join(' AND ')}
      ORDER BY ${vectorExpression} <=> $1::vector
      LIMIT ${limit}
    `;

    // Use the string format for the vector parameter
    const results = await this.storage.query<{
      recordId: string;
      logicalId: string;
      namespace: string;
      logicalType: string;
      title: string;
      summary: string | null;
      score: number;
    }>(sql, [vectorString, ...params.slice(1)]);

    return results.map((r) => ({
      recordId: r.recordId,
      logicalId: r.logicalId,
      namespace: r.namespace,
      logicalType: r.logicalType,
      title: r.title,
      summary: r.summary,
      score: r.score,
    }));
  }

  async keywordSearch(input: KeywordSearchInput): Promise<KeywordSearchHit[]> {
    const limit = input.limit || 10;

    // Build query dynamically based on filters
    const conditions: string[] = [
      'is_current = true',
      "status = 'active'",
      'search_tsv @@ plainto_tsquery($1)',
    ];
    if (!input.includeSystem) conditions.push("record_kind <> 'system'");
    const params: unknown[] = [input.query];
    let paramIndex = 2;

    if (input.namespace) {
      conditions.push(`namespace = $${paramIndex}`);
      params.push(input.namespace);
      paramIndex++;
    }

    if (input.logicalTypes?.length) {
      conditions.push(`logical_type = ANY($${paramIndex}::text[])`);
      params.push(input.logicalTypes);
      paramIndex++;
    }

    if (input.tagsAny?.length) {
      conditions.push(`tags && $${paramIndex}::text[]`);
      params.push(input.tagsAny);
      paramIndex++;
    }

    if (input.tagsAll?.length) {
      conditions.push(`tags @> $${paramIndex}::text[]`);
      params.push(input.tagsAll);
      paramIndex++;
    }

    const sql = `
      SELECT 
        record_id as "recordId",
        logical_id as "logicalId",
        namespace,
        logical_type as "logicalType",
        COALESCE(title, '') as title,
        summary,
        ts_rank(search_tsv, plainto_tsquery($1)) as rank,
        ts_rank(search_tsv, plainto_tsquery($1)) as score
      FROM record_versions
      WHERE ${conditions.join(' AND ')}
      ORDER BY ts_rank(search_tsv, plainto_tsquery($1)) DESC
      LIMIT ${limit}
    `;

    const results = await this.storage.query<{
      recordId: string;
      logicalId: string;
      namespace: string;
      logicalType: string;
      title: string;
      summary: string | null;
      rank: number;
      score: number;
    }>(sql, params);

    return results.map((r) => ({
      recordId: r.recordId,
      logicalId: r.logicalId,
      namespace: r.namespace,
      logicalType: r.logicalType,
      title: r.title,
      summary: r.summary,
      rank: r.rank,
      score: r.score,
    }));
  }

  async hybridSearch(input: HybridSearchInput): Promise<HybridSearchHit[]> {
    const limit = input.limit || 10;
    const vectorWeight = input.vectorWeight ?? 0.5;
    const keywordWeight = input.keywordWeight ?? 0.5;

    // Get vector search results
    const vectorHits = await this.vectorSearch({
      query: input.query,
      namespace: input.namespace,
      logicalTypes: input.logicalTypes,
      tagsAny: input.tagsAny,
      tagsAll: input.tagsAll,
      filters: input.filters,
      limit: limit * 2, // Get more for fusion
      includeDeleted: input.includeDeleted,
      includeSystem: input.includeSystem,
    });

    // Get keyword search results
    const keywordHits = await this.keywordSearch({
      query: input.query,
      namespace: input.namespace,
      logicalTypes: input.logicalTypes,
      tagsAny: input.tagsAny,
      tagsAll: input.tagsAll,
      filters: input.filters,
      limit: limit * 2,
      includeDeleted: input.includeDeleted,
      includeSystem: input.includeSystem,
    });

    // RRF fusion
    const scoreMap = new Map<string, {
      logicalId: string;
      namespace: string;
      vectorScore: number;
      keywordScore: number;
    }>();

    // Add vector scores
    vectorHits.forEach((h, i) => {
      const key = `${h.namespace}\u0000${h.logicalId}`;
      scoreMap.set(key, {
        logicalId: h.logicalId,
        namespace: h.namespace,
        vectorScore: 1 / (i + 60),
        keywordScore: 0,
      });
    });

    // Add keyword scores
    keywordHits.forEach((h, i) => {
      const key = `${h.namespace}\u0000${h.logicalId}`;
      const existing = scoreMap.get(key);
      if (existing) {
        existing.keywordScore = 1 / (i + 60);
      } else {
        scoreMap.set(key, {
          logicalId: h.logicalId,
          namespace: h.namespace,
          vectorScore: 0,
          keywordScore: 1 / (i + 60),
        });
      }
    });

    // Calculate combined scores
    const combined = Array.from(scoreMap.values()).map((scores) => ({
      logicalId: scores.logicalId,
      namespace: scores.namespace,
      score: vectorWeight * scores.vectorScore + keywordWeight * scores.keywordScore,
      vectorScore: scores.vectorScore,
      keywordScore: scores.keywordScore,
    }));

    // Sort by combined score
    combined.sort((a, b) => b.score - a.score);

    // Get full record details for top results
    const topResults = combined.slice(0, limit);
    const hits: HybridSearchHit[] = [];

    for (const result of topResults) {
      // Get record details
      const records = await this.storage.query<{
        record_id: string;
        logical_id: string;
        namespace: string;
        logical_type: string;
        title: string;
        summary: string | null;
      }>(
        `SELECT record_id, logical_id, namespace, logical_type, 
                COALESCE(title, '') as title, summary
         FROM record_versions 
         WHERE logical_id = $1
           AND namespace = $2
           AND is_current = true
           AND status = 'active'`,
        [result.logicalId, result.namespace]
      );

      if (records.length > 0) {
        const r = records[0];
        hits.push({
          recordId: r.record_id,
          logicalId: r.logical_id,
          namespace: r.namespace,
          logicalType: r.logical_type,
          title: r.title,
          summary: r.summary,
          score: result.score,
          vectorScore: result.vectorScore,
          keywordScore: result.keywordScore,
        });
      }
    }

    return hits;
  }
}