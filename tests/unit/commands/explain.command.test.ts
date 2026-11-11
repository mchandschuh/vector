import { describe, expect, it, vi } from 'vitest';
import { explainCommand } from '../../../src/commands/explain.command.js';
import type { VdbCommandContext } from '../../../src/core/contracts/VdbCommandContext.js';

function makeContext(): VdbCommandContext {
  return {
    namespace: 'project-alpha',
    records: { get: vi.fn().mockResolvedValue({ logicalId: 'log_source', namespace: 'project-alpha', logicalType: 'decision' }) },
    relationships: { listByRecord: vi.fn().mockResolvedValue([]) },
    search: { keywordSearch: vi.fn().mockResolvedValue([]) },
  } as unknown as VdbCommandContext;
}

describe('explain command', () => {
  it('does not search when no query is supplied and returns direct relationship context', async () => {
    const context = makeContext();
    const result = await explainCommand.run(explainCommand.parse({ 'logical-id': 'log_source' }), context);
    expect(context.search.keywordSearch).not.toHaveBeenCalled();
    expect(result).toMatchObject({ record: { logicalId: 'log_source' }, explanation: { evaluated: false, matched: false }, relationships: { logical: [], evidentiary: [], lineage: [] } });
  });

  it('uses a namespace-scoped keyword score only for the exact record hit', async () => {
    const context = makeContext();
    context.search.keywordSearch = vi.fn().mockResolvedValue([{ logicalId: 'log_other', score: 0.9 }, { logicalId: 'log_source', score: 0.42 }]);
    const result = await explainCommand.run(explainCommand.parse({ 'logical-id': 'log_source', forQuery: ' why pgvector ' }), context);
    expect(context.search.keywordSearch).toHaveBeenCalledWith({ query: 'why pgvector', namespace: 'project-alpha' });
    expect(result.explanation).toEqual({ query: 'why pgvector', searchMode: 'keyword', evaluated: true, score: 0.42, matched: true });
  });

  it('reports unmatched queries truthfully and preserves missing-record rejection', async () => {
    const context = makeContext();
    await expect(explainCommand.run({ logicalId: 'log_source', query: 'other', includeLineage: false }, context)).resolves.toMatchObject({ explanation: { evaluated: true, score: null, matched: false } });
    context.records.get = vi.fn().mockRejectedValue(new Error('Record not found: missing'));
    await expect(explainCommand.run({ logicalId: 'missing', includeLineage: false }, context)).rejects.toThrow('Record not found');
    expect(context.relationships.listByRecord).toHaveBeenCalledTimes(1);
  });
});