import { describe, expect, it, vi } from 'vitest';

import {
  IMPACT_INDEX_KIND,
  TRACEABILITY_MATRIX_KIND,
  refreshImpactIndex,
  refreshTraceabilityMatrix,
} from '../../src/DerivedStructureProjections.mjs';

function context() {
  const refresh = vi.fn((entry) => entry);
  return { context: { derivedStructures: { refresh }, clock: { now: () => '2026-09-14T00:00:00.000Z' } }, refresh };
}

describe('SDLC derived structure projections', () => {
  it('caches the exact authoritative impact result without traversing or changing its disclosure envelope', () => {
    const state = context();
    const result = {
      anchor: { namespace: 'lib', logicalId: 'auth-sdk' }, dependentCount: 1,
      dependents: [{ ref: { namespace: 'svc', logicalId: 'checkout' }, status: 'present', logicalType: 'component' }],
      denied: [{ ref: { namespace: 'private', logicalId: 'payments' }, status: 'denied', reasonCode: 'DENIED' }],
      unavailable: [{ ref: { namespace: 'missing', logicalId: 'ghost' }, status: 'unavailable' }],
      paths: [{ nodes: ['auth-sdk', 'checkout'], steps: [{ relationshipId: 'rel_1' }] }],
      bounds: { maxDepth: 2, maxNodes: 100, maxPaths: 100 }, truncated: [],
    };

    expect(refreshImpactIndex({ context: state.context, result })).toMatchObject({ kind: IMPACT_INDEX_KIND, key: 'auth-sdk', content: result });
    expect(state.refresh).toHaveBeenCalledWith(expect.objectContaining({
      sourceIds: ['lib/auth-sdk', 'svc/checkout', 'private/payments', 'missing/ghost', 'rel_1'],
    }));
    expect(state.refresh.mock.calls[0]?.[0].content.denied[0]).toEqual(result.denied[0]);
  });

  it('caches current evidence observations by requirement without adjudicating them', () => {
    const state = context();
    const entry = refreshTraceabilityMatrix({
      context: state.context,
      requirementRef: { namespace: 'work', logicalId: 'requirement-1' },
      observations: [
        { id: 'pass', claimRef: 'requirement-1@1', predicate: 'supports', outcome: 'passed', state: 'eligible', assertionId: 'assert_pass', exactRefs: ['run@1', 'requirement-1@1'] },
        { id: 'stale', claimRef: 'requirement-1@1', predicate: 'supports', outcome: 'passed', state: 'stale', assertionId: 'assert_stale', exactRefs: ['run@0'] },
      ],
    });

    expect(entry).toMatchObject({ kind: TRACEABILITY_MATRIX_KIND, key: 'requirement-1', content: {
      requirement: { namespace: 'work', logicalId: 'requirement-1' }, adjudicated: false,
      observations: [expect.objectContaining({ id: 'pass', state: 'eligible', assertionId: 'assert_pass' }), expect.objectContaining({ id: 'stale', state: 'stale', assertionId: 'assert_stale' })],
    } });
    expect(state.refresh).toHaveBeenCalledWith(expect.objectContaining({ sourceIds: ['work/requirement-1', 'assert_pass', 'requirement-1@1', 'run@1', 'assert_stale', 'run@0'] }));
  });

  it('rejects a missing public generic cache facade before projecting', () => {
    expect(() => refreshImpactIndex({ context: { clock: { now: () => 'now' } }, result: { anchor: { namespace: 'work', logicalId: 'x' } } })).toThrow('derivedStructures');
  });
});