import { describe, expect, it, vi } from 'vitest';
import { SuccessorPackageService } from '../../src/SuccessorPackageService.mjs';

const ref = (logicalId: string) => ({ namespace: 'team', logicalId, recordId: `${logicalId}-v1`, version: 1 });
const input: any = {
  namespace: 'team', clarificationRef: ref('clarification'), targetRef: ref('target'), selectedLanguage: 'python', languagePolicy: { selected: 'python', aliases: ['python', 'py'] },
  sourceIdempotencyKey: 'answer-1', predecessorRefs: { workItem: ref('work'), requirement: ref('requirement'), tests: [ref('test')], policy: ref('policy') },
  successorInputs: { repository: ref('repository'), policy: ref('policy'), designBrief: ref('brief'), baseSnapshot: ref('snapshot'), contexts: [ref('context')], branch: 'main', criterionId: 'AC-language', instructions: ['Use Python.'], stopContract: 'Stop on changed inputs.', changeBoundary: { locators: ['src/**'] }, rollbackBoundary: { description: 'Revert.' }, completionPolicy: 'candidate-review-required', stepIds: ['STEP-language'], eligibility: { owner: { kind: 'human', id: 'owner' }, scope: { repository: ref('repository'), branch: 'main' }, gates: [{ id: 'requirements', refs: [ref('requirement')] }] } },
};
input.executionRequirement = { requirementVersion: '1', requirementDigest: `sha256:${'a'.repeat(64)}`, profileId: 'sdlc.hello-world-implementor@1', profileDeclarationVersion: 1, requiredCapabilityIds: ['cap.hello-world.implement'] };

describe('SuccessorPackageService', () => {
  it('creates exact work/package/target records and retains predecessor refs and language policy', async () => {
    const created: any[] = [];
    const records = { create: vi.fn(async (value: any) => { const result = { ...value, namespace: value.namespace, recordId: `${value.logicalId}-v1`, version: 1, currentVersion: 1 }; created.push(result); return result; }), update: vi.fn(async (_logicalId: string, value: any) => ({ ...value, namespace: 'team', recordId: `${_logicalId}-v2`, version: 2, currentVersion: 2 })), get: vi.fn(async () => { throw Object.assign(new Error('missing'), { code: 'NOT_FOUND' }); }) };
    const service = new SuccessorPackageService(records);
    const result = await service.materialize(input);
    expect(result.status).toBe('created');
    expect(created.map((record) => record.logicalType)).toEqual(['work-item', 'execution-package', 'planned-commit']);
    expect(created[0].payload.extensions['sdlc.human-answer-successor']).toMatchObject({ predecessorRequirement: ref('requirement'), predecessorTarget: ref('target'), selectedLanguage: 'python', languagePolicy: input.languagePolicy });
    expect(created[1].payload.validationCheckpoints).toEqual([ref('test')]);
    expect(created[2].payload.parentWorkItem).toEqual(result.workItemRef);
    expect(created[2].payload.acceptanceCriteria[0].requirement).toEqual(ref('requirement'));
    expect(created[2].payload.readinessInputs.clarifications).toEqual([ref('clarification')]);
    expect(created[0].payload.extensions['sdlc.human-answer-successor'].executionRequirement).toEqual(input.executionRequirement);
    expect(created[0].payload.extensions['sdlc.eligible-scoped-work'].executionRequirement).toEqual(input.executionRequirement);
  });

  it('rejects malformed successor execution requirements before writing records', async () => {
    const records: any = { create: vi.fn(), get: vi.fn(async () => { throw Object.assign(new Error('missing'), { code: 'NOT_FOUND' }); }) };
    await expect(new SuccessorPackageService(records).materialize({ ...input, executionRequirement: { ...input.executionRequirement, requirementDigest: 'bad' } })).rejects.toMatchObject({ code: 'SDLC_SUCCESSOR_EXECUTION_REQUIREMENT_INVALID' });
    expect(records.create).not.toHaveBeenCalled();
  });

  it('rejects conflicting eligibility and successor execution requirements before writing records', async () => {
    const records: any = { create: vi.fn(), get: vi.fn(async () => { throw Object.assign(new Error('missing'), { code: 'NOT_FOUND' }); }) };
    await expect(new SuccessorPackageService(records).materialize({ ...input, successorInputs: { ...input.successorInputs, eligibility: { ...input.successorInputs.eligibility, executionRequirement: { ...input.executionRequirement, profileId: 'other-profile' } } } })).rejects.toMatchObject({ code: 'SDLC_SUCCESSOR_EXECUTION_REQUIREMENT_CONFLICT' });
    expect(records.create).not.toHaveBeenCalled();
  });

  it('reuses an identical successor request and rejects a partial/conflicting identity', async () => {
    const records: any = { create: vi.fn(), get: vi.fn(async (logicalId: string) => ({ namespace: 'team', logicalId, recordId: `${logicalId}-v1`, version: 1, payload: { extensions: { 'sdlc.human-answer-successor': { answerDigest: 'not-the-right-digest' } } }, metadata: {} })) };
    const service = new SuccessorPackageService(records);
    await expect(service.materialize(input)).rejects.toMatchObject({ code: 'SDLC_SUCCESSOR_IDEMPOTENCY_CONFLICT' });
    expect(records.create).not.toHaveBeenCalled();
  });
});