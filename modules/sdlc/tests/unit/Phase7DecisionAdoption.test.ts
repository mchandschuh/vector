import { describe, expect, it } from 'vitest';
import { phase7DecisionAdoption } from '../../src/Phase7DecisionAdoption.mjs';

describe('Phase 07 decision adoption', () => {
  it('contains owned decisions, deferred questions, and no unauthorized authority claims', () => {
    expect(phase7DecisionAdoption.validate()).toMatchObject({ valid: true, issues: [] });
    expect(phase7DecisionAdoption.decisions.some((decision) => decision.owner === 'human authority')).toBe(true);
    expect(phase7DecisionAdoption.openQuestions.length).toBeGreaterThan(0);
  });
});