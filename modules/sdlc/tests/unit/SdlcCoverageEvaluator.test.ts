import { describe, expect, it } from 'vitest';
import { sdlcCoverageEvaluator } from '../../src/SdlcCoverageEvaluator.mjs';

const eligible = { state: 'mapped', observations: [{ applicability: 'eligible', outcome: 'passed' }] };
const policy = { id: 'coverage-policy', version: '1', minimumPassingObservations: 1 };

describe('SDLC U4 policy-aware coverage evaluator', () => {
  it('returns complete only for exact mapped eligible passing observations', () => {
    expect(sdlcCoverageEvaluator.evaluate({ mappings: [eligible], policy })).toMatchObject({ state: 'complete', policy: { id: policy.id, version: policy.version }, reasons: [] });
  });
  it.each([
    ['stale', { state: 'stale', observations: [{ applicability: 'eligible', outcome: 'passed' }] }, 'stale'],
    ['conflicting', { state: 'conflicting', observations: [{ applicability: 'eligible', outcome: 'passed' }] }, 'conflicting'],
    ['unmapped', { state: 'unmapped', observations: [] }, 'insufficient'],
    ['manual', eligible, 'manual-required'],
  ])('rejects %s coverage state', (label, mapping, expected) => {
    const result = sdlcCoverageEvaluator.evaluate({ mappings: [mapping], policy: label === 'manual' ? { ...policy, manualRequired: true } : policy });
    expect(result.state).toBe(expected);
  });
  it('preserves deterministic policy/evaluator provenance and digest', () => {
    const first = sdlcCoverageEvaluator.evaluate({ mappings: [eligible], policy }); const second = sdlcCoverageEvaluator.evaluate({ mappings: [eligible], policy });
    expect(first.inputDigest).toBe(second.inputDigest); expect(first.evaluator).toMatchObject({ id: 'sdlc.policy-aware-coverage', version: '1.0.0' });
  });
});