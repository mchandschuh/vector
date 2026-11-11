import { describe, expect, it } from 'vitest';
import { RelationshipTransitionManifestError, validateRelationshipTransitionManifest } from '../../../src/core/temporal/RelationshipTransitionManifest.js';

const incident = (effectivePolicy: any, dependencyInvalidated?: boolean) => ({ logicalRelationshipId: 'lrel-1', relationshipId: 'rel-1', segmentId: 'seg-1', effectivePolicy, effectivePolicyDigest: 'sha256:policy', dependencyInvalidated });
const decision = (action: any, extra = {}) => ({ logicalRelationshipId: 'lrel-1', expectedRelationshipId: 'rel-1', expectedSegmentId: 'seg-1', expectedEffectivePolicyDigest: 'sha256:policy', action, ...extra });

describe('validateRelationshipTransitionManifest', () => {
  it.each([['always', 'carry'], ['untilInvalidated', 'carry'], ['revalidate', 're-specify'], ['recompute', 'queue-recompute'], ['never', 'do-not-carry']])('accepts the legal action for %s', (policy, action) => {
    expect(validateRelationshipTransitionManifest([incident(policy)], [decision(action, action === 're-specify' ? { reSpecification: {} } : action === 'do-not-carry' ? { reason: 'exact scope' } : {})])).toHaveLength(1);
  });
  it('requires non-carry for invalidated untilInvalidated policy', () => {
    expect(() => validateRelationshipTransitionManifest([incident('untilInvalidated', true)], [decision('carry')])).toThrow(RelationshipTransitionManifestError);
    expect(validateRelationshipTransitionManifest([incident('untilInvalidated', true)], [decision('do-not-carry', { reason: 'dependency changed' })])).toHaveLength(1);
  });
  it.each([
    [[incident('always')], []],
    [[incident('always')], [decision('carry'), decision('carry')]],
    [[incident('always')], [{ ...decision('carry'), expectedSegmentId: 'old' }]],
    [[incident('always')], [{ ...decision('carry'), logicalRelationshipId: 'other' }]],
    [[incident('always')], [{ ...decision('carry'), expectedRelationshipId: 'rel-stale' }]],
    [[incident('always')], [decision('do-not-carry', { reason: 'no' })]],
    [[incident('revalidate')], [decision('carry')]],
    [[incident('revalidate')], [decision('re-specify')]],
  ])('rejects incomplete, duplicate, stale, unknown, or illegal manifest decisions', (incidents, decisions) => {
    expect(() => validateRelationshipTransitionManifest(incidents as any, decisions as any)).toThrow(RelationshipTransitionManifestError);
  });
});