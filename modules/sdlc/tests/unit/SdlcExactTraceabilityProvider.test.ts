import { describe, expect, it } from 'vitest';
import { createExactTraceabilityCommands } from '../../src/ExactTraceabilityCommands.mjs';
import { createSdlcExactTraceabilityProvider } from '../../src/SdlcExactTraceabilityProvider.mjs';

const provider = createSdlcExactTraceabilityProvider();
const ref = (logicalId: string, version = 1) => Object.freeze({ namespace: 'trace', logicalId, recordId: `${logicalId}-v${version}`, version });
const requirement = ref('requirement'); const testCase = ref('test-case'); const plan = ref('planned-commit'); const result = ref('execution-result'); const snapshot = ref('code-snapshot'); const evidence = ref('evidence'); const review = ref('review'); const completionDecision = ref('decision');
const mapping = (overrides: Record<string, unknown> = {}) => ({
  subject: { kind: 'criterion', requirement, criterionId: 'AC-1-hello-render' },
  test: { testCase, stepId: 'STEP-render' },
  checkpoint: { plannedCommit: plan, id: 'STEP-render' },
  observed: { result, snapshot, evidence, review, completionDecision }, ...overrides,
});
const key = (value: any) => `${value.namespace}:${value.logicalId}:${value.recordId}:${value.version}`;
function recordView(entries: any[], maps: any[] = entries.filter((entry) => entry.logicalType === 'traceability-map')) {
  const all = new Map(entries.map((entry) => [key(entry.ref), entry]));
  return {
    getExact: async (value: any) => all.get(key(value)) ?? null,
    getCurrent: async (logicalId: string) => [...all.values()].find((entry) => entry.ref.logicalId === logicalId && entry.current !== false) ?? null,
    listMaps: async () => maps,
  };
}
function records(extra: any[] = []) {
  return [
    { ref: requirement, logicalType: 'requirement', payload: { acceptanceCriteria: [{ id: 'AC-1-hello-render', statement: 'Render hello.' }], invariants: [{ id: 'INV-no-error', statement: 'Never throw.' }] } },
    { ref: testCase, logicalType: 'test-case', payload: { steps: [{ id: 'STEP-render' }] } },
    { ref: plan, logicalType: 'planned-commit', payload: { acceptanceCriteria: [{ requirement, criterionId: 'AC-1-hello-render' }], plannedTests: [{ test: testCase, stepId: 'STEP-render' }] } },
    { ref: result, logicalType: 'execution-result', payload: {} }, { ref: snapshot, logicalType: 'code-snapshot', payload: {} }, { ref: evidence, logicalType: 'evidence', payload: {} }, { ref: review, logicalType: 'review', payload: {} }, { ref: completionDecision, logicalType: 'decision', payload: {} }, ...extra,
  ];
}

describe('SDLC P7-02 exact traceability provider', () => {
  it('traverses one exact complete tuple in both directions without treating it as coverage proof', async () => {
    const payload = mapping(); const map = { ref: ref('traceability-map'), logicalType: 'traceability-map', payload };
    const view = recordView(records([map]));
    await expect(provider.validateMapping(payload, view)).resolves.toMatchObject({ state: 'mapped' });
    await expect(provider.traverse({ namespace: 'trace', direction: 'forward', anchor: { kind: 'subject', requirement, identifier: 'AC-1-hello-render' } }, view)).resolves.toMatchObject({ state: 'mapped', direction: 'forward', mappings: [expect.objectContaining({ ref: map.ref })] });
    await expect(provider.traverse({ namespace: 'trace', direction: 'reverse', anchor: { kind: 'test-step', testCase, stepId: 'STEP-render' } }, view)).resolves.toMatchObject({ state: 'mapped', direction: 'reverse', mappings: [expect.objectContaining({ payload })] });
  });

  it('rejects unresolved identifiers and undeclared checkpoints rather than inferring links', async () => {
    const view = recordView(records());
    await expect(provider.validateMapping(mapping({ subject: { kind: 'criterion', requirement, criterionId: 'AC-99-missing' } }), view)).resolves.toMatchObject({ state: 'unresolved', reasons: expect.arrayContaining(['CRITERION_NOT_OWNED_BY_REQUIREMENT']) });
    await expect(provider.validateMapping(mapping({ checkpoint: { plannedCommit: plan, id: 'another-checkpoint' } }), view)).resolves.toMatchObject({ state: 'unresolved', reasons: ['CHECKPOINT_UNDECLARED'] });
    await expect(provider.traverse({ namespace: 'trace', anchor: { kind: 'subject', requirement, identifier: 'AC-99-missing' } }, view)).resolves.toMatchObject({ state: 'unmapped', reasons: ['NO_EXACT_MAPPING'] });
  });

  it('reports stale and conflicting exact mappings deterministically', async () => {
    const first = { ref: ref('traceability-map'), logicalType: 'traceability-map', payload: mapping() };
    const duplicate = { ref: ref('traceability-map-copy'), logicalType: 'traceability-map', payload: mapping() };
    const staleRequirement = { ref: requirement, logicalType: 'requirement', current: false, payload: records()[0].payload };
    const currentRequirement = { ref: ref('requirement', 2), logicalType: 'requirement', payload: records()[0].payload };
    const staleView = recordView([staleRequirement, currentRequirement, ...records().slice(1), first]);
    await expect(provider.traverse({ namespace: 'trace', anchor: { kind: 'subject', requirement, identifier: 'AC-1-hello-render' } }, staleView)).resolves.toMatchObject({ state: 'stale', reasons: ['CITED_REFERENCE_NOT_CURRENT'] });
    const conflictView = recordView(records([first, duplicate]));
    await expect(provider.traverse({ namespace: 'trace', anchor: { kind: 'subject', requirement, identifier: 'AC-1-hello-render' } }, conflictView)).resolves.toMatchObject({ state: 'conflicting', reasons: ['CONFLICTING_EXACT_MAPPING'] });
  });

  it('preserves identifiers across successors and rejects changed meanings or reused allocation numbers', () => {
    const prior = { payload: { acceptanceCriteria: [{ id: 'AC-1-hello-render', statement: 'Render hello.' }] } };
    expect(provider.validateRequirementSuccessor(prior, { payload: { acceptanceCriteria: [{ id: 'AC-1-hello-render', statement: 'Render hello.' }, { id: 'AC-2-error-free', statement: 'No error.' }] } })).toMatchObject({ state: 'mapped' });
    expect(provider.validateRequirementSuccessor(prior, { payload: { acceptanceCriteria: [{ id: 'AC-1-hello-render', statement: 'Changed meaning.' }, { id: 'AC-1-reused', statement: 'Bad.' }] } })).toMatchObject({ state: 'unresolved', reasons: ['CRITERION_NUMBER_NOT_MONOTONIC', 'IMMUTABLE_IDENTIFIER_MEANING_CHANGED'] });
  });

  it('maps a declared exact invariant only when its planned checkpoint declares that invariant', async () => {
    const invariantMapping = mapping({ subject: { kind: 'invariant', requirement, invariantId: 'INV-no-error' } });
    const declared = records().map((entry) => entry.ref.logicalId === 'planned-commit' ? { ...entry, payload: { ...entry.payload, invariants: [{ requirement, invariantId: 'INV-no-error' }] } } : entry);
    await expect(provider.validateMapping(invariantMapping, recordView(declared))).resolves.toMatchObject({ state: 'mapped' });
    await expect(provider.validateMapping(invariantMapping, recordView(records()))).resolves.toMatchObject({ state: 'unresolved', reasons: ['CHECKPOINT_UNDECLARED'] });
  });

  it('uses the generic mutation plan for valid registration and leaves invalid mapping writes unpersisted', async () => {
    const [register] = createExactTraceabilityCommands(); const writes: any[] = []; const entries = records();
    const context: any = { namespace: 'trace', dryRun: false, records: { getHistory: async (logicalId: string) => entries.filter((entry) => entry.ref.logicalId === logicalId).map((entry) => ({ namespace: entry.ref.namespace, logicalId: entry.ref.logicalId, recordId: entry.ref.recordId, version: entry.ref.version, logicalType: entry.logicalType, payload: entry.payload, isCurrent: true })), list: async () => ({ records: [] }) }, mutationPlans: { execute: async (plan: any) => { writes.push(plan); return { operationReceipts: [] }; } } };
    await expect(register.run({ idempotencyKey: 'valid', mapping: mapping() }, context)).resolves.toMatchObject({ status: 'registered', persisted: true });
    expect(writes).toHaveLength(1); expect(writes[0].operations[0].input.logicalType).toBe('traceability-map');
    await expect(register.run({ idempotencyKey: 'invalid', mapping: mapping({ subject: { kind: 'criterion', requirement, criterionId: 'AC-2-not-owned' } }) }, context)).resolves.toMatchObject({ status: 'rejected', persisted: false, reasons: expect.arrayContaining(['CRITERION_NOT_OWNED_BY_REQUIREMENT']) });
    expect(writes).toHaveLength(1);
    await expect(register.run({ idempotencyKey: 'allocate', allocation: true, mapping: mapping() }, context)).resolves.toMatchObject({ status: 'rejected', persisted: false, reasons: ['CRITERION_ALLOCATION_NOT_AUTHORIZED'] });
    expect(writes).toHaveLength(1);
  });
});