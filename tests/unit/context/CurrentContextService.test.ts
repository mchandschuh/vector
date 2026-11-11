import { describe, expect, it } from 'vitest';
import { CurrentContextService } from '../../../src/core/context/CurrentContextService.js';

describe('CurrentContextService', () => {
  it('returns current records, direct records, paths, bounds, warnings, and inclusion reasons without a write seam', async () => {
    const service = new CurrentContextService({ listRecords: async () => [{ logicalId: 'file', logicalType: 'code-artifact', title: 'Checkout implementation', summary: 'Current implementation summary.' }, { logicalId: 'req', logicalType: 'requirement', title: 'Checkout requirement', summary: 'Current requirement summary.' }, { logicalId: 'test', logicalType: 'test-case' }], listEdges: async () => [{ relationshipId: 'r1', predicate: 'implements', inversePredicate: 'implementedBy', source: 'file', target: 'req' }, { relationshipId: 'r2', predicate: 'validates', source: 'test', target: 'req' }] });
    const result = await service.get('team', { anchor: 'file', allowedPredicates: ['implements', 'validates'], maxDepth: 1 });
    expect(result).toMatchObject({ anchor: 'file', bounds: { maxDepth: 1 }, warnings: [{ code: 'TRAVERSAL_TRUNCATED' }] });
    expect(result.directRecords).toEqual([expect.objectContaining({ logicalId: 'req', logicalType: 'requirement', includedBecause: 'path:r1:implements' })]);
    expect(result.records).toEqual(expect.arrayContaining([expect.objectContaining({ logicalId: 'file', title: 'Checkout implementation', summary: 'Current implementation summary.', includedBecause: 'anchor' })]));
    expect(result.paths[0].steps[0]).toMatchObject({ predicate: 'implements' });
  });
  it('warns when the anchor is not a current record', async () => {
    const result = await new CurrentContextService({ listRecords: async () => [], listEdges: async () => [] }).get('team', { anchor: 'missing', allowedPredicates: [] });
    expect(result.warnings).toEqual([expect.objectContaining({ code: 'ANCHOR_NOT_FOUND' })]);
  });
  it('includes deterministic semantic seeds as additional bounded anchors without changing primary-anchor reasons', async () => {
    const service = new CurrentContextService({ listRecords: async () => [{ logicalId: 'task', logicalType: 'work-item' }, { logicalId: 'semantic-a', logicalType: 'decision' }, { logicalId: 'semantic-b', logicalType: 'decision' }, { logicalId: 'requirement', logicalType: 'requirement' }], listEdges: async () => [{ relationshipId: 'r1', predicate: 'constrains', source: 'semantic-a', target: 'requirement' }] });
    const request = { anchor: 'task', semanticSeeds: [{ logicalId: 'semantic-b', similarity: 0.7 }, { logicalId: 'semantic-a', similarity: 0.9 }, { logicalId: 'semantic-a', similarity: 0.1 }], allowedPredicates: ['constrains'], maxDepth: 1, maxNodes: 4, maxPaths: 2 };
    const result = await service.get('team', request);
    const reversed = await service.get('team', { ...request, semanticSeeds: [...request.semanticSeeds].reverse() });
    expect(result.records).toEqual(expect.arrayContaining([
      expect.objectContaining({ logicalId: 'task', includedBecause: 'anchor' }),
      expect.objectContaining({ logicalId: 'semantic-a', includedBecause: 'semantic-only, similarity 0.90' }),
      expect.objectContaining({ logicalId: 'semantic-b', includedBecause: 'semantic-only, similarity 0.70' }),
      expect.objectContaining({ logicalId: 'requirement', includedBecause: 'path:r1:constrains' }),
    ]));
    expect(result.bounds).toEqual({ maxDepth: 1, maxNodes: 4, maxPaths: 2 });
    expect(reversed).toEqual(result);
  });
  it('consults the Phase 04 policy and never discloses a denied high-similarity foreign seed', async () => {
    const calls: unknown[] = [];
    const service = new CurrentContextService({ listRecords: async () => [{ logicalId: 'task', logicalType: 'work-item' }, { logicalId: 'secret', logicalType: 'decision' }], listEdges: async () => [] }, { canCreate: async () => ({ allowed: false }), canTraverse: async (input) => { calls.push(input); return { allowed: false, reasonCode: 'DENIED' }; } });
    const result = await service.get('team', { anchor: 'task', semanticSeeds: [{ logicalId: 'secret', namespace: 'other', similarity: 0.99 }], allowedPredicates: [] });
    expect(calls).toEqual([{ requestingNamespace: 'team', target: { namespace: 'other', logicalId: 'secret' } }]);
    expect(result.records).toEqual([expect.objectContaining({ logicalId: 'task' })]);
  });
});