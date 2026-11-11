import { describe, expect, it } from 'vitest';
import { evaluateInitialTestStrategyMapping } from '../../src/InitialTestStrategyMappingContract.mjs';

const ref = (logicalId: string, version = 1) => ({ namespace: 'p968', logicalId, recordId: `${logicalId}-v${version}`, version });
const requirement = ref('requirement');
const testCase = ref('test-case');
const plannedCommit = ref('planned-commit');
const base = (overrides: Record<string, unknown> = {}) => ({
  requirement: { ref: requirement, criteria: [{ id: 'AC-1-render' }], invariants: [{ id: 'INV-no-error' }] },
  obligations: [{ id: 'OBL-privacy', category: 'privacy', ref: ref('design-spec') }],
  mappings: [{ source: { kind: 'criterion', id: 'AC-1-render' }, test: { testCase, stepId: 'STEP-render' }, checkpoint: { plannedCommit, id: 'STEP-render' }, verificationIntent: { nonFunctional: false } }],
  ...overrides,
});
const records = (currentRequirement = requirement) => {
  const values = [
    { ref: requirement, logicalType: 'requirement', payload: { acceptanceCriteria: [{ id: 'AC-1-render' }], invariants: [{ id: 'INV-no-error' }] } },
    { ref: testCase, logicalType: 'test-case', payload: { steps: [{ id: 'STEP-render' }] } },
    { ref: plannedCommit, logicalType: 'planned-commit', payload: { plannedTests: [{ test: testCase, stepId: 'STEP-render' }] } },
    { ref: ref('design-spec'), logicalType: 'design-spec', payload: {} },
  ];
  const key = (value: any) => `${value.namespace}:${value.logicalId}:${value.recordId}:${value.version}`;
  const all = new Map(values.map((value) => [key(value.ref), value]));
  return { getExact: async (value: any) => all.get(key(value)) ?? null, getCurrent: async (logicalId: string) => all.get(key(currentRequirement.logicalId === logicalId ? currentRequirement : ref(logicalId))) ?? null };
};

describe('P9-68 initial test-strategy mapping contract', () => {
  it('reports a planned mapping without treating the test step as executed evidence', async () => {
    const result = await evaluateInitialTestStrategyMapping(base(), records());
    expect(result.state).toBe('uncovered');
    expect(result.mappings[0].reasons).toContain('PLANNED_NOT_EXECUTED');
    expect(result.gaps).toEqual(expect.arrayContaining([expect.objectContaining({ source: { kind: 'invariant', id: 'INV-no-error', ref: requirement }, state: 'uncovered' })]));
  });

  it('reports eligible only for an explicitly evaluated observation and exposes unmapped obligations', async () => {
    const input = base({ mappings: [{ source: { kind: 'obligation', id: 'OBL-privacy' }, test: { testCase, stepId: 'STEP-render' }, checkpoint: { plannedCommit, id: 'STEP-render' }, verificationIntent: { nonFunctional: false }, observation: { state: 'eligible' } }] });
    const result = await evaluateInitialTestStrategyMapping(input, records());
    expect(result.state).toBe('uncovered');
    expect(result.mappings.find((item) => item.source.kind === 'obligation')?.state).toBe('eligible');
    expect(result.gaps).toEqual(expect.arrayContaining([expect.objectContaining({ source: { kind: 'criterion', id: 'AC-1-render', ref: requirement }, state: 'uncovered' })]));
  });

  it('requires the complete verification intent for non-functional mappings', async () => {
    const input = base({ requirement: { ref: requirement, criteria: [], invariants: [{ id: 'INV-no-error' }] }, obligations: [], mappings: [{ source: { kind: 'invariant', id: 'INV-no-error' }, test: { testCase, stepId: 'STEP-render' }, checkpoint: { plannedCommit, id: 'STEP-render' }, verificationIntent: { nonFunctional: true } }] });
    const result = await evaluateInitialTestStrategyMapping(input);
    expect(result.state).toBe('insufficient');
    expect(result.issues.map((item) => item.code)).toEqual(expect.arrayContaining(['DATASET_REQUIRED', 'ENVIRONMENT_REQUIRED', 'OPERATION_REQUIRED', 'THRESHOLD_REQUIRED', 'MEASUREMENT_METHOD_REQUIRED']));
  });

  it('rejects a stale exact requirement reference instead of silently refreshing it', async () => {
    const result = await evaluateInitialTestStrategyMapping(base(), records(ref('requirement', 2)));
    expect(result.state).toBe('stale');
    expect(result.issues).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'CITED_REFERENCE_NOT_CURRENT' })]));
  });

  it('rejects malformed input without persistence or authority', async () => {
    const result = await evaluateInitialTestStrategyMapping({ requirement: {}, mappings: [] });
    expect(result).toMatchObject({ status: 'rejected', state: 'unverifiable', persisted: false, authoritative: false, code: 'REQUIREMENT_REF_INVALID' });
  });
});