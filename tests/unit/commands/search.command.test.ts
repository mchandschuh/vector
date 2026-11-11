/**
 * Unit tests for the search command module.
 */

import { describe, it, expect, vi } from 'vitest';
import { searchCommand } from '../../../src/commands/search.command.js';
import type { VdbCommandContext } from '../../../src/core/contracts/VdbCommandContext.js';
import type { SearchProvider, VectorSearchHit, KeywordSearchHit } from '../../../src/core/contracts/SearchProvider.js';
import type { EmbeddingProvider } from '../../../src/core/contracts/EmbeddingProvider.js';

function makeContext(search: SearchProvider, embeddings: EmbeddingProvider): VdbCommandContext {
  return {
    config: { database: { database: 'vdb_test' } },
    namespace: 'default',
    dryRun: false,
    storage: {},
    search,
    embeddings,
    formatter: { format: vi.fn(), formatError: vi.fn() },
    errors: { map: vi.fn() },
    clock: { now: () => new Date().toISOString() },
    ids: { generate: () => 'rec_test', generateRecordId: () => 'rec_test', generateLogicalId: () => 'log_test', generateRelationshipId: () => 'rel_test', generateNamespaceId: () => 'ns_test' },
    records: { list: vi.fn() },
    jsonMode: false,
    registry: { get: vi.fn(), has: vi.fn(), register: vi.fn(), getAll: vi.fn(), getNames: vi.fn() },
    cwd: '/tmp',
  } as unknown as VdbCommandContext;
}

describe('searchCommand', () => {
  it('parses the query argument', () => {
    const input = searchCommand.parse({
      query: 'test query',
    }, {} as VdbCommandContext);

    expect(input.query).toBe('test query');
    expect(input.namespace).toBeUndefined();
    expect(input.mode).toBe('vector');
  });

  it('parses namespace when provided', () => {
    const input = searchCommand.parse({
      query: 'test query',
      namespace: 'myns',
    }, {} as VdbCommandContext);

    expect(input.namespace).toBe('myns');
  });

  it('parses all options', () => {
    const input = searchCommand.parse({
      query: 'test query',
      namespace: 'myns',
      type: 'decision',
      tagsAny: ['urgent', 'work'],
      tagsAll: ['reviewed'],
      limit: 50,
      keyword: true,
    }, {} as VdbCommandContext);

    expect(input.query).toBe('test query');
    expect(input.namespace).toBe('myns');
    expect(input.logicalType).toBe('decision');
    expect(input.tagsAny).toEqual(['urgent', 'work']);
    expect(input.tagsAll).toEqual(['reviewed']);
    expect(input.limit).toBe(50);
    expect(input.mode).toBe('keyword');
  });

  it('parses hybrid mode', () => {
    const input = searchCommand.parse({
      query: 'test query',
      namespace: 'myns',
      hybrid: true,
    }, {} as VdbCommandContext);

    expect(input.mode).toBe('hybrid');
  });

  it('passes an explicit migration vector source through vector search only', async () => {
    const input = searchCommand.parse({ query: 'test query', 'vector-source': 'prior' }, {} as VdbCommandContext);
    expect(input).toMatchObject({ mode: 'vector', vectorSource: 'prior' });
    const search = { vectorSearch: vi.fn().mockResolvedValue([]) } as unknown as SearchProvider;
    await searchCommand.run(input, makeContext(search, {} as EmbeddingProvider));
    expect(search.vectorSearch).toHaveBeenCalledWith(expect.objectContaining({ vectorSource: 'prior' }));
  });

  it('rejects unknown normalized input fields before execution', () => {
    try {
      searchCommand.parse({ query: 'test query', unrecognizedFilter: 'unsafe' }, {} as VdbCommandContext);
      throw new Error('Expected search input validation to fail.');
    } catch (error) {
      expect(error).toMatchObject({ code: 'COMMAND_SCHEMA_VALIDATION_FAILED', details: { command: 'search' } });
    }
  });

  it('accepts yargs global and option aliases without exposing them in normalized input', () => {
    const input = searchCommand.parse({ query: 'test query', namespace: 'myns', n: 'myns', tagsAny: ['tag'], 'tags-any': ['tag'], limit: 10, l: 10, verbose: false, V: false }, {} as VdbCommandContext);
    expect(input).toMatchObject({ query: 'test query', namespace: 'myns', tagsAny: ['tag'], limit: 10, mode: 'vector' });
  });

  it('run in dry-run mode returns empty', async () => {
    const context = makeContext({} as SearchProvider, {} as EmbeddingProvider);
    context.dryRun = true;

    const input = { query: 'test', namespace: 'myns', mode: 'vector' as const };

    const result = await searchCommand.run(input, context);

    expect(result.hits).toEqual([]);
    expect(result.total).toBe(0);
  });

  it('run vector search calls search provider', async () => {
    const mockHits: VectorSearchHit[] = [
      { recordId: 'rec_1', logicalId: 'log_1', namespace: 'myns', logicalType: 'decision', title: 'Result 1', summary: null, score: 0.9 },
    ];

    const mockSearch = {
      vectorSearch: vi.fn().mockResolvedValue(mockHits),
    } as unknown as SearchProvider;

    const mockEmbeddings = {
      modelInfo: vi.fn().mockResolvedValue({ model: 'test-model' }),
      embed: vi.fn().mockResolvedValue({ vector: [0.1, 0.2, 0.3] }),
    } as unknown as EmbeddingProvider;

    const context = makeContext(mockSearch, mockEmbeddings);
    const input = { query: 'test query', namespace: 'myns', mode: 'vector' as const };

    const result = await searchCommand.run(input, context);

    expect(mockSearch.vectorSearch).toHaveBeenCalled();
    expect(result.hits).toHaveLength(1);
    expect(result.hits[0].title).toBe('Result 1');
    expect(result.mode).toBe('vector');
  });

  it('run keyword search', async () => {
    const mockHits: KeywordSearchHit[] = [
      { recordId: 'rec_1', logicalId: 'log_1', namespace: 'myns', logicalType: 'decision', title: 'Result 1', summary: null, rank: 1, score: 0.8 },
    ];

    const mockSearch = {
      keywordSearch: vi.fn().mockResolvedValue(mockHits),
    } as unknown as SearchProvider;

    const context = makeContext(mockSearch, {} as EmbeddingProvider);
    const input = { query: 'test query', namespace: 'myns', mode: 'keyword' as const };

    const result = await searchCommand.run(input, context);

    expect(mockSearch.keywordSearch).toHaveBeenCalled();
    expect(result.hits).toHaveLength(1);
    expect(result.mode).toBe('keyword');
    expect(mockSearch.keywordSearch).toHaveBeenCalledWith(expect.objectContaining({
      tagsAny: undefined,
      tagsAll: undefined,
    }));
  });
});