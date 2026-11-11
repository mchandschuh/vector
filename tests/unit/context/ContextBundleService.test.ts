import { describe, expect, it } from 'vitest';

import { ContextBundleService } from '../../../src/core/context/ContextBundleService.js';

describe('ContextBundleService', () => {
  it('deduplicates logical records, keeps top-ranked full detail, summarizes repeated paths, and retains assertion IDs', () => {
    const bundle = new ContextBundleService().assemble([
      { logicalId: 'req', logicalType: 'requirement', rank: 1, title: 'Requirement', text: 'full requirement detail', includedBecause: 'path:a', path: ['task', 'decision', 'req'], sourceAssertionIds: ['assert_a'] },
      { logicalId: 'req', logicalType: 'requirement', rank: 2, title: 'Requirement duplicate', text: 'duplicate detail', includedBecause: 'path:b', path: ['task', 'decision', 'req'], sourceAssertionIds: ['assert_b'] },
      { logicalId: 'test', logicalType: 'test-case', rank: 3, title: 'Test', text: 'full test detail', includedBecause: 'path:c', path: ['task', 'decision', 'test'], sourceAssertionIds: ['assert_c'] },
      { logicalId: 'test', logicalType: 'test-case', rank: 4, title: 'Test duplicate', text: 'duplicate test detail', includedBecause: 'path:d', path: ['task', 'decision', 'review', 'test'], sourceAssertionIds: ['assert_d'] },
    ]);
    expect(bundle.items).toEqual([
      expect.objectContaining({ logicalId: 'req', text: 'full requirement detail', sourceAssertionIds: ['assert_a', 'assert_b'] }),
      expect.objectContaining({ logicalId: 'test', title: 'Test', sourceAssertionIds: ['assert_c', 'assert_d'], repeatedPathSummary: '2 paths via decision' }),
    ]);
    expect(bundle.items[1]).not.toHaveProperty('text');
  });

  it('keeps the highest-ranked complete detail within a small budget and retains complete summaries for demoted items', () => {
    const bundle = new ContextBundleService().assembleWithinBudget([
      { logicalId: 'task', logicalType: 'task', contextClass: 'target-task', rank: 1, title: 'Task', text: 'target detail remains complete', includedBecause: 'anchor', sourceAssertionIds: ['a'] },
      { logicalId: 'requirement', logicalType: 'requirement', contextClass: 'requirements-decisions', rank: 2, title: 'Requirement', text: 'requirement detail must not be sliced', includedBecause: 'path:a', sourceAssertionIds: ['b'] },
      { logicalId: 'test', logicalType: 'test', contextClass: 'tests-evidence', rank: 3, title: 'Test', text: 'test detail must not be sliced', includedBecause: 'path:b', sourceAssertionIds: ['c'] },
    ], { totalTokens: 20 });

    expect(bundle).toMatchObject({ totalTokens: 20, usedTokens: 19, remainingTokens: 1 });
    expect(bundle.items).toEqual([
      expect.objectContaining({ logicalId: 'task', text: 'target detail remains complete' }),
      expect.objectContaining({ logicalId: 'requirement', title: 'Requirement', includedBecause: 'path:a', sourceAssertionIds: ['b'] }),
      expect.objectContaining({ logicalId: 'test', title: 'Test', includedBecause: 'path:b', sourceAssertionIds: ['c'] }),
    ]);
    expect(bundle.items[1]).not.toHaveProperty('text');
    expect(bundle.items[2]).not.toHaveProperty('text');
  });

  it('rejects a budget that cannot preserve every complete item summary', () => {
    expect(() => new ContextBundleService().assembleWithinBudget([
      { logicalId: 'task', logicalType: 'task', contextClass: 'target-task', rank: 1, title: 'Task', text: 'detail', includedBecause: 'anchor', sourceAssertionIds: ['a'] },
      { logicalId: 'requirement', logicalType: 'requirement', contextClass: 'requirements-decisions', rank: 2, title: 'Requirement', text: 'detail', includedBecause: 'path:a', sourceAssertionIds: ['b'] },
    ], { totalTokens: 9 })).toThrow('Context token budget 9 cannot preserve complete summaries; minimum is 10.');
  });

  it('rejects a non-positive or fractional token budget instead of silently coercing it', () => {
    const candidate = { logicalId: 'task', logicalType: 'task', contextClass: 'target-task' as const, rank: 1, title: 'Task', text: 'detail', includedBecause: 'anchor', sourceAssertionIds: ['a'] };
    expect(() => new ContextBundleService().assembleWithinBudget([candidate], { totalTokens: 0 })).toThrow('Context token budget must be a positive safe integer.');
    expect(() => new ContextBundleService().assembleWithinBudget([candidate], { totalTokens: 1.5 })).toThrow('Context token budget must be a positive safe integer.');
  });
});