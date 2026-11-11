import { describe, expect, it } from 'vitest';
import { classifyRiskSignals, riskClassificationInputSchema } from '../../src/RiskClassificationContract.mjs';
import { SchemaValidator } from '../../../../src/core/schemas/SchemaValidator.js';

const ref = (logicalId: string, recordId: string) => ({ namespace: 'team', logicalId, recordId, version: 1 });
const base = (overrides: Record<string, unknown> = {}) => ({
  productRef: ref('feature.portal', 'feature-v1'), inputRefs: [ref('intention.portal', 'intention-v1')],
  policy: { id: 'phase09-risk-classification', version: '1.0.0', digest: `sha256:${'a'.repeat(64)}` },
  provenance: { producer: 'sdlc.risk-classifier', policyVersion: '1.0.0', contextDigest: `sha256:${'b'.repeat(64)}` }, signals: [], ...overrides,
});

describe('P9-20 risk/domain classification contract', () => {
  it('exposes a closed schema and classifies absent signals as unclassified', () => {
    expect(riskClassificationInputSchema.additionalProperties).toBe(false);
    expect(classifyRiskSignals(base())).toMatchObject({ classification: 'unclassified', persistent: false, authoritative: false, requiresHumanOrPolicyGate: true, reasonCodes: ['NO_RECOGNIZED_RISK_SIGNAL'] });
  });

  it('validates the closed DTO through the repository schema validator', () => {
    const validator = new SchemaValidator();
    validator.assertCompilable(riskClassificationInputSchema);
    expect(validator.validate(riskClassificationInputSchema, base({ signals: ['customer-financial-data'] })).valid).toBe(true);
    expect(validator.validate(riskClassificationInputSchema, { ...base(), approved: true }).valid).toBe(false);
    expect(validator.validate(riskClassificationInputSchema, base({ signals: ['unknown-signal'] })).valid).toBe(false);
  });

  it.each([
    ['explicit low-risk', ['explicit-low-risk'], 'low-risk', false],
    ['personal data', ['personal-data'], 'privacy-sensitive', true],
    ['authorization', ['authorization-required'], 'security-sensitive', true],
    ['banking', ['high-impact-domain'], 'high-impact', true],
  ])('classifies %s with explicit gate semantics', (_name, signals, classification, gated) => {
    expect(classifyRiskSignals(base({ signals })).classification).toBe(classification);
    expect(classifyRiskSignals(base({ signals })).requiresHumanOrPolicyGate).toBe(gated);
  });

  it('uses deterministic precedence and retains exact refs, policy, provenance, and digest', () => {
    const result = classifyRiskSignals(base({ signals: ['personal-data', 'high-impact-domain'] }));
    expect(result).toMatchObject({ classification: 'high-impact', productRef: ref('feature.portal', 'feature-v1'), inputRefs: [ref('intention.portal', 'intention-v1')], policy: base().policy, provenance: base().provenance });
    expect(result.inputDigest).toMatch(/^sha256:[0-9a-f]{64}$/);
  });

  it('rejects unknown, approval-like, cross-namespace, and policy-mismatch inputs without a result', () => {
    expect(() => classifyRiskSignals(base({ signals: ['unknown-signal'] }))).toThrowError(expect.objectContaining({ reasonCode: 'SIGNALS_INVALID' }));
    expect(() => classifyRiskSignals({ ...base(), approved: true })).toThrowError(expect.objectContaining({ reasonCode: 'UNKNOWN_FIELD' }));
    expect(() => classifyRiskSignals(base({ productRef: { ...ref('feature.portal', 'feature-v1'), namespace: 'other' } }), { namespace: 'team' })).toThrowError(expect.objectContaining({ reasonCode: 'NAMESPACE_MISMATCH' }));
    expect(() => classifyRiskSignals(base({ provenance: { ...base().provenance, policyVersion: '2.0.0' } }))).toThrowError(expect.objectContaining({ reasonCode: 'PROVENANCE_INVALID' }));
  });
});