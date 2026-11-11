import { describe, expect, it } from 'vitest';

import { createSdlcPlannedCommitReadinessProvider } from '../../src/SdlcPlannedCommitReadinessProvider.mjs';

const digest = `sha256:${'a'.repeat(64)}`;
const ref = (logicalId: string, version = 1) => Object.freeze({ namespace: 'team', logicalId, recordId: `${logicalId}-v${version}`, version });
const planned = ref('planned-commit'); const parent = ref('work-item'); const requirement = ref('requirement'); const test = ref('test-case'); const repository = ref('repository'); const snapshot = ref('snapshot'); const policy = ref('policy', 2); const pack = ref('package'); const brief = ref('brief'); const predecessor = ref('predecessor'); const decision = ref('decision'); const clarification = ref('clarification'); const context = ref('instruction-pack');
const target = Object.freeze({ providerId: 'sdlc.planned-commit', providerVersion: '1.0.0', target: planned, versionDigest: digest, repositoryScope: { repository, branch: 'main' } });
const plannedPayload = (overrides: Record<string, unknown> = {}) => ({ status: 'planned', parentWorkItem: parent, acceptanceCriteria: [{ requirement, criterionId: 'AC-1' }], plannedTests: [{ test, stepId: 'STEP-1' }], predecessors: [predecessor], repository, branch: 'main', baseSnapshot: snapshot, executionPolicy: policy, executionPackage: pack, readinessInputs: { decisions: [decision], clarifications: [clarification], contexts: [context] }, ...overrides });
const records = (overrides: Record<string, unknown> = {}) => {
  const values = [
    { ref: planned, logicalType: 'planned-commit', payload: plannedPayload() }, { ref: parent, logicalType: 'work-item', payload: {} }, { ref: requirement, logicalType: 'requirement', payload: {} }, { ref: test, logicalType: 'test-case', payload: {} }, { ref: repository, logicalType: 'repository', payload: {} }, { ref: snapshot, logicalType: 'code-snapshot', payload: {} },
    { ref: policy, logicalType: 'execution-policy-profile', payload: { policyId: 'main-auto', minimumConfidence: 0.8, approvalMode: 'auto-eligible', requiredArtifacts: ['design-brief', 'execution-package'], evaluator: { id: 'sdlc-readiness', version: '1' } } },
    { ref: pack, logicalType: 'execution-package', payload: { plannedCommit: planned, designBrief: brief, policy, validationCheckpoints: [test], inferenceProvenance: [{ producer: 'planner', version: '1', inputDigest: digest, uncertainty: 'low ambiguity', confidence: 0.9, disposition: 'informational' }] } },
    { ref: brief, logicalType: 'design-brief', payload: { plannedCommit: planned, repository, baseSnapshot: snapshot } }, { ref: predecessor, logicalType: 'planned-commit', payload: {} }, { ref: decision, logicalType: 'decision', payload: {} }, { ref: clarification, logicalType: 'clarification-request', payload: {} }, { ref: context, logicalType: 'instruction-pack', payload: {} },
  ].map((value) => ({ ...value, ...(overrides[value.ref.logicalId] as object ?? {}) }));
  const byKey = new Map(values.map((value) => [`${value.ref.logicalId}:${value.ref.recordId}:${value.ref.version}`, value]));
  return { getExact: async (value: typeof planned) => byKey.get(`${value.logicalId}:${value.recordId}:${value.version}`) ?? null };
};

describe('SDLC planned-commit readiness provider', () => {
  it('returns reproducible policy-selected auto-dispatch with ordered provenance and scheduling hint', async () => {
    const provider = createSdlcPlannedCommitReadinessProvider(); const view = records();
    const first = await provider.evaluateReadiness(target, view); const second = await provider.evaluateReadiness(target, view);
    expect(first).toMatchObject({ outcome: 'auto-dispatch', policy: { id: 'main-auto', version: '2' }, evaluator: { id: 'sdlc-readiness', version: '1' }, schedulingHint: { priority: 0, tieBreaker: 'team:planned-commit:planned-commit-v1:1' } });
    expect(first.inputDigest).toBe(second.inputDigest); expect(first.inference).toEqual([expect.objectContaining({ producer: 'planner', profileVersion: '1', uncertainty: 'low ambiguity' })]);
  });

  it('keeps a deterministic hard block ahead of an otherwise high inference signal', async () => {
    const provider = createSdlcPlannedCommitReadinessProvider(); const view = records({ 'planned-commit': { payload: plannedPayload({ status: 'draft' }) } });
    const result = await provider.evaluateReadiness(target, view);
    expect(result.outcome).toBe('blocked'); expect(result.reasons.map((reason) => reason.code)).toEqual(['PLANNED_COMMIT_NOT_PLANNED']);
  });

  it('escalates low attributed confidence only after exact hard inputs are valid', async () => {
    const provider = createSdlcPlannedCommitReadinessProvider(); const view = records({ package: { payload: { plannedCommit: planned, designBrief: brief, policy, validationCheckpoints: [test], inferenceProvenance: [{ producer: 'planner', version: '1', inputDigest: digest, uncertainty: 'ambiguous boundary', confidence: 0.5, disposition: 'requires-human-review' }] } } });
    await expect(provider.evaluateReadiness(target, view)).resolves.toMatchObject({ outcome: 'needs-more-design', reasons: [{ code: 'INFERENCE_CONFIDENCE_BELOW_POLICY' }] });
  });

  it('reports absent exact input as unverifiable, then marks only dependent targets stale after a notification', async () => {
    const provider = createSdlcPlannedCommitReadinessProvider();
    const incomplete = records();
    await expect(provider.evaluateReadiness(target, { getExact: async (value) => value.logicalId === 'requirement' ? null : incomplete.getExact(value) })).resolves.toMatchObject({ outcome: 'unverifiable', reasons: [{ code: 'EXACT_INPUT_UNRESOLVABLE' }] });
    const complete = records(); await provider.evaluateReadiness(target, complete);
    await expect(provider.findDirtyTargets({ changedRefs: [decision, clarification, context, requirement, test, pack, policy, snapshot, predecessor], reasonCode: 'READINESS_INPUT_CHANGED' })).resolves.toEqual([planned]);
    await expect(provider.evaluateReadiness(target, complete)).resolves.toMatchObject({ outcome: 'stale', reasons: [{ code: 'CITED_INPUT_CHANGED' }] });
  });
});