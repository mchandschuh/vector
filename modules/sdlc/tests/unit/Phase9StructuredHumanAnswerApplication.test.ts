import { describe, expect, it, vi } from 'vitest';
import { HumanClarificationAnswerService } from '../../src/HumanClarificationAnswerService.mjs';
import { createStructuredAnswerMapping } from '../../src/StructuredAnswerApplicationMapping.mjs';

const digest = `sha256:${'a'.repeat(64)}`;
const ref = (logicalId: string, version = 1) => ({ namespace: 'team', logicalId, recordId: `${logicalId}-v${version}`, version });
const condition = { conditionId: 'human-choice', conditionVersion: '1', conditionDigest: digest };
const input = (overrides: Record<string, unknown> = {}) => ({ clarificationRef: ref('clarification'), targetRef: ref('target'), questionId: 'latency', expectedVersion: 1, waitRef: ref('wait'), waitId: 'wait-1', attemptId: 'attempt-1', condition, actor: { kind: 'human', id: 'owner' }, answer: 200, selectedLanguage: 'javascript', sourceAuthority: 'human-ui', sourceIdempotencyKey: 'answer-1', predecessorRefs: { workItem: ref('work'), requirement: ref('requirement'), tests: [ref('test')], policy: ref('policy') }, successorInputs: { repository: ref('repository'), policy: ref('policy'), designBrief: ref('brief'), baseSnapshot: ref('snapshot'), contexts: [ref('context')], branch: 'main', criterionId: 'AC-1-latency', instructions: ['Apply latency choice.'], stopContract: 'Stop if inputs change.', changeBoundary: { locators: ['src/**'] }, rollbackBoundary: { description: 'Revert successor.' }, completionPolicy: 'candidate-review-required', stepIds: ['STEP-1'] }, ...overrides });

describe('P9-31 structured human-answer application composition', () => {
  it('accepts a P9-30 mapping as a non-authoritative prerequisite for canonical P8 application', async () => {
    const mapping = createStructuredAnswerMapping({ clarificationRef: ref('clarification'), questionRef: ref('issue'), targetRef: ref('requirement'), questionId: 'latency', target: 'requirement', operation: 'set', answerDomain: 'number', allowedValues: [], policy: { id: 'phase09-answer-mapping', version: '1.0.0', digest }, authority: { kind: 'human', id: 'owner' } });
    expect(mapping.appliesAnswer).toBe(false);
    const clarification: any = { namespace: 'team', logicalId: 'clarification', logicalType: 'clarification-request', currentVersion: 1, currentRecordId: 'clarification-v1', payload: { status: 'open', intendedAnswerer: { kind: 'human', id: 'owner' }, questions: [{ questionId: 'latency', state: 'open', allowedAnswers: ['javascript'] }], extensions: { 'sdlc.agent-clarification': { waitRef: ref('wait') }, 'sdlc.clarification-workflow': { languagePolicy: { selected: 'javascript', aliases: ['javascript'] } } } } };
    const records: any = { clarification, updates: [], get: vi.fn(async () => records.clarification), update: vi.fn(async (_id: string, value: any) => { records.clarification = { ...records.clarification, currentVersion: 2, currentRecordId: 'clarification-v2', payload: value.payload }; records.updates.push(value); return { namespace: 'team', logicalId: 'clarification', recordId: 'clarification-v2', version: 2 }; }), create: vi.fn() };
    const waits: any = { get: vi.fn(async () => ({ waitId: 'wait-1', attemptId: 'attempt-1', state: 'waiting', condition })), satisfy: vi.fn(async (value: any) => ({ waitId: value.waitId, attemptId: value.attemptId, state: 'satisfied', condition: value.condition })) };
    const reconciliation = { reconcileBatch: vi.fn(async () => ({ processedTargets: 1 })) }; const successor = { materialize: vi.fn(async () => ({ status: 'created', targetRef: ref('successor') })) };
    const result = await new HumanClarificationAnswerService(records, waits, reconciliation, successor).answer(input());
    expect(result.status).toBe('created'); expect(records.clarification.currentVersion).toBe(2); expect(records.clarification.payload.questions[0].answer.answeredBy).toEqual({ kind: 'human', id: 'owner' }); expect(successor.materialize).toHaveBeenCalledOnce(); expect(waits.satisfy).toHaveBeenCalledOnce();
  });
  it.each([
    ['agent', { actor: { kind: 'agent', id: 'owner' } }, 'SDLC_CLARIFICATION_HUMAN_REQUIRED'],
    ['wrong human', { actor: { kind: 'human', id: 'other' } }, 'SDLC_CLARIFICATION_HUMAN_AUTHORITY_MISMATCH'],
    ['stale version', { expectedVersion: 2 }, 'SDLC_CLARIFICATION_VERSION_CONFLICT'],
  ])('preserves non-mutation for %s', async (_name, overrides, code) => {
    const clarification: any = { namespace: 'team', logicalId: 'clarification', logicalType: 'clarification-request', currentVersion: 1, currentRecordId: 'clarification-v1', payload: { status: 'open', intendedAnswerer: { kind: 'human', id: 'owner' }, questions: [{ questionId: 'latency', state: 'open', allowedAnswers: ['javascript'] }], extensions: { 'sdlc.agent-clarification': { waitRef: ref('wait') }, 'sdlc.clarification-workflow': { languagePolicy: { selected: 'javascript', aliases: ['javascript'] } } } } };
    const records: any = { clarification, updates: [], get: vi.fn(async () => clarification), update: vi.fn(), create: vi.fn() }; const waits: any = { get: vi.fn(async () => ({ waitId: 'wait-1', attemptId: 'attempt-1', state: 'waiting', condition })), satisfy: vi.fn() }; const successor = { materialize: vi.fn() };
    await expect(new HumanClarificationAnswerService(records, waits, { reconcileBatch: vi.fn() }, successor).answer(input(overrides))).rejects.toMatchObject({ code }); expect(records.update).not.toHaveBeenCalled(); expect(waits.satisfy).not.toHaveBeenCalled(); expect(successor.materialize).not.toHaveBeenCalled();
  });
});