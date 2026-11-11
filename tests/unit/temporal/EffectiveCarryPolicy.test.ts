import { describe, expect, it } from 'vitest';
import { InvalidCarryPolicyOverrideError, resolveEffectiveCarryPolicy } from '../../../src/core/temporal/EffectiveCarryPolicy.js';

const base = { definitionRecordId: 'definition-v1', definitionPolicy: 'revalidate' as const, definitionPolicyDigest: 'sha256:definition' };

describe('resolveEffectiveCarryPolicy', () => {
  it('captures a definition default without an override', () => {
    const result = resolveEffectiveCarryPolicy(base);
    expect(result).toMatchObject({ ...base, effectivePolicy: 'revalidate' });
    expect(result.effectivePolicyDigest).toMatch(/^sha256:/);
  });

  it('captures a permitted per-instance override deterministically', () => {
    const first = resolveEffectiveCarryPolicy({ ...base, override: 'untilInvalidated' });
    const second = resolveEffectiveCarryPolicy({ ...base, override: 'untilInvalidated' });
    expect(first).toMatchObject({ effectivePolicy: 'untilInvalidated', override: 'untilInvalidated' });
    expect(first.effectivePolicyDigest).toBe(second.effectivePolicyDigest);
  });

  it('permits never as an explicit override of a never default', () => {
    expect(resolveEffectiveCarryPolicy({ ...base, definitionPolicy: 'never', override: 'never' })).toMatchObject({ effectivePolicy: 'never' });
  });

  it('rejects a never default override before a caller can persist it', () => {
    expect(() => resolveEffectiveCarryPolicy({ ...base, definitionPolicy: 'never', override: 'always' })).toThrow(InvalidCarryPolicyOverrideError);
  });

  it.each([{ ...base, definitionRecordId: '' }, { ...base, definitionPolicyDigest: 'bad' }, { ...base, override: 'code()' as any }])('rejects malformed provenance or closed policy input', (input) => {
    expect(() => resolveEffectiveCarryPolicy(input)).toThrow(InvalidCarryPolicyOverrideError);
  });
});