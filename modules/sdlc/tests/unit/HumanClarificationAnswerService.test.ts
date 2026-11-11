import { describe, expect, it, vi } from 'vitest';
import { HumanClarificationAnswerService } from '../../src/HumanClarificationAnswerService.mjs';

const digest = `sha256:${'a'.repeat(64)}`;
const ref = (logicalId: string, version = 1, recordId = `${logicalId}-v${version}`) => ({ namespace: 'team', logicalId, recordId, version });
const condition = { conditionId: 'human-language', conditionVersion: '1', conditionDigest: digest };

function input(overrides: Record<string, unknown> = {}) {
  return {
    clarificationRef: ref('clarification'), targetRef: ref('target'), questionId: 'language', expectedVersion: 1,
    waitRef: ref('wait'), waitId: 'wait-1', attemptId: 'attempt-1', condition,
    actor: { kind: 'human', id: 'owner' }, answer: 'js', selectedLanguage: 'js',
    sourceAuthority: 'human-ui', sourceIdempotencyKey: 'answer-1',
    predecessorRefs: { workItem: ref('work'), requirement: ref('requirement'), tests: [ref('test')], policy: ref('policy') },
    successorInputs: {
      repository: ref('repository'), policy: ref('policy'), designBrief: ref('brief'), baseSnapshot: ref('snapshot'),
      contexts: [ref('context')], branch: 'main', criterionId: 'AC-hello', instructions: ['Implement the selected language.'],
      stopContract: 'Stop if exact inputs change.', changeBoundary: { locators: ['src/**'] }, rollbackBoundary: { description: 'Revert the successor.' },
      completionPolicy: 'candidate-review-required', stepIds: ['STEP-hello'],
    },
    languagePolicy: { selected: 'javascript', aliases: ['javascript', 'js'] },
    ...overrides,
  };
}

function setup() {
  const clarification: any = {
    namespace: 'team', logicalId: 'clarification', logicalType: 'clarification-request', currentVersion: 1, currentRecordId: 'clarification-v1',
    payload: {
      status: 'open', intendedAnswerer: { kind: 'human', id: 'owner' },
      questions: [{ questionId: 'language', state: 'open', allowedAnswers: ['javascript', 'python'] }],
      provenance: 'agent:agent',
      extensions: { 'sdlc.agent-clarification': { waitRef: ref('wait') }, 'sdlc.clarification-workflow': { languagePolicy: { selected: 'javascript', aliases: ['javascript', 'js'] } } },
    },
  };
  const records: any = { clarification, created: [], updates: [], get: vi.fn(async (logicalId: string) => logicalId === 'clarification' ? records.clarification : null), create: vi.fn(async (value: any) => { const record = { ...value, namespace: value.namespace, logicalId: value.logicalId, recordId: `${value.logicalId}-v1`, version: 1, currentVersion: 1, currentRecordId: `${value.logicalId}-v1` }; records.created.push(record); return record; }), update: vi.fn(async (_logicalId: string, value: any) => { const version = records.clarification.currentVersion + 1; records.clarification = { ...records.clarification, currentVersion: version, currentRecordId: `clarification-v${version}`, payload: value.payload }; records.updates.push(value); return { logicalId: 'clarification', namespace: 'team', recordId: `clarification-v${version}`, version }; }) };
  const waits: any = { get: vi.fn(async () => ({ waitId: 'wait-1', attemptId: 'attempt-1', state: 'waiting', condition })), satisfy: vi.fn(async (value: any) => ({ waitId: value.waitId, attemptId: value.attemptId, state: 'satisfied', condition: value.condition })) };
  const reconciliation = { reconcileBatch: vi.fn(async () => ({ processedTargets: 1, items: [{ status: 'queued' }] })) };
  const successor = { materialize: vi.fn(async () => ({ status: 'created', workItemRef: ref('successor-work'), packageRef: ref('package'), targetRef: ref('plan') })) };
  return { service: new HumanClarificationAnswerService(records, waits, reconciliation, successor), records, waits, reconciliation, successor };
}

describe('HumanClarificationAnswerService', () => {
  it('accepts the intended human, preserves exact refs/policy through the successor, satisfies one wait, and delegates bounded reconciliation', async () => {
    const setupValue = setup();
    const result = await setupValue.service.answer(input());
    expect(result).toMatchObject({ status: 'created', condition: { state: 'satisfied' }, readiness: { status: 'pending' } });
    expect(setupValue.successor.materialize).toHaveBeenCalledOnce();
    expect(setupValue.successor.materialize.mock.calls[0][0]).toMatchObject({ selectedLanguage: 'javascript', clarificationRef: ref('clarification'), targetRef: ref('target'), predecessorRefs: input().predecessorRefs });
    expect(setupValue.waits.satisfy).toHaveBeenCalledOnce();
    expect(setupValue.waits.satisfy).toHaveBeenCalledWith(expect.objectContaining({ resumeAttempt: false }));
    expect(setupValue.reconciliation.reconcileBatch).toHaveBeenCalledWith({ maxTargets: 1, targetRefs: [ref('plan')], batchKey: 'answer-1:reconcile' });
    expect(setupValue.records.clarification.payload.questions[0].answer).toMatchObject({ answeredBy: { kind: 'human', id: 'owner' }, language: 'javascript' });
  });

  it.each([
    ['agent actor', { actor: { kind: 'agent', id: 'owner' } }, 'SDLC_CLARIFICATION_HUMAN_REQUIRED'],
    ['wrong human', { actor: { kind: 'human', id: 'other' } }, 'SDLC_CLARIFICATION_HUMAN_AUTHORITY_MISMATCH'],
    ['missing persisted question', { questionId: 'different-question' }, 'SDLC_CLARIFICATION_QUESTION_NOT_OPEN'],
    ['stale version', { expectedVersion: 2 }, 'SDLC_CLARIFICATION_VERSION_CONFLICT'],
    ['invalid language', { selectedLanguage: 'rust' }, 'SDLC_CLARIFICATION_LANGUAGE_INVALID'],
  ])('rejects %s before mutation', async (_name, overrides, code) => {
    const setupValue = setup();
    await expect(setupValue.service.answer(input(overrides))).rejects.toMatchObject({ code });
    expect(setupValue.successor.materialize).not.toHaveBeenCalled();
    expect(setupValue.waits.satisfy).not.toHaveBeenCalled();
    expect(setupValue.reconciliation.reconcileBatch).not.toHaveBeenCalled();
    expect(setupValue.records.updates).toHaveLength(0);
  });

  it('rejects cancelled/expired waits and does not mutate the clarification', async () => {
    const setupValue = setup();
    setupValue.waits.get.mockResolvedValue({ waitId: 'wait-1', attemptId: 'attempt-1', state: 'cancelled', condition });
    await expect(setupValue.service.answer(input())).rejects.toMatchObject({ code: 'SDLC_CLARIFICATION_WAIT_NOT_OPEN' });
    expect(setupValue.records.updates).toHaveLength(0);
    expect(setupValue.successor.materialize).not.toHaveBeenCalled();
  });

  it('replays the same answer without creating successors or satisfying the wait twice, but conflicts on changed input', async () => {
    const setupValue = setup();
    await setupValue.service.answer(input());
    setupValue.waits.get.mockResolvedValue({ waitId: 'wait-1', attemptId: 'attempt-1', state: 'satisfied', condition });
    const replay = await setupValue.service.answer(input());
    expect(replay.status).toBe('unchanged');
    expect(setupValue.successor.materialize).toHaveBeenCalledOnce();
    expect(setupValue.waits.satisfy).toHaveBeenCalledOnce();
    expect(setupValue.reconciliation.reconcileBatch).toHaveBeenCalledOnce();
    await expect(setupValue.service.answer(input({ answer: 'python' }))).rejects.toMatchObject({ code: 'SDLC_CLARIFICATION_SOURCE_CONFLICT' });
  });

  it('retains a pending answer receipt when condition delivery fails for bounded recovery', async () => {
    const setupValue = setup();
    setupValue.reconciliation.reconcileBatch.mockRejectedValueOnce(new Error('reconciliation unavailable'));
    await expect(setupValue.service.answer(input())).rejects.toThrow('reconciliation unavailable');
    expect(setupValue.records.clarification.payload.questions[0].answer).toMatchObject({ answeredBy: { kind: 'human', id: 'owner' } });
    expect(setupValue.records.clarification.payload.extensions['sdlc.human-answer'].answerRequests['answer-1'].reconciliationStatus).toBe('pending');
    expect(setupValue.successor.materialize).toHaveBeenCalledOnce();
  });

  it('does not expose direct queue, lease, session, or acceptance authority', async () => {
    const setupValue = setup();
    await expect(setupValue.service.answer(input({ queue: 'forbidden' }))).rejects.toMatchObject({ code: 'SDLC_CLARIFICATION_FORBIDDEN_MUTATION' });
    expect(setupValue.successor.materialize).not.toHaveBeenCalled();
    expect(setupValue.waits.satisfy).not.toHaveBeenCalled();
  });
});