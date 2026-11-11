import { describe, expect, it, vi } from 'vitest';
import { createGraphAnswerCompositionCommands } from '../../src/GraphAnswerCompositionCommands.mjs';
import { createGraphContextSufficiencyCommands } from '../../src/GraphContextSufficiencyCommands.mjs';
import { createAmbiguityDispositionCommands } from '../../src/AmbiguityDispositionCommands.mjs';
import { createSemanticQuestionEquivalenceCommands } from '../../src/SemanticQuestionEquivalenceCommands.mjs';
import { createQuestionPlanningCommands } from '../../src/QuestionPlanningCommands.mjs';
import { createClarificationCommands } from '../../src/ClarificationCommands.mjs';
import { HumanClarificationAnswerService } from '../../src/HumanClarificationAnswerService.mjs';
import { RequirementFinalizationService } from '../../src/RequirementFinalizationService.mjs';
import { createRequirementsReadyCommands } from '../../src/RequirementsReadyCommands.mjs';
import { WorkflowReconciliationService } from '../../../../src/core/workflow/WorkflowReconciliationService.js';
import type { WorkflowTarget, WorkflowTargetRegistration, WorkflowTargetRegistrationRepository, WorkflowReadinessFacade, WorkflowProjectionRepository, WorkflowConditionNotificationRepository } from '../../../../src/core/workflow/contracts.js';

const digest = `sha256:${'a'.repeat(64)}`;
const ref = (logicalId: string, version = 1, namespace = 'team') => ({ namespace, logicalId, recordId: `${logicalId}-v${version}`, version });

const graphAnswer = (overrides: Record<string, unknown> = {}) => ({
  state: 'answered',
  question: { anchor: 'feature.reader', namespace: 'team' },
  sources: [{ namespace: 'team', logicalId: 'feature.reader', logicalType: 'feature' }],
  provenance: { source: 'CurrentContextService', warnings: [] },
  authority: { isHumanDecision: false, isApproval: false, isReadinessOverride: false, isAcceptance: false },
  ...overrides,
});

const issue = (overrides: Record<string, unknown> = {}) => ({
  ref: ref('issue.reader'),
  kind: 'ambiguity',
  humanDecisionRequired: false,
  affectedRefs: [ref('feature.reader')],
  requiredSourceLogicalIds: ['feature.reader'],
  ...overrides,
});

const policy = { id: 'phase09-ambiguity', version: '1.0.0', digest, allowNonMaterialDefault: true, allowBoundedMoreAnalysis: true };

const target = (logicalId: string): WorkflowTarget => ({
  providerId: 'sdlc.requirements-ready',
  providerVersion: '1.0.0',
  target: ref(logicalId),
  versionDigest: digest,
  repositoryScope: { repository: ref('repository.reader'), branch: 'main' },
});

function answerInput(overrides: Record<string, unknown> = {}) {
  return {
    clarificationRef: ref('clarification.reader'),
    targetRef: ref('requirement.reader'),
    questionId: 'language',
    expectedVersion: 1,
    waitRef: ref('wait.reader'),
    waitId: 'wait-reader',
    attemptId: 'attempt-reader',
    condition: { conditionId: 'human-language', conditionVersion: '1', conditionDigest: digest },
    actor: { kind: 'human', id: 'product-owner' },
    answer: 'javascript',
    selectedLanguage: 'javascript',
    sourceAuthority: 'human-ui',
    sourceIdempotencyKey: 'answer-reader-1',
    predecessorRefs: { workItem: ref('work.reader'), requirement: ref('requirement.reader'), tests: [ref('test.reader')], policy: ref('policy.reader') },
    successorInputs: {
      repository: ref('repository.reader'),
      policy: ref('policy.reader'),
      designBrief: ref('brief.reader'),
      baseSnapshot: ref('snapshot.reader'),
      contexts: [ref('context.reader')],
      branch: 'main',
      criterionId: 'AC-1-reader',
      instructions: ['Apply the accepted language choice.'],
      stopContract: 'Stop if exact inputs change.',
      changeBoundary: { locators: ['src/**'] },
      rollbackBoundary: { description: 'Revert the successor.' },
      completionPolicy: 'candidate-review-required',
      stepIds: ['STEP-reader'],
    },
    languagePolicy: { selected: 'javascript', aliases: ['javascript', 'js'] },
    ...overrides,
  };
}

function answerFixture() {
  let currentVersion = 1;
  let currentRecordId = 'clarification.reader-v1';
  let record: any = {
    namespace: 'team', logicalId: 'clarification.reader', logicalType: 'clarification-request', recordId: currentRecordId, version: 1, currentRecordId, currentVersion,
    payload: {
      status: 'open', intendedAnswerer: { kind: 'human', id: 'product-owner' },
      questions: [{ questionId: 'language', state: 'open', allowedAnswers: ['javascript', 'python'] }],
      extensions: {
        'sdlc.agent-clarification': { waitRef: ref('wait.reader') },
        'sdlc.clarification-workflow': { languagePolicy: { selected: 'javascript', aliases: ['javascript', 'js'] } },
      },
    },
  };
  const updates: unknown[] = [];
  const records = {
    get: vi.fn(async () => record),
    update: vi.fn(async (_logicalId: string, value: { expectedVersion: number; payload: unknown }) => {
      expect(value.expectedVersion).toBe(currentVersion);
      currentVersion += 1;
      currentRecordId = `clarification.reader-v${currentVersion}`;
      record = { ...record, recordId: currentRecordId, version: currentVersion, currentRecordId, currentVersion, payload: value.payload };
      updates.push(value);
      return record;
    }),
  };
  let waitSatisfied = false;
  const waits = {
    get: vi.fn(async () => ({ waitId: 'wait-reader', attemptId: 'attempt-reader', state: waitSatisfied ? 'satisfied' : 'waiting', condition: answerInput().condition })),
    satisfy: vi.fn(async (value: any) => { waitSatisfied = true; return { waitId: value.waitId, attemptId: value.attemptId, state: 'satisfied', condition: value.condition }; }),
  };
  const reconciliation = { reconcileBatch: vi.fn(async () => ({ processedTargets: 1, items: [{ status: 'unchanged' }] })) };
  const successor = { materialize: vi.fn(async () => ({ status: 'created', workItemRef: ref('successor.reader'), packageRef: ref('package.reader'), targetRef: ref('plan.reader') })) };
  return { records, waits, reconciliation, successor, service: new HumanClarificationAnswerService(records, waits, reconciliation, successor), get record() { return record; }, updates };
}

describe('P9-43 repository-bound progressive requirement-discovery composition', () => {
  it('composes repository-bound graph evidence into one targeted material question and preserves a safe no-question path', async () => {
    const compose = createGraphAnswerCompositionCommands()[0];
    const classify = createGraphContextSufficiencyCommands()[0];
    const disposition = createAmbiguityDispositionCommands()[0];
    const equivalence = createSemanticQuestionEquivalenceCommands()[0];
    const planner = createQuestionPlanningCommands()[0];

    const composed = await compose.run({ anchor: 'feature.reader', predicates: ['references'], maxDepth: 2, issueRefs: [ref('issue.reader')], affectedRefs: [ref('feature.reader')] }, {
      namespace: 'team',
      currentContext: { get: async () => ({ anchor: 'feature.reader', records: [{ logicalId: 'feature.reader', logicalType: 'feature', title: 'Reader', summary: 'Read a book.', includedBecause: 'anchor' }], paths: [], warnings: [], truncated: [], bounds: { maxDepth: 2, maxNodes: 10, maxPaths: 10 } }) },
    });
    const materialIssue = issue({ humanDecisionRequired: true });
    const classification = await classify.run({ issue: materialIssue, graphAnswer: composed.result });
    const materialDisposition = await disposition.run({ classification, issue: { ...materialIssue, materiality: 'blocking', namedHumanAuthority: { kind: 'human', id: 'product-owner' }, boundedQuestion: true, affectedGates: ['requirements-ready'], safeDefaultAvailable: false }, policy });
    const key = await equivalence.run({ issueKind: 'ambiguity', decisionTarget: 'language', requestedField: 'implementation language', affectedRefs: [ref('feature.reader')], answerDomain: 'choice', policyVersion: 'phase09-ambiguity@1.0.0', prompt: 'Which implementation language should this requirement target?' });
    const plan = await planner.run({ candidates: [{ equivalenceKey: key.equivalenceKey, questionId: 'language', issueKind: 'ambiguity', decisionTarget: 'language', affectedRefs: [ref('feature.reader')], dependsOn: [], blockedWork: 5, risk: 3, irreversibility: 2, informationValue: 4, status: 'open' }], existingQuestions: [], budget: { maxQuestions: 1, maxBatchSize: 1 } });

    const safeClassification = await classify.run({ issue: issue({ humanDecisionRequired: false }), graphAnswer: composed.result });
    const safeDisposition = await disposition.run({ classification: { ...safeClassification, state: 'sufficient', reasons: ['EXACT_ISSUE_CONTEXT_MATCH'] }, issue: { ...materialIssue, materiality: 'non-blocking', humanDecisionRequired: false, namedHumanAuthority: { kind: 'human', id: 'product-owner' }, boundedQuestion: true, affectedGates: ['requirements-ready'], safeDefaultAvailable: true }, policy });

    expect(composed.result).toMatchObject({ state: 'answered', authority: { isApproval: false, isAcceptance: false } });
    expect(classification.state).toBe('human-decision');
    expect(materialDisposition).toMatchObject({ disposition: 'ask-human', authoritative: false, createsQuestion: false, persists: false });
    expect(plan).toMatchObject({ status: 'planned', orderedQuestionIds: ['language'], authoritative: false, persisted: false, createsQuestions: false });
    expect(safeDisposition).toMatchObject({ disposition: 'explicit-safe-default', authoritative: false, appliesDefault: false, resolvesIssue: false });
  });

  it('creates one exact clarification, accepts only the intended human, and preserves successor provenance across replay and rejection', async () => {
    const fixture = answerFixture();
    const clarify = createClarificationCommands()[0];
    const created = await clarify.run({ title: 'Reader implementation language', questions: [{ id: 'language', prompt: 'Which implementation language should the requirement target?', affectedRefs: [ref('requirement.reader')], blocksGates: ['requirements-ready'] }], actor: { kind: 'service', id: 'p9-43-test' }, intendedAnswerer: { kind: 'human', id: 'product-owner' } }, {
      namespace: 'team',
      clock: { now: () => new Date('2026-09-23T00:00:00.000Z') },
      records: { create: vi.fn(async (value: any) => value) },
    });
    expect(created).toMatchObject({ status: 'open', persisted: true });

    const accepted = await fixture.service.answer(answerInput());
    const replay = await fixture.service.answer(answerInput());
    await expect(fixture.service.answer(answerInput({ answer: 'python' }))).rejects.toMatchObject({ code: 'SDLC_CLARIFICATION_SOURCE_CONFLICT' });

    expect(accepted.status).toBe('created');
    expect(accepted.answerRef).toEqual(ref('clarification.reader', 2));
    expect(accepted.successor.targetRef).toEqual(ref('plan.reader'));
    expect(fixture.record.payload.questions[0].answer).toMatchObject({ answeredBy: { kind: 'human', id: 'product-owner' }, language: 'javascript' });
    expect(replay).toMatchObject({ status: 'unchanged', readiness: { replayed: true } });
    expect(fixture.successor.materialize).toHaveBeenCalledOnce();
    expect(fixture.waits.satisfy).toHaveBeenCalledOnce();
    expect(fixture.reconciliation.reconcileBatch).toHaveBeenCalledOnce();
    expect(fixture.updates).toHaveLength(2);
  });

  it.each([
    ['agent actor', { actor: { kind: 'agent', id: 'planner' } }, 'SDLC_CLARIFICATION_HUMAN_REQUIRED'],
    ['wrong human', { actor: { kind: 'human', id: 'other-owner' } }, 'SDLC_CLARIFICATION_HUMAN_AUTHORITY_MISMATCH'],
    ['stale expected version', { expectedVersion: 2, sourceIdempotencyKey: 'stale-answer' }, 'SDLC_CLARIFICATION_VERSION_CONFLICT'],
  ])('rejects %s before changing clarification, wait, successor, or readiness state', async (_name, overrides, code) => {
    const fixture = answerFixture();
    await expect(fixture.service.answer(answerInput(overrides))).rejects.toMatchObject({ code });
    expect(fixture.updates).toHaveLength(0);
    expect(fixture.waits.satisfy).not.toHaveBeenCalled();
    expect(fixture.successor.materialize).not.toHaveBeenCalled();
    expect(fixture.reconciliation.reconcileBatch).not.toHaveBeenCalled();
  });

  it('dirties only the exact repository-bound dependent and then evaluates current finalized requirement citations', async () => {
    const source = { ...target('source.reader'), sourceIdempotencyKey: 'source', registeredAt: '2026-09-23T00:00:00.000Z' } as WorkflowTargetRegistration;
    const affected = { ...target('affected.reader'), sourceIdempotencyKey: 'affected', registeredAt: '2026-09-23T00:00:00.000Z' } as WorkflowTargetRegistration;
    const unrelated = { ...target('unrelated.reader'), sourceIdempotencyKey: 'unrelated', registeredAt: '2026-09-23T00:00:00.000Z' } as WorkflowTargetRegistration;
    const marked: string[] = [];
    const registrations: WorkflowTargetRegistrationRepository = { register: async () => { throw new Error('unused'); }, get: async (_provider, value) => [source, affected, unrelated].find((entry) => entry.target.logicalId === value.logicalId) ?? null, list: async () => [source, affected, unrelated] };
    const readiness: WorkflowReadinessFacade = { evaluate: async (value) => ({ target: value, outcome: 'auto-dispatch', inputDigest: digest, policy: { id: 'policy', version: '1' }, evaluator: { id: 'evaluator', version: '1' }, reasons: [] }), findDirtyTargets: async (_provider, notification) => notification.changedRefs.some((value) => value.logicalId === 'requirement.reader') ? [affected.target] : [] };
    const projections = { markDirty: async (value: WorkflowTarget) => { marked.push(value.target.logicalId); return { target: value, reasonCode: 'ACCEPTED_ANSWER', changedRefs: [ref('requirement.reader', 2)], markedAt: 'now' }; } } as unknown as WorkflowProjectionRepository;
    const notifications: WorkflowConditionNotificationRepository = { record: async (request) => ({ status: 'created', providerId: request.providerId, target: request.target, condition: request.condition, affectedTargets: request.affectedTargets, requestDigest: digest, recordedAt: 'now' }) };
    const reconciler = new WorkflowReconciliationService(registrations, readiness, projections, notifications);
    const dirty = await reconciler.acceptConditionSatisfied({ providerId: source.providerId, target: source.target, condition: { conditionId: 'human-answer', conditionVersion: '1', conditionDigest: digest }, reasonCode: 'ACCEPTED_ANSWER', changedRefs: [ref('requirement.reader', 2)], sourceAuthority: 'sdlc.human-answer', sourceIdempotencyKey: 'answer-reader-1:condition' });

    const requirement = ref('requirement.reader', 2);
    const product = ref('product.reader');
    const finalization = await new RequirementFinalizationService({
      getHistory: vi.fn(async (logicalId: string) => logicalId === 'requirement.reader' ? [{ ...ref('requirement.reader'), logicalType: 'requirement', isCurrent: true, payload: { status: 'draft' } }] : logicalId === 'product.reader' ? [{ ...product, logicalType: 'product', isCurrent: true, payload: { status: 'active' } }] : logicalId === 'intention.reader' ? [{ ...ref('intention.reader'), logicalType: 'intention', isCurrent: true }] : logicalId.startsWith('criterion-allocator:') ? [{ logicalType: 'criterion-allocator', isCurrent: true, payload: { allocations: [{ criterionId: 'AC-1-reader' }] } }] : []),
      get: vi.fn(),
    }, { execute: vi.fn(async () => ({ operationReceipts: [{ ref: 'requirement-successor', resultId: 'requirement.reader-v2' }] })) }).finalize({ requirementRef: ref('requirement.reader'), productRef: product, criteria: [{ id: 'AC-1-reader', statement: 'The reader can select a language.' }], sourceRefs: [ref('intention.reader')], authority: { kind: 'human', id: 'product-owner' }, sourceIdempotencyKey: 'finalize-reader-1' }, { namespace: 'team' });
    const ready = await createRequirementsReadyCommands()[0].run({ product: { ref: product, current: true, status: 'active' }, requirements: [{ ref: requirement, current: true, status: 'finalized', criteria: [{ id: 'AC-1-reader', statement: 'The reader can select a language.' }] }], planningIssues: [], riskEvaluation: { status: 'evaluated', disposition: 'continue', classification: 'low-risk', policy: { id: 'risk', version: '1', digest }, dependencyDigest: digest, authoritative: false, persistent: false }, governingPolicy: { id: 'requirements-ready', version: '1', digest }, evaluator: { id: 'requirements-ready-evaluator', version: '1', digest } }, {});

    expect(dirty).toMatchObject({ status: 'created', affectedTargets: [affected.target] });
    expect(marked).toEqual(['affected.reader']);
    expect(finalization).toMatchObject({ status: 'finalized', authoritative: true, requirement: { predecessor: ref('requirement.reader'), successorVersion: 2 } });
    expect(ready).toMatchObject({ status: 'ready', gate: 'requirements-ready', authoritative: false, persistent: false, repositoryBinding: false, workflowEligible: false });
    expect(ready.citations.requirements).toEqual([requirement]);
    await expect(new RequirementFinalizationService({ getHistory: vi.fn(async () => []), get: vi.fn() }, { execute: vi.fn() }).finalize({ requirementRef: ref('requirement.reader'), productRef: product, criteria: [{ id: 'AC-1-reader', statement: 'The reader can select a language.' }], sourceRefs: [ref('intention.reader')], authority: { kind: 'agent', id: 'planner' }, sourceIdempotencyKey: 'agent-finalize' }, { namespace: 'team' })).rejects.toMatchObject({ reasonCode: 'AUTHORITY_INVALID' });
  });
});