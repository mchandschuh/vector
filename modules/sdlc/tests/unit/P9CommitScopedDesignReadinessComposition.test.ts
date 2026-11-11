import { describe, expect, it } from 'vitest';

import { createFocusedRoleCommands } from '../../src/FocusedRoleCommands.mjs';
import { sdlcFocusedRoleProviders } from '../../src/FocusedRoleProviders.mjs';
import { sdlcPlannedCommitContextProvider } from '../../src/SdlcPlannedCommitContextProvider.mjs';
import { createSdlcPlannedCommitReadinessProvider } from '../../src/SdlcPlannedCommitReadinessProvider.mjs';
import { sdlcPlannedCommitTargetProvider } from '../../src/SdlcPlannedCommitTargetProvider.mjs';

const digest = `sha256:${'a'.repeat(64)}`;
const ref = (logicalId: string, version = 1) => Object.freeze({
  namespace: 'p978-test',
  logicalId,
  recordId: `${logicalId}-v${version}`,
  version,
});

const planned = ref('planned-commit');
const parent = ref('work-item');
const requirement = ref('requirement');
const criterion = ref('criterion');
const designSpec = ref('design-spec');
const designBrief = ref('design-brief');
const testCase = ref('test-case');
const predecessor = ref('predecessor');
const repository = ref('repository');
const snapshot = ref('base-snapshot');
const policy = ref('execution-policy');
const pack = ref('execution-package');
const context = ref('instruction-pack');

const targetInput = Object.freeze({
  namespace: planned.namespace,
  logicalId: planned.logicalId,
  recordId: planned.recordId,
  version: planned.version,
  repositoryRef: repository,
  branch: 'main',
});

const explorerInput = Object.freeze({
  ready: true,
  target: targetInput,
  mapping: { criterionId: 'AC-1', invariantId: 'INV-1', testStepId: 'STEP-1' },
  exactRefs: [requirement, criterion, designSpec, testCase, repository, snapshot],
  provenance: { producer: 'p9-78-test', version: '1', inputDigest: digest },
  citations: [{ ref: 'src/example.ts', line: 1 }],
  questions: [],
});

const plannedPayload = {
  status: 'planned',
  parentWorkItem: parent,
  acceptanceCriteria: [{ requirement, criterionId: 'AC-1' }],
  plannedTests: [{ test: testCase, stepId: 'STEP-1' }],
  predecessors: [predecessor],
  rollbackBoundary: { description: 'Revert the bounded change.' },
  repository,
  branch: 'main',
  baseSnapshot: snapshot,
  executionPolicy: policy,
  executionPackage: pack,
  readinessInputs: { decisions: [], clarifications: [], contexts: [context] },
  completionPolicy: 'candidate-review-required',
};

function records(overrides: Record<string, any> = {}) {
  const values = [
    { ref: planned, logicalType: 'planned-commit', title: 'Exact planned commit', payload: plannedPayload },
    { ref: parent, logicalType: 'work-item', payload: {} },
    { ref: requirement, logicalType: 'requirement', payload: {} },
    { ref: criterion, logicalType: 'criterion', payload: {} },
    { ref: designSpec, logicalType: 'design-spec', payload: {} },
    { ref: testCase, logicalType: 'test-case', payload: {} },
    { ref: predecessor, logicalType: 'planned-commit', payload: {} },
    { ref: repository, logicalType: 'repository', payload: {} },
    { ref: snapshot, logicalType: 'code-snapshot', payload: {} },
    {
      ref: policy,
      logicalType: 'execution-policy-profile',
      payload: {
        policyId: 'p978-auto',
        minimumConfidence: 0.8,
        approvalMode: 'auto-eligible',
        requiredArtifacts: ['design-brief', 'execution-package'],
        evaluator: { id: 'sdlc-readiness', version: '1' },
        budgets: { maxTokens: 100 },
      },
    },
    {
      ref: pack,
      logicalType: 'execution-package',
      payload: {
        plannedCommit: planned,
        designBrief,
        policy,
        inputDigest: digest,
        instructions: ['Apply the bounded change.'],
        validationCheckpoints: [testCase],
        stopContract: 'Stop when exact inputs change.',
        inferenceProvenance: [{ producer: 'p978-test', version: '1', inputDigest: digest, uncertainty: 'low', confidence: 0.95, disposition: 'informational' }],
      },
    },
    {
      ref: designBrief,
      logicalType: 'design-brief',
      payload: { plannedCommit: planned, repository, baseSnapshot: snapshot, findings: [{ id: 'F-1', summary: 'Bounded design.' }] },
    },
    { ref: context, logicalType: 'instruction-pack', payload: {} },
  ].map((value) => ({ ...value, ...(overrides[value.ref.logicalId] ?? {}) }));
  const byKey = new Map(values.map((value) => [key(value.ref), value]));
  return {
    getExact: async (value: typeof planned) => byKey.get(key(value)) ?? null,
  };
}

function key(value: typeof planned) {
  return `${value.namespace}:${value.logicalId}:${value.recordId}:${value.version}`;
}

describe('P9-78 existing commit-scoped design and P6 readiness composition', () => {
  it('routes the existing explorer proposal into exact P6 target, context, and readiness providers', async () => {
    const explorerCommand = createFocusedRoleCommands().find((command) => command.name === 'sdlc role explore-design');
    expect(explorerCommand).toBeDefined();

    const proposal = await explorerCommand!.run(explorerInput);
    const target = await sdlcPlannedCommitTargetProvider.resolveTarget({ ref: planned, logicalType: 'planned-commit', payload: plannedPayload });
    const view = records();
    const contextResult = await sdlcPlannedCommitContextProvider.compileContext(target!, view);
    const readinessProvider = createSdlcPlannedCommitReadinessProvider();
    const readiness = await readinessProvider.evaluateReadiness(target!, view);

    expect(proposal).toMatchObject({ status: 'proposal', target: targetInput, provenance: explorerInput.provenance });
    expect(proposal.exactRefs).toEqual(explorerInput.exactRefs);
    expect(target).toMatchObject({ target: planned, repositoryScope: { repository, branch: 'main' } });
    expect(target!.versionDigest).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(contextResult).toMatchObject({ status: 'compiled', packageRef: pack, policyRef: policy });
    expect(contextResult.inputRefs).toContain(designBrief);
    expect(readiness).toMatchObject({ outcome: 'auto-dispatch', policy: { id: 'p978-auto' } });
    expect((proposal as any).exactRefs).toContain(designSpec);
    expect(contextResult.inputRefs).toContain(designBrief);
    expect(designSpec).not.toEqual(designBrief);
    expect(proposal).not.toHaveProperty('finalized');
    expect(proposal).not.toHaveProperty('executionEvidence');
  });

  it('keeps missing and stale exact inputs fail-closed without changing the proposal', async () => {
    const view = records();
    const target = await sdlcPlannedCommitTargetProvider.resolveTarget({ ref: planned, logicalType: 'planned-commit', payload: plannedPayload });
    const readinessProvider = createSdlcPlannedCommitReadinessProvider();
    const first = await readinessProvider.evaluateReadiness(target!, view);
    const dirty = await readinessProvider.findDirtyTargets({ changedRefs: [designBrief], reasonCode: 'READINESS_INPUT_CHANGED' });
    const stale = await readinessProvider.evaluateReadiness(target!, view);
    const missing = await readinessProvider.evaluateReadiness(target!, { getExact: async (value) => value.logicalId === 'design-brief' ? null : view.getExact(value) });
    const proposal = sdlcFocusedRoleProviders.explorer.propose(explorerInput);

    expect(first.outcome).toBe('auto-dispatch');
    expect(dirty).toEqual([planned]);
    expect(stale).toMatchObject({ outcome: 'stale', reasons: [{ code: 'CITED_INPUT_CHANGED' }] });
    expect(missing).toMatchObject({ outcome: 'unverifiable', reasons: [{ code: 'EXACT_INPUT_UNRESOLVABLE' }] });
    expect(proposal.status).toBe('proposal');
    expect(proposal.provenance).toEqual(explorerInput.provenance);
  });

  it('rejects authority escalation and exact-scope loss at the existing explorer boundary', () => {
    expect(sdlcFocusedRoleProviders.explorer.propose({ ...explorerInput, execute: true })).toMatchObject({ status: 'rejected', reasons: ['ROLE_AUTHORITY_FORBIDDEN'] });
    expect(sdlcFocusedRoleProviders.explorer.propose({ ...explorerInput, target: { ...targetInput, branch: '' } })).toMatchObject({ status: 'rejected', reasons: ['EXACT_TARGET_SCOPE_REQUIRED'] });
    expect(sdlcFocusedRoleProviders.explorer.propose({ ...explorerInput, ready: false })).toMatchObject({ status: 'rejected', reasons: ['UPSTREAM_ELIGIBILITY_REQUIRED'] });
  });
});