import { describe, expect, it } from 'vitest';
import { traverseGraph } from '../../../src/core/traversal/GraphTraversalService.js';
import gold from '../../fixtures/graph/gold-topology.json';

const edges = [{ relationshipId: 'r1', predicate: 'covers', inversePredicate: 'coveredBy', source: 'code', target: 'item' }, { relationshipId: 'r2', predicate: 'linksTo', source: 'item', target: 'group' }, { relationshipId: 'r3', predicate: 'other', source: 'code', target: 'ignored' }, { relationshipId: 'r4', predicate: 'linksTo', source: 'group', target: 'code' }];
describe('traverseGraph', () => {
  it('filters predicates, presents inverse labels, deduplicates logical nodes, and prevents cycles', () => { const result = traverseGraph({ anchor: 'item', edges, allowedPredicates: ['covers', 'linksTo'], maxDepth: 3 }); expect(result.nodes).toEqual(['code', 'group', 'item']); expect(result.paths[0].steps[0]).toMatchObject({ predicate: 'coveredBy', direction: 'incoming' }); expect(result.paths.every((path) => new Set(path.nodes).size === path.nodes.length)).toBe(true); });
  it('returns explicit truncation metadata for every configured bound', () => {
    expect(traverseGraph({ anchor: 'code', edges, allowedPredicates: ['covers', 'linksTo'], maxDepth: 1, maxNodes: 2, maxPaths: 10 }).truncated).toEqual(expect.arrayContaining(['depth', 'nodes']));
    expect(traverseGraph({ anchor: 'item', edges, allowedPredicates: ['covers', 'linksTo'], maxDepth: 3, maxNodes: 10, maxPaths: 1 }).truncated).toContain('paths');
  });
  it('starts deterministic bounded traversal from the primary and additional anchors', () => {
    const result = traverseGraph({ anchor: 'item', additionalAnchors: ['group', 'code', 'extra', 'group'], edges, allowedPredicates: ['covers', 'linksTo'], maxDepth: 1, maxNodes: 3, maxPaths: 10 });
    expect(result.nodes).toEqual(['code', 'group', 'item']);
    expect(result.paths.every((path) => path.steps.length <= 1)).toBe(true);
    expect(result.truncated).toContain('nodes');
  });
  it('uses the gold fixture without expanding a generic unrelated edge outside its allow-list', () => {
    const result = traverseGraph({
      anchor: 'gold_group_resilient_checkout',
      edges: gold.relationships.map((edge, index) => ({ relationshipId: `gold_${index}`, predicate: edge.predicate, source: edge.from, target: edge.to })),
      allowedPredicates: ['holds', 'limits'], maxDepth: 3,
    });
    expect(result.nodes).toEqual(expect.arrayContaining(['gold_group_resilient_checkout', 'gold_item_retry_payment_v2', 'gold_rule_idempotency']));
    expect(result.nodes).not.toContain('gold_generic_unrelated');
  });
});