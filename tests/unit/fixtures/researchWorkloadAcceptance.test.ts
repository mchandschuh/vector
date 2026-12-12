import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { traverseGraph } from '../../../src/core/traversal/GraphTraversalService.js';

const fixture = new URL('../../fixtures/graph/gold-topology.json', import.meta.url);

describe('Phase 1 research-workload acceptance fixture', () => {
  it('answers current-state grouping, check, limit, coverage, part, and generic-relation questions without semantic inference', async () => {
    const dataset = JSON.parse(await readFile(fixture, 'utf8')) as { relationships: Array<{ from: string; to: string; predicate: string }> };
    const edges = dataset.relationships.map((edge, index) => ({ relationshipId: `gold_${index}`, predicate: edge.predicate, source: edge.from, target: edge.to }));
    const related = (anchor: string, predicates: string[]) => traverseGraph({ anchor, edges, allowedPredicates: predicates, maxDepth: 3 }).nodes;

    expect(related('gold_group_resilient_checkout', ['holds'])).toContain('gold_item_retry_payment_v2');
    expect(related('gold_item_retry_payment_v2', ['checks'])).toContain('gold_check_payment_retry');
    expect(related('gold_item_retry_payment_v2', ['limits'])).toContain('gold_rule_idempotency');
    expect(related('gold_item_retry_payment_v2', ['covers'])).toEqual(expect.arrayContaining(['gold_artifact_payment_client', 'gold_part_retry']));
    expect(related('gold_part_checkout', ['splitsInto'])).toContain('gold_part_retry');
    expect(related('gold_group_resilient_checkout', ['related'])).toContain('gold_generic_unrelated');
    expect(related('gold_group_resilient_checkout', ['holds'])).not.toContain('gold_generic_unrelated');
  });
});