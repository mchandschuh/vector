import { describe, expect, it } from 'vitest';

import { sdlcEligibleScopedWorkReadinessProvider } from '../../src/SdlcEligibleScopedWorkReadinessProvider.mjs';
import { sdlcEligibleScopedWorkTargetProvider } from '../../src/SdlcEligibleScopedWorkTargetProvider.mjs';

const ref = (logicalId: string, version = 1) => Object.freeze({
  namespace: 'team', logicalId, recordId: `${logicalId}-v${version}`, version,
});
const digest = `sha256:${'a'.repeat(64)}`;
const work = ref('work-item');
const repository = ref('repository');
const requirement = ref('requirement');
const architecture = ref('design-brief');
const testStrategy = ref('test-case');
const policy = ref('policy', 2);
const owner = Object.freeze({ kind: 'human', id: 'product-owner' });
const scope = Object.freeze({ repository, branch: 'main' });

const gatePayload = (overrides: Record<string, unknown> = {}) => ({
  readiness: {
    state: 'ready',
    current: true,
    authorized: true,
    owner,
    scope,
    ...overrides,
  },
});

const extension = (overrides: Record<string, unknown> = {}) => ({
  owner,
  scope,
  gates: [
    { id: 'requirements', refs: [requirement] },
    { id: 'architecture', refs: [architecture] },
    { id: 'testStrategy', refs: [testStrategy] },
  ],
  policy,
  ...overrides,
});

const workRecord = (payload: Record<string, unknown> = {}) => ({
  ref: work,
  logicalType: 'work-item',
  title: 'Exact scoped work',
  payload: {
    extensions: { 'sdlc.eligible-scoped-work': extension() },
    ...payload,
  },
});

const target = {
  providerId: 'sdlc.eligible-scoped-work',
  providerVersion: '1.0.0',
  target: work,
  versionDigest: digest,
  repositoryScope: { repository, branch: 'main' },
};
const executionRequirement = { requirementVersion: '1', requirementDigest: digest, profileId: 'sdlc.hello-world-implementor@1', profileDeclarationVersion: 1, requiredCapabilityIds: ['cap.hello-world.read', 'cap.hello-world.implement'] };

function records(overrides: Record<string, unknown> = {}) {
  const values = [
    workRecord(),
    { ref: repository, logicalType: 'repository', payload: {} },
    { ref: requirement, logicalType: 'requirement', payload: gatePayload() },
    { ref: architecture, logicalType: 'design-brief', payload: gatePayload() },
    { ref: testStrategy, logicalType: 'test-case', payload: gatePayload() },
    {
      ref: policy,
      logicalType: 'execution-policy-profile',
      payload: {
        policyId: 'scoped-work-auto',
        evaluator: { id: 'sdlc-u1-evaluator', version: '1.0.0' },
        eligibility: {
          allowAutoDispatch: true,
          gates: [
            { id: 'requirements', logicalType: 'requirement' },
            { id: 'architecture', logicalType: 'design-brief' },
            { id: 'testStrategy', logicalType: 'test-case' },
          ],
          childQuestions: { requireAllAnswered: true },
        },
      },
    },
  ].map((value) => ({ ...value, ...(overrides[value.ref.logicalId] as object ?? {}) }));
  const byKey = new Map(values.map((value) => [key(value.ref), value]));
  return { getExact: async (value: typeof work) => byKey.get(key(value)) ?? null, listIncoming: async () => [] };
}

function key(value: typeof work) {
  return `${value.namespace}:${value.logicalId}:${value.recordId}:${value.version}`;
}

describe('SDLC eligible scoped-work U1 readiness provider', () => {
  it('maps a complete exact work item and returns policy-selected auto-dispatch with provenance', async () => {
    const resolved = await sdlcEligibleScopedWorkTargetProvider.resolveTarget(workRecord());
    expect(resolved).toMatchObject({
      providerId: 'sdlc.eligible-scoped-work',
      providerVersion: '1.0.0',
      target: work,
      repositoryScope: { repository, branch: 'main' },
    });

    const result = await sdlcEligibleScopedWorkReadinessProvider.evaluateReadiness(target, records());
    expect(result).toMatchObject({
      outcome: 'auto-dispatch',
      policy: { id: 'scoped-work-auto', version: '2' },
      evaluator: { id: 'sdlc-u1-evaluator', version: '1.0.0' },
      schedulingHint: { priority: 0 },
    });
    expect(result.inputDigest).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(result.reasons).toEqual([]);
  });

  it('requires every declared gate to carry matching ready/current/authorized owner-scope state', async () => {
    const result = await sdlcEligibleScopedWorkReadinessProvider.evaluateReadiness(target, records({
      requirement: { payload: { kind: 'functional', status: 'active' } },
      'design-brief': { payload: { findings: [] } },
      'test-case': { payload: { steps: [] } },
    }));
    expect(result).toMatchObject({ outcome: 'stale' });
    expect(result.reasons.map((entry) => entry.code)).toEqual([
      'REQUIREMENTS_NOT_AUTHORIZED',
      'REQUIREMENTS_OWNER_SCOPE_MISMATCH',
      'REQUIREMENTS_STALE',
      'ARCHITECTURE_NOT_AUTHORIZED',
      'ARCHITECTURE_OWNER_SCOPE_MISMATCH',
      'ARCHITECTURE_STALE',
      'TESTSTRATEGY_NOT_AUTHORIZED',
      'TESTSTRATEGY_OWNER_SCOPE_MISMATCH',
      'TESTSTRATEGY_STALE',
    ]);
  });

  it('preserves a validated opaque implementor execution requirement for capability-aware claims', async () => {
    const resolved = await sdlcEligibleScopedWorkTargetProvider.resolveTarget(workRecord({ extensions: { 'sdlc.eligible-scoped-work': extension({ executionRequirement }) } }));
    expect(resolved).toMatchObject({ executionRequirement: { profileId: 'sdlc.hello-world-implementor@1', profileDeclarationVersion: 1, requiredCapabilityIds: executionRequirement.requiredCapabilityIds, providerId: 'sdlc.eligible-scoped-work', providerVersion: '1.0.0' } });
    const result = await sdlcEligibleScopedWorkReadinessProvider.evaluateReadiness({ ...target, executionRequirement: resolved?.executionRequirement }, records());
    expect(result.executionRequirement).toMatchObject({ profileId: 'sdlc.hello-world-implementor@1', profileDeclarationVersion: 1, requiredCapabilityIds: executionRequirement.requiredCapabilityIds });
  });

  it('rejects malformed execution requirements without widening target authority', async () => {
    await expect(sdlcEligibleScopedWorkTargetProvider.resolveTarget(workRecord({ extensions: { 'sdlc.eligible-scoped-work': extension({ executionRequirement: { ...executionRequirement, requirementDigest: 'bad' } }) } }))).resolves.toBeNull();
  });

  it.each([
    ['requirements', 'requirement', 'REQUIREMENTS_NOT_READY'],
    ['architecture', 'design-brief', 'ARCHITECTURE_NOT_READY'],
    ['testStrategy', 'test-case', 'TESTSTRATEGY_NOT_READY'],
  ])('evaluates the %s gate independently', async (gate, logicalType, reason) => {
    const result = await sdlcEligibleScopedWorkReadinessProvider.evaluateReadiness(target, records({
      [logicalType]: { payload: gatePayload({ state: 'draft' }) },
    }));
    expect(result.outcome).toBe('blocked');
    expect(result.reasons.map((entry) => entry.code)).toContain(reason);
  });

  it('fails closed for raw intent, missing exact inputs, incompatible types, and owner/scope mismatches', async () => {
    await expect(sdlcEligibleScopedWorkReadinessProvider.evaluateReadiness(target, {
      getExact: async (value) => value.logicalId === 'work-item' ? workRecord({ extensions: {} }) : null,
    })).resolves.toMatchObject({ outcome: 'blocked', reasons: [{ code: 'RAW_INTENT_NOT_ELIGIBLE' }] });

    await expect(sdlcEligibleScopedWorkReadinessProvider.evaluateReadiness(target, {
      getExact: async (value) => value.logicalId === 'test-case' ? null : records().getExact(value),
    })).resolves.toMatchObject({ outcome: 'unverifiable', reasons: [{ code: 'EXACT_INPUT_UNRESOLVABLE' }] });

    await expect(sdlcEligibleScopedWorkReadinessProvider.evaluateReadiness(target, records({
      'design-brief': { logicalType: 'requirement' },
    }))).resolves.toMatchObject({ outcome: 'blocked', reasons: [{ code: 'ARCHITECTURE_INPUT_TYPE_INVALID' }] });

    const mismatchedOwner = { ...owner, id: 'different-owner' };
    await expect(sdlcEligibleScopedWorkReadinessProvider.evaluateReadiness(target, records({
      requirement: { payload: gatePayload({ owner: mismatchedOwner }) },
    }))).resolves.toMatchObject({ outcome: 'blocked', reasons: [{ code: 'REQUIREMENTS_OWNER_SCOPE_MISMATCH' }] });
  });

  it('blocks an unanswered clarification child linked through the generic incoming relationship read', async () => {
    const question = ref('clarification');
    const view = records();
    const originalGet = view.getExact;
    const result = await sdlcEligibleScopedWorkReadinessProvider.evaluateReadiness(target, {
      getExact: async (value) => value.logicalId === 'clarification'
        ? { ref: question, logicalType: 'clarification-request', payload: { questions: [{ questionId: 'language', state: 'open' }] } }
        : originalGet(value),
      listIncoming: async () => [{ predicate: 'clarifies', ref: question }],
    });
    expect(result).toMatchObject({ outcome: 'blocked', reasons: [{ code: 'CHILD_QUESTION_UNANSWERED' }] });
  });

  it('orders reasons deterministically and invalidates only dependent exact targets', async () => {
    const view = records({
      requirement: { payload: gatePayload({ authorized: false }) },
      'design-brief': { payload: gatePayload({ current: false }) },
    });
    const withRelationships = { ...view, listIncoming: async () => [] };
    const first = await sdlcEligibleScopedWorkReadinessProvider.evaluateReadiness(target, withRelationships);
    const second = await sdlcEligibleScopedWorkReadinessProvider.evaluateReadiness(target, withRelationships);
    expect(first.inputDigest).toBe(second.inputDigest);
    expect(first.reasons.map((entry) => entry.code)).toEqual([
      'REQUIREMENTS_NOT_AUTHORIZED',
      'ARCHITECTURE_STALE',
    ]);

    await expect(sdlcEligibleScopedWorkReadinessProvider.findDirtyTargets({
      reasonCode: 'READINESS_INPUT_CHANGED',
      changedRefs: [architecture],
    })).resolves.toEqual([work]);
    await expect(sdlcEligibleScopedWorkReadinessProvider.evaluateReadiness(target, withRelationships)).resolves.toMatchObject({
      outcome: 'stale',
      reasons: [{ code: 'CITED_INPUT_CHANGED' }],
    });
  });
});
