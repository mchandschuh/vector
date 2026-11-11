import { describe, expect, it } from 'vitest';
import { traverseGraph } from '../../../src/core/traversal/GraphTraversalService.js';
import gold from '../../fixtures/sdlc/gold-phase1.json';

const edges = [{ relationshipId: 'r1', predicate: 'implements', inversePredicate: 'implementedBy', source: 'code', target: 'req' }, { relationshipId: 'r2', predicate: 'dependsOn', source: 'req', target: 'feature' }, { relationshipId: 'r3', predicate: 'other', source: 'code', target: 'ignored' }, { relationshipId: 'r4', predicate: 'dependsOn', source: 'feature', target: 'code' }];
describe('traverseGraph', () => {
  it('filters predicates, presents inverse labels, deduplicates logical nodes, and prevents cycles', () => { const result = traverseGraph({ anchor: 'req', edges, allowedPredicates: ['implements', 'dependsOn'], maxDepth: 3 }); expect(result.nodes).toEqual(['code', 'feature', 'req']); expect(result.paths[0].steps[0]).toMatchObject({ predicate: 'implementedBy', direction: 'incoming' }); expect(result.paths.every((path) => new Set(path.nodes).size === path.nodes.length)).toBe(true); });
  it('returns explicit truncation metadata for every configured bound', () => {
    expect(traverseGraph({ anchor: 'code', edges, allowedPredicates: ['implements', 'dependsOn'], maxDepth: 1, maxNodes: 2, maxPaths: 10 }).truncated).toEqual(expect.arrayContaining(['depth', 'nodes']));
    expect(traverseGraph({ anchor: 'req', edges, allowedPredicates: ['implements', 'dependsOn'], maxDepth: 3, maxNodes: 10, maxPaths: 1 }).truncated).toContain('paths');
  });
  it('starts deterministic bounded traversal from the primary and additional anchors', () => {
    const result = traverseGraph({ anchor: 'req', additionalAnchors: ['feature', 'code', 'extra', 'feature'], edges, allowedPredicates: ['implements', 'dependsOn'], maxDepth: 1, maxNodes: 3, maxPaths: 10 });
    expect(result.nodes).toEqual(['code', 'feature', 'req']);
    expect(result.paths.every((path) => path.steps.length <= 1)).toBe(true);
    expect(result.truncated).toContain('nodes');
  });
  it('uses the gold fixture without expanding a generic unrelated edge outside its allow-list', () => {
    const result = traverseGraph({
      anchor: 'gold_feature_resilient_checkout',
      edges: gold.relationships.map((edge, index) => ({ relationshipId: `gold_${index}`, predicate: edge.predicate, source: edge.from, target: edge.to })),
      allowedPredicates: ['contains', 'constrains'], maxDepth: 3,
    });
    expect(result.nodes).toEqual(expect.arrayContaining(['gold_feature_resilient_checkout', 'gold_requirement_retry_payment_v2', 'gold_decision_idempotency']));
    expect(result.nodes).not.toContain('gold_generic_unrelated');
  });
});