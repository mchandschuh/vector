import { describe, expect, it } from 'vitest';
import { sdlcRepositoryBoundPlanningWorkflowReadinessProvider } from '../../src/RepositoryBoundPlanningWorkflowReadinessProvider.mjs';
import { sdlcRepositoryBoundPlanningWorkflowTargetProvider } from '../../src/RepositoryBoundPlanningWorkflowTargetProvider.mjs';

const namespace = 'team';
const digest = `sha256:${'a'.repeat(64)}`;
const ref = (logicalId: string, version = 1) => ({ namespace, logicalId, recordId: `${logicalId}-v${version}`, version });
const product = ref('product.portal');
const repository = ref('repository.portal');
const requirement = ref('requirement.portal');
const work = ref('work.portal');
const issue = ref('issue.portal');

const extension = (overrides: Record<string, unknown> = {}) => ({
  product,
  repository,
  branch: 'main',
  requirements: [requirement],
  currentInputs: { productRef: product, product: true, requirements: [requirement] },
  requirementsReady: {
    status: 'ready', gate: 'requirements-ready', inputDigest: digest,
    authoritative: false, persistent: false, repoLess: true, repositoryBinding: false,
    workflowEligible: false, executionAuthorized: false,
    citations: { product, requirements: [requirement], planningIssues: [issue] }, blockers: [],
  },
  executionRequirement: {
    requirementVersion: '1.0.0', requirementDigest: digest, profileId: 'sdlc.requirement-author@1',
    profileDeclarationVersion: 1, requiredCapabilityIds: ['cap.requirement.read', 'cap.requirement.propose'],
  },
  ...overrides,
});

const workRecord = (overrides: Record<string, unknown> = {}) => ({
  ref: work,
  logicalType: 'work-item',
  payload: { extensions: { 'sdlc.repository-bound-planning': extension(overrides) } },
});

function records(overrides: Record<string, unknown> = {}) {
  const values = [
    workRecord(),
    { ref: product, logicalType: 'product', payload: { productBoundary: { repositoryDisposition: { state: 'bound', repository, branch: 'main' } } } },
    { ref: repository, logicalType: 'repository', payload: {} },
    { ref: requirement, logicalType: 'requirement', payload: { status: 'approved', acceptanceCriteria: [{ id: 'AC-1-portal', statement: 'The portal loads.' }] } },
    { ref: issue, logicalType: 'planning-issue', payload: {} },
    ...Object.values(overrides),
  ];
  const byKey = new Map(values.map((value: any) => [key(value.ref), value]));
  return { getExact: async (requested: any) => byKey.get(key(requested)) ?? null };
}

function key(value: any) { return `${value.namespace}:${value.logicalId}:${value.recordId}:${value.version}`; }

describe('P9-37 repository-bound planning Workflow providers', () => {
  it('resolves a deterministic exact target with repository and opaque execution requirement', async () => {
    const first = await sdlcRepositoryBoundPlanningWorkflowTargetProvider.resolveTarget(workRecord());
    const second = await sdlcRepositoryBoundPlanningWorkflowTargetProvider.resolveTarget(workRecord());
    expect(first).toEqual(second);
    expect(first).toMatchObject({
      providerId: 'sdlc.repository-bound-planning',
      target: work,
      repositoryScope: { repository, branch: 'main' },
      executionRequirement: { profileId: 'sdlc.requirement-author@1', requiredCapabilityIds: ['cap.requirement.read', 'cap.requirement.propose'] },
    });
  });

  it.each([
    ['unbound repository', { repository: undefined, branch: undefined }],
    ['not-ready receipt', { requirementsReady: { ...extension().requirementsReady, status: 'not-ready' } }],
    ['stale product input', { currentInputs: { ...extension().currentInputs, product: false } }],
    ['cross-namespace repository', { repository: { ...repository, namespace: 'other' } }],
  ])('rejects %s before Workflow registration', async (_name, overrides) => {
    await expect(sdlcRepositoryBoundPlanningWorkflowTargetProvider.resolveTarget(workRecord(overrides))).resolves.toBeNull();
  });

  it('revalidates exact records and queues only a bound, finalized, current input set', async () => {
    const target = await sdlcRepositoryBoundPlanningWorkflowTargetProvider.resolveTarget(workRecord());
    const decision = await sdlcRepositoryBoundPlanningWorkflowReadinessProvider.evaluateReadiness(target!, records());
    expect(decision).toMatchObject({ outcome: 'auto-dispatch', target, executionRequirement: target!.executionRequirement, reasons: [] });
    expect(decision.schedulingHint).toEqual({ priority: 0, tieBreaker: 'team:work.portal:work.portal-v1:1' });
  });

  it('blocks a binding mismatch or unfinished requirement without mutation authority', async () => {
    const target = await sdlcRepositoryBoundPlanningWorkflowTargetProvider.resolveTarget(workRecord());
    const mismatch = await sdlcRepositoryBoundPlanningWorkflowReadinessProvider.evaluateReadiness(target!, records({ product: { ref: product, logicalType: 'product', payload: { productBoundary: { repositoryDisposition: { state: 'bound', repository, branch: 'develop' } } } } }));
    expect(mismatch).toMatchObject({ outcome: 'blocked', reasons: [{ code: 'REPOSITORY_BINDING_MISMATCH' }] });
    const unfinished = await sdlcRepositoryBoundPlanningWorkflowReadinessProvider.evaluateReadiness(target!, records({ requirement: { ref: requirement, logicalType: 'requirement', payload: { status: 'draft', acceptanceCriteria: [] } } }));
    expect(unfinished.outcome).toBe('blocked');
    expect(unfinished.reasons.map((reason) => reason.code)).toContain('REQUIREMENT_NOT_FINALIZED');
    expect(JSON.stringify(unfinished)).not.toContain('create');
  });
});