import { describe, expect, it } from 'vitest';
import { sdlcRepositoryBoundPlanningWorkflowContextProvider } from '../../src/RepositoryBoundPlanningWorkflowContextProvider.mjs';

const namespace = 'team'; const digest = `sha256:${'a'.repeat(64)}`;
const ref = (logicalId: string) => ({ namespace, logicalId, recordId: `${logicalId}-v1`, version: 1 });
const product = ref('feature.portal'); const repository = ref('repository.portal'); const requirement = ref('requirement.portal'); const work = ref('work.portal'); const issue = ref('issue.portal'); const designSpec = ref('design-spec.portal'); const obligation = ref('obligation.portal');
const extension = { product, repository, branch: 'main', requirements: [requirement], designSpecRefs: [designSpec], obligationRefs: [obligation], currentInputs: { productRef: product, product: true, requirements: [requirement] }, requirementsReady: { status: 'ready', gate: 'requirements-ready', inputDigest: digest, authoritative: false, persistent: false, repoLess: true, repositoryBinding: false, workflowEligible: false, executionAuthorized: false, citations: { product, requirements: [requirement], planningIssues: [issue] }, blockers: [] }, executionRequirement: { requirementVersion: '1.0.0', requirementDigest: digest, profileId: 'sdlc.requirement-author@1', profileDeclarationVersion: 1, requiredCapabilityIds: ['cap.requirement.read', 'cap.requirement.propose'] } };
const target: any = { providerId: 'sdlc.repository-bound-planning', providerVersion: '1.0.0', target: work, versionDigest: digest, repositoryScope: { repository, branch: 'main' }, executionRequirement: { ...extension.executionRequirement, providerId: 'sdlc.repository-bound-planning', providerVersion: '1.0.0' } };
function records() { const values = [{ ref: work, logicalType: 'work-item', payload: { extensions: { 'sdlc.repository-bound-planning': extension } } }, { ref: product, logicalType: 'feature', payload: {} }, { ref: repository, logicalType: 'repository', payload: {} }, { ref: requirement, logicalType: 'requirement', title: 'Security requirement', payload: { kind: 'security', status: 'approved', acceptanceCriteria: [{ id: 'AC-1', statement: 'Unauthorized access is denied.', status: 'verified' }], invariants: [{ id: 'INV-1', statement: 'A proposal is not execution evidence.' }], secret: 'must-not-render' } }, { ref: issue, logicalType: 'planning-issue', payload: { kind: 'ambiguity', state: 'active', materiality: 'blocking', statement: 'Bounded issue source.' } }, { ref: designSpec, logicalType: 'design-spec', title: 'Portal design', payload: { lifecycle: 'proposed', designScope: { key: 'DSCOPE-portal', statement: 'Portal system boundary.' }, obligations: [{ id: 'OBL-portal', kind: 'security', topic: 'authorization', statement: 'Authorization is enforced.', designConstraint: 'Require authorization.', verificationDisposition: 'Plan a focused test.' }], secret: 'must-not-render' } }, { ref: obligation, logicalType: 'planning-issue', title: 'Authorization issue', payload: { kind: 'ambiguity', state: 'active', materiality: 'blocking', statement: 'Authorization source.' } }]; const byKey = new Map(values.map((value) => [`${value.ref.logicalId}:${value.ref.recordId}`, value])); return { getExact: async (requested: any) => byKey.get(`${requested.logicalId}:${requested.recordId}`) ?? null }; }

describe('P9-40 repository-bound planning context provider', () => {
  it('compiles exact product/requirements/issues context with no lease or proposal authority', async () => {
    const result = await sdlcRepositoryBoundPlanningWorkflowContextProvider.compileContext(target, records());
    expect(result).toMatchObject({ status: 'compiled', compiler: { id: 'sdlc-repository-bound-planning-context' }, target, inputRefs: expect.arrayContaining([product, repository, requirement, issue]), referenceIndex: { commonNamespace: namespace, referenceShape: '{ namespace, logicalId, recordId, version }', allowedAffectedRefs: [requirement] }, sections: expect.arrayContaining([expect.objectContaining({ sectionId: 'reference-format' }), expect.objectContaining({ sectionId: 'allowed-affected-refs' })]) });
    expect(result.sections.find((section) => section.sectionId === 'requirements')?.content).toContain('"version":1');
    const sourceMaterial = JSON.parse(result.sections.find((section) => section.sectionId === 'source-material')?.content ?? 'null');
    expect(sourceMaterial).toEqual([{ ref: requirement, logicalType: 'requirement', title: 'Security requirement', kind: 'security', status: 'approved', acceptanceCriteria: [{ id: 'AC-1', statement: 'Unauthorized access is denied.', status: 'verified' }], invariants: [{ id: 'INV-1', statement: 'A proposal is not execution evidence.' }] }]);
    expect(JSON.stringify(sourceMaterial)).not.toContain('must-not-render');
    const designSourceMaterial = JSON.parse(result.sections.find((section) => section.sectionId === 'design-source-material')?.content ?? 'null');
    const obligationSourceMaterial = JSON.parse(result.sections.find((section) => section.sectionId === 'obligation-source-material')?.content ?? 'null');
    expect(designSourceMaterial[0]).toMatchObject({ ref: designSpec, logicalType: 'design-spec', lifecycle: 'proposed', designScope: { key: 'DSCOPE-portal' }, obligations: [{ id: 'OBL-portal', statement: 'Authorization is enforced.' }] });
    expect(obligationSourceMaterial).toEqual([{ ref: obligation, logicalType: 'planning-issue', title: 'Authorization issue', kind: 'ambiguity', state: 'active', materiality: 'blocking', statement: 'Authorization source.' }]);
    expect(JSON.stringify(designSourceMaterial)).not.toContain('must-not-render');
    expect(result.inputDigest).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(JSON.stringify(result)).not.toContain('claimToken');
    expect(JSON.stringify(result)).not.toContain('apiKey');
  });
  it('fails closed when an exact cited issue is unavailable', async () => {
    const reader = records();
    await expect(sdlcRepositoryBoundPlanningWorkflowContextProvider.compileContext(target, { getExact: async (requested: any) => requested.logicalId === 'issue.portal' ? null : reader.getExact(requested) })).resolves.toMatchObject({ status: 'unverifiable' });
  });
  it('fails closed when an explicitly selected design or obligation source is unavailable or has the wrong type', async () => {
    const reader = records();
    await expect(sdlcRepositoryBoundPlanningWorkflowContextProvider.compileContext(target, { getExact: async (requested: any) => requested.logicalId === 'design-spec.portal' ? null : reader.getExact(requested) })).resolves.toMatchObject({ status: 'unverifiable' });
    await expect(sdlcRepositoryBoundPlanningWorkflowContextProvider.compileContext(target, { getExact: async (requested: any) => requested.logicalId === 'obligation.portal' ? { ref: requested, logicalType: 'requirement', payload: {} } : reader.getExact(requested) })).resolves.toMatchObject({ status: 'unverifiable' });
  });
});