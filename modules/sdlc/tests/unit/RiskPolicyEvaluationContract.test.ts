import { describe, expect, it } from 'vitest';
import { SchemaValidator } from '../../../../src/core/schemas/SchemaValidator.js';
import { evaluateRiskPolicy, riskPolicyEvaluationInputSchema } from '../../src/RiskPolicyEvaluationContract.mjs';

const ref = (logicalId: string, recordId: string, version = 1) => ({ namespace: 'team', logicalId, recordId, version });
const classification = (state = 'low-risk', overrides: Record<string, unknown> = {}) => ({ status: 'classified', classification: state, productRef: ref('feature.portal', 'feature-v1'), inputRefs: [ref('intention.portal', 'intention-v1')], policy: { id: 'phase09-risk-classification', version: '1.0.0', digest: `sha256:${'a'.repeat(64)}` }, provenance: { producer: 'sdlc.risk-classifier', policyVersion: '1.0.0', contextDigest: `sha256:${'b'.repeat(64)}` }, inputDigest: `sha256:${'c'.repeat(64)}`, requiresHumanOrPolicyGate: state !== 'low-risk', authoritative: false, persistent: false, ...overrides });
const policy = (overrides: Record<string, unknown> = {}) => ({ id: 'phase09-risk-policy', version: '1.0.0', digest: `sha256:${'d'.repeat(64)}`, dispositions: { lowRisk: 'continue', unclassified: 'remain-unclassified', policySensitive: 'require-human-review', highImpact: 'require-human-review' }, humanAuthority: { kind: 'human', id: 'risk-owner' }, ...overrides });
const input = (state = 'low-risk', overrides: Record<string, unknown> = {}) => ({ classification: classification(state), policy: policy(), ...overrides });

describe('P9-21 deterministic risk-policy evaluation contract', () => {
  it('compiles the closed schema and rejects realistic negative examples', () => {
    const validator = new SchemaValidator();
    validator.assertCompilable(riskPolicyEvaluationInputSchema);
    expect(validator.validate(riskPolicyEvaluationInputSchema, input()).valid).toBe(true);
    expect(validator.validate(riskPolicyEvaluationInputSchema, { ...input(), approved: true }).valid).toBe(false);
    expect(validator.validate(riskPolicyEvaluationInputSchema, { ...input(), classification: { ...classification(), authoritative: true } }).valid).toBe(false);
    expect(validator.validate(riskPolicyEvaluationInputSchema, { ...input('unclassified'), policy: { ...policy(), dispositions: { ...policy().dispositions, unclassified: 'continue' } } }).valid).toBe(false);
    for (const example of riskPolicyEvaluationInputSchema['x-negativeExamples']) {
      const data = example.name === 'approval-like-classification'
        ? { ...input(), classification: { ...classification(), authoritative: true } }
        : example.name === 'unclassified-low-risk-policy'
          ? { ...input('unclassified'), policy: { ...policy(), dispositions: { ...policy().dispositions, unclassified: 'continue' } } }
          : { ...input(), policy: { ...policy(), approval: true } };
      expect(validator.validate(riskPolicyEvaluationInputSchema, data).valid, example.reason).toBe(false);
    }
  });

  it('continues explicit low-risk classification deterministically', () => {
    const result = evaluateRiskPolicy(input());
    expect(result).toMatchObject({ status: 'evaluated', disposition: 'continue', classification: 'low-risk', authorityStatus: 'not-required', authoritative: false, persistent: false, providerFree: true, liveProviderEvidence: false, reasonCodes: ['POLICY_CONTINUE_ALLOWED'] });
    expect(result.dependencyDigest).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(Object.isFrozen(result)).toBe(true);
  });

  it('fails closed for unclassified and policy-sensitive states', () => {
    expect(evaluateRiskPolicy(input('unclassified'))).toMatchObject({ disposition: 'remain-unclassified', authorityStatus: 'not-required', reasonCodes: ['CLASSIFICATION_UNCLASSIFIED'] });
    expect(evaluateRiskPolicy(input('privacy-sensitive'))).toMatchObject({ disposition: 'require-human-review', authorityStatus: 'required', requiredAuthority: { kind: 'human', id: 'risk-owner' }, reasonCodes: ['POLICY_SENSITIVE_REQUIRES_AUTHORITY'] });
    expect(evaluateRiskPolicy(input('high-impact'))).toMatchObject({ disposition: 'require-human-review', authorityStatus: 'required' });
  });

  it('rejects unauthorized low-risk transitions and does not treat authority metadata as acceptance', () => {
    expect(evaluateRiskPolicy(input('privacy-sensitive', { requestedDisposition: 'continue', requestedAuthority: { kind: 'human', id: 'risk-owner' } }))).toMatchObject({ disposition: 'reject-unauthorized-transition', reasonCodes: ['REQUIRED_AUTHORITY_NOT_SATISFIED', 'REQUESTED_DISPOSITION_CONFLICT'], authorityStatus: 'required', authoritative: false });
    expect(evaluateRiskPolicy(input('low-risk', { requestedDisposition: 'require-human-review' }))).toMatchObject({ disposition: 'reject-unauthorized-transition', reasonCodes: ['REQUESTED_DISPOSITION_CONFLICT'] });
  });

  it('changes only exact dependency digest when policy or classification inputs change', () => {
    const first = evaluateRiskPolicy(input());
    const changedPolicy = evaluateRiskPolicy(input('low-risk', { policy: policy({ version: '2.0.0', digest: `sha256:${'e'.repeat(64)}` }) }));
    const changedClassification = evaluateRiskPolicy(input('low-risk', { classification: classification('low-risk', { inputDigest: `sha256:${'f'.repeat(64)}` }) }));
    expect(changedPolicy.dependencyDigest).not.toBe(first.dependencyDigest);
    expect(changedClassification.dependencyDigest).not.toBe(first.dependencyDigest);
    expect(first.dependencyDigest).not.toBe(changedPolicy.dependencyDigest);
    expect(first.productRef).toEqual(ref('feature.portal', 'feature-v1'));
  });

  it('rejects malformed, stale-shaped, and authority-like inputs before producing a result', () => {
    expect(() => evaluateRiskPolicy({ ...input(), approved: true })).toThrowError(expect.objectContaining({ reasonCode: 'UNKNOWN_FIELD' }));
    expect(() => evaluateRiskPolicy({ ...input(), classification: classification('low-risk', { inputDigest: 'bad' }) })).toThrowError(expect.objectContaining({ reasonCode: 'CLASSIFICATION_INVALID' }));
    expect(() => evaluateRiskPolicy({ ...input(), policy: policy({ humanAuthority: { kind: 'human', id: '' } }) })).toThrowError(expect.objectContaining({ reasonCode: 'AUTHORITY_INVALID' }));
  });
});