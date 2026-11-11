import { describe, expect, it } from 'vitest';
import { validatePlanningIssueRepresentation } from '../../src/PlanningIssueRepresentationService.mjs';

const base = { state: 'active', materiality: 'blocking', statement: 'Product ambiguity remains unresolved.', product: { namespace: 'team', logicalId: 'feature.reader', recordId: 'feature-v1', version: 1 }, owner: { kind: 'human', id: 'product-owner' }, sourceRefs: [{ namespace: 'team', logicalId: 'idea.reader', recordId: 'idea-v1', version: 1 }], affectedRefs: [{ namespace: 'team', logicalId: 'feature.reader', recordId: 'feature-v1', version: 1 }], affectedGates: ['requirements-ready'], provenance: { producer: 'representation-service', policyVersion: 'phase09-planning-issue@2.0.0', contextDigest: `sha256:${'1'.repeat(64)}` } };

describe('P9-18 planning-issue representation', () => {
  it.each([
    ['assumption', { kind: 'assumption', assumption: { origin: 'policy-default', defaultId: 'local-only', policy: { id: 'low-risk', version: '1.0.0' } } }],
    ['ambiguity', { kind: 'ambiguity', ambiguity: { question: 'Who uses v1?', rationale: 'Privacy depends on the answer.' } }],
    ['contradiction', { kind: 'contradiction', contradiction: { claims: ['offline only', 'real-time sync'], resolutionRequired: true } }],
  ])('represents %s in the evolved same family without lifecycle authority', (_name, details) => {
    const result = validatePlanningIssueRepresentation({ ...base, ...details }, { namespace: 'team' });
    expect(result).toMatchObject({ status: 'valid', persisted: false, lifecycleAuthority: 'p9-19', relationshipPlan: [] });
    expect(result.digest).toMatch(/^sha256:[0-9a-f]{64}$/);
  });
  it('rejects assumption without B0010 policy provenance', () => expect(() => validatePlanningIssueRepresentation({ ...base, kind: 'assumption', assumption: { origin: 'inferred' } }, { namespace: 'team' })).toThrowError(expect.objectContaining({ reasonCode: 'ASSUMPTION_INVALID' })));
  it('rejects cross-namespace and incompatible contradiction details', () => expect(() => validatePlanningIssueRepresentation({ ...base, kind: 'contradiction', product: { ...base.product, namespace: 'other' }, contradiction: { claims: ['one'] } }, { namespace: 'team' })).toThrowError(expect.objectContaining({ reasonCode: 'NAMESPACE_MISMATCH' })));
});