import { describe, expect, it, vi } from 'vitest';
import { sdlcGraphAnswerProvider } from '../../src/SdlcGraphAnswerProvider.mjs';

const contextResult = (overrides: Record<string, unknown> = {}) => ({ anchor: 'work', records: [{ logicalId: 'work', logicalType: 'work-item', title: 'Work item', summary: 'A bounded work-item summary.', includedBecause: 'anchor' }, { logicalId: 'req', logicalType: 'requirement', title: 'Requirement', summary: 'A bounded requirement summary.', includedBecause: 'path:r1:addresses' }], paths: [{ nodes: ['work', 'req'], steps: [{ relationshipId: 'r1', predicate: 'addresses' }] }], warnings: [], truncated: [], bounds: { maxDepth: 2, maxNodes: 50, maxPaths: 50 }, ...overrides });

describe('SDLC U3 bounded graph-answer provider', () => {
  it('returns cited answered facts with explicit non-authority metadata', async () => {
    const result = await sdlcGraphAnswerProvider.answer({ anchor: 'work', predicates: ['addresses'], maxDepth: 2 }, { namespace: 'team', currentContext: { get: async () => contextResult() } });
    expect(result).toMatchObject({ state: 'answered', authority: { isHumanDecision: false, isApproval: false, isReadinessOverride: false, isAcceptance: false }, sources: expect.arrayContaining([expect.objectContaining({ logicalId: 'req' })]) });
    expect(result.sources).toEqual(expect.arrayContaining([expect.objectContaining({ logicalId: 'req', summary: { title: 'Requirement', text: 'A bounded requirement summary.' } })]));
    expect(result.paths[0].nodes).toEqual(['work', 'req']);
  });

  it('returns null for missing display fields and deterministically bounds long summary text', async () => {
    const longTitle = 'T'.repeat(205);
    const longSummary = 'S'.repeat(505);
    const result = await sdlcGraphAnswerProvider.answer({ anchor: 'work' }, { namespace: 'team', currentContext: { get: async () => contextResult({ records: [{ logicalId: 'work', logicalType: 'work-item', title: longTitle, summary: longSummary, includedBecause: 'anchor' }, { logicalId: 'req', logicalType: 'requirement', includedBecause: 'path:r1:addresses' }] }) } });
    const work = result.sources.find((source) => source.logicalId === 'work');
    const req = result.sources.find((source) => source.logicalId === 'req');
    expect(work.summary).toEqual({ title: `${'T'.repeat(199)}…`, text: `${'S'.repeat(499)}…` });
    expect(req.summary).toEqual({ title: null, text: null });
    expect(work).not.toHaveProperty('content');
    expect(work).not.toHaveProperty('payload');
  });

  it('fails closed for cross-namespace scope, invalid bounds, and unavailable context', async () => {
    await expect(sdlcGraphAnswerProvider.answer({ anchor: 'work', namespace: 'other' }, { namespace: 'team', currentContext: { get: vi.fn() } })).resolves.toMatchObject({ state: 'unavailable', provenance: { warnings: ['QUERY_NAMESPACE_NOT_AUTHORIZED'] } });
    await expect(sdlcGraphAnswerProvider.answer({ anchor: 'work', maxDepth: 9 }, { namespace: 'team', currentContext: { get: vi.fn() } })).resolves.toMatchObject({ state: 'unavailable', provenance: { warnings: ['QUERY_BOUNDS_INVALID'] } });
    await expect(sdlcGraphAnswerProvider.answer({ anchor: 'work' }, { namespace: 'team' })).resolves.toMatchObject({ state: 'unavailable', provenance: { warnings: ['GRAPH_CONTEXT_UNAVAILABLE'] } });
  });

  it('reports partial bounded results and unavailable anchors deterministically', async () => {
    const partial = await sdlcGraphAnswerProvider.answer({ anchor: 'work' }, { namespace: 'team', currentContext: { get: async () => contextResult({ warnings: [{ code: 'TRAVERSAL_TRUNCATED' }], truncated: ['nodes'] }) } });
    expect(partial).toMatchObject({ state: 'partial', omitted: [{ reason: 'BOUND_NODES' }] });
    const unavailable = await sdlcGraphAnswerProvider.answer({ anchor: 'missing' }, { namespace: 'team', currentContext: { get: async () => contextResult({ anchor: 'missing', records: [], warnings: [{ code: 'ANCHOR_NOT_FOUND' }] }) } });
    expect(unavailable).toMatchObject({ state: 'unavailable', provenance: { warnings: ['ANCHOR_NOT_FOUND'] } });
  });
});