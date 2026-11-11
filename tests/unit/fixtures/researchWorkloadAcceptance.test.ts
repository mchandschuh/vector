import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { traverseGraph } from '../../../src/core/traversal/GraphTraversalService.js';

const fixture = new URL('../../fixtures/sdlc/gold-phase1.json', import.meta.url);

describe('Phase 1 research-workload acceptance fixture', () => {
  it('answers current-state feature, validation, constraint, implementation, work, and generic-relation questions without semantic inference', async () => {
    const dataset = JSON.parse(await readFile(fixture, 'utf8')) as { relationships: Array<{ from: string; to: string; predicate: string }> };
    const edges = dataset.relationships.map((edge, index) => ({ relationshipId: `gold_${index}`, predicate: edge.predicate, source: edge.from, target: edge.to }));
    const related = (anchor: string, predicates: string[]) => traverseGraph({ anchor, edges, allowedPredicates: predicates, maxDepth: 3 }).nodes;

    expect(related('gold_feature_resilient_checkout', ['contains'])).toContain('gold_requirement_retry_payment_v2');
    expect(related('gold_requirement_retry_payment_v2', ['validates'])).toContain('gold_test_payment_retry');
    expect(related('gold_requirement_retry_payment_v2', ['constrains'])).toContain('gold_decision_idempotency');
    expect(related('gold_requirement_retry_payment_v2', ['implements'])).toEqual(expect.arrayContaining(['gold_artifact_payment_client', 'gold_work_retry']));
    expect(related('gold_work_checkout', ['decomposes'])).toContain('gold_work_retry');
    expect(related('gold_feature_resilient_checkout', ['related'])).toContain('gold_generic_unrelated');
    expect(related('gold_feature_resilient_checkout', ['contains'])).not.toContain('gold_generic_unrelated');
  });
});