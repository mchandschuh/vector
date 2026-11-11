import { describe, expect, it, vi } from 'vitest';
import { PostgresSearchProvider } from '../../../src/core/search/PostgresSearchProvider.js';
import type { StorageProvider } from '../../../src/core/contracts/StorageProvider.js';
import type { EmbeddingProvider } from '../../../src/core/contracts/EmbeddingProvider.js';

function storageWithRows(rows: unknown[][]): StorageProvider {
  const query = vi.fn().mockImplementation(async () => rows.shift() ?? []);
  return { query } as unknown as StorageProvider;
}

describe('PostgresSearchProvider', () => {
  it('applies tag-any and tag-all filters to vector search', async () => {
    const storage = storageWithRows([[]]);
    const provider = new PostgresSearchProvider(storage, {
      modelInfo: vi.fn().mockResolvedValue({ model: 'test-model' }),
      embed: vi.fn().mockResolvedValue({ vector: [1, 0] }),
    } as unknown as EmbeddingProvider);

    await provider.vectorSearch({ query: 'semantic', namespace: 'scope', tagsAny: ['semantic'], tagsAll: ['reviewed', 'public'] });

    const [sql, params] = vi.mocked(storage.query).mock.calls[0];
    expect(sql).toContain('tags && $3::text[]');
    expect(sql).toContain('tags @> $4::text[]');
    expect(params).toEqual(['[1,0]', 'scope', ['semantic'], ['reviewed', 'public']]);
    expect(sql).toContain('COALESCE(embedding, prior_embedding)');
  });

  it('preserves namespace identity when hybrid fuses duplicate logical IDs', async () => {
    const storage = storageWithRows([[
      { record_id: 'rec-a', logical_id: 'same', namespace: 'a', logical_type: 'decision', title: 'A', summary: null },
    ], [
      { record_id: 'rec-b', logical_id: 'same', namespace: 'b', logical_type: 'decision', title: 'B', summary: null },
    ]]);
    const provider = new PostgresSearchProvider(storage);
    vi.spyOn(provider, 'vectorSearch').mockResolvedValue([
      { recordId: 'rec-a', logicalId: 'same', namespace: 'a', logicalType: 'decision', title: 'A', summary: null, score: 0.9 },
    ]);
    vi.spyOn(provider, 'keywordSearch').mockResolvedValue([
      { recordId: 'rec-b', logicalId: 'same', namespace: 'b', logicalType: 'decision', title: 'B', summary: null, rank: 1, score: 0.8 },
    ]);

    const hits = await provider.hybridSearch({ query: 'same', limit: 2 });

    expect(hits.map((hit) => hit.namespace).sort()).toEqual(['a', 'b']);
    expect(vi.mocked(storage.query).mock.calls).toEqual(expect.arrayContaining([
      [expect.stringContaining('namespace = $2'), ['same', 'a']],
      [expect.stringContaining('namespace = $2'), ['same', 'b']],
    ]));
  });
});