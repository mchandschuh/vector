import { describe, expect, it } from 'vitest';
import { LowRiskDefaultApplicabilityService } from '../../src/LowRiskDefaultApplicabilityService.mjs';

const ref = (version = 1) => ({ namespace: 'team', logicalId: 'feature.product', recordId: 'record.product', version });
const base = (overrides = {}) => ({
  product: ref(), policy: { id: 'local-reading-list', version: '1.0.0', digest: `sha256:${'a'.repeat(64)}` }, defaultId: 'reading-list.local',
  inputRefs: [ref()], inputs: { productKind: 'local-reading-list', materialRisk: false }, evaluation: { result: 'eligible-low-risk', policyAdopted: true, policyVersionMatches: true, inputFresh: true, authorized: true }, ...overrides,
});

describe('LowRiskDefaultApplicabilityService', () => {
  it('returns a deterministic applied decision with exact input digest', () => {
    const service = new LowRiskDefaultApplicabilityService();
    const first = service.evaluate(base());
    const reordered = service.evaluate(base({ inputs: { materialRisk: false, productKind: 'local-reading-list' } }));
    expect(first).toMatchObject({ outcome: 'applied', defaultId: 'reading-list.local', requiredAction: 'none', reasonCodes: [] });
    expect(first.inputDigest).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(reordered.inputDigest).toBe(first.inputDigest);
    expect(Object.isFrozen(first)).toBe(true);
  });

  it('fails closed with ordered closed reasons and bounded actions', () => {
    const service = new LowRiskDefaultApplicabilityService();
    const input = base({ evaluation: { result: 'blocked', policyAdopted: false, policyVersionMatches: false, inputFresh: false, authorized: false, materialRisk: true, ambiguous: true, unclassified: true } });
    const before = JSON.parse(JSON.stringify(input));
    const result = service.evaluate(input);
    expect(result).toMatchObject({ outcome: 'blocked', requiredAction: 'use-matching-policy' });
    expect(result.reasonCodes).toEqual(['APPLICABILITY_AMBIGUOUS', 'APPLICABILITY_UNCLASSIFIED', 'INPUT_STALE', 'MATERIAL_RISK', 'POLICY_NOT_ADOPTED', 'POLICY_VERSION_MISMATCH', 'UNAUTHORIZED']);
    expect(input).toEqual(before);
  });

  it.each([
    ['ambiguous', { result: 'blocked', ambiguous: true }, 'APPLICABILITY_AMBIGUOUS'],
    ['unclassified', { result: 'blocked', unclassified: true }, 'APPLICABILITY_UNCLASSIFIED'],
    ['material risk', { result: 'blocked', materialRisk: true }, 'MATERIAL_RISK'],
    ['stale input', { result: 'blocked', inputFresh: false }, 'INPUT_STALE'],
    ['unauthorized', { result: 'blocked', authorized: false }, 'UNAUTHORIZED'],
  ])('does not apply for %s', (_name, evaluation, reason) => {
    const result = new LowRiskDefaultApplicabilityService().evaluate(base({ evaluation }));
    expect(result.outcome).toBe('blocked');
    expect(result.reasonCodes).toContain(reason);
  });

  it('rejects model confidence and malformed exact policy inputs', () => {
    const service = new LowRiskDefaultApplicabilityService();
    expect(() => service.evaluate(base({ evaluation: { result: 'eligible-low-risk', modelConfidence: 0.99 } }))).toThrow('Model confidence');
    expect(() => service.evaluate(base({ policy: { id: 'policy', version: '1', digest: 'bad' } }))).toThrow('SHA-256');
    expect(() => service.evaluate(base({ inputRefs: [{ namespace: 'team', logicalId: 'x', recordId: 'r' }] }))).toThrow('exact product and input');
  });
});