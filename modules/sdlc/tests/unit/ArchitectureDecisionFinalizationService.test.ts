import { describe, expect, it, vi } from 'vitest';
import { ArchitectureDecisionFinalizationError, ArchitectureDecisionFinalizationService, architectureDecisionFinalizationInputSchema } from '../../src/ArchitectureDecisionFinalizationService.mjs';

const namespace = 'team';
const exact = (logicalId: string, type: string, version = 1) => ({ namespace, logicalId, recordId: `${logicalId}-v${version}`, version, logicalType: type, isCurrent: true, currentRecordId: `${logicalId}-v${version}`, currentVersion: version, payload: {} as any });
const decisionRef = { namespace, logicalId: 'decision.architecture', recordId: 'decision.architecture-v1', version: 1 };
const productRef = { namespace, logicalId: 'product.portal', recordId: 'product.portal-v1', version: 1 };
const requirementRef = { namespace, logicalId: 'requirement.portal', recordId: 'requirement.portal-v1', version: 1 };
const riskRef = { namespace, logicalId: 'risk.portal', recordId: 'risk.portal-v1', version: 1 };
const driverRef = { namespace, logicalId: 'decision.drivers', recordId: 'decision.drivers-v1', version: 1 };
const proposal = {
  version: 1, completeness: 'complete',
  sourceRefs: [driverRef, requirementRef, riskRef],
  alternatives: [
    { id: 'ALT-local', description: 'Use local-first operation.', outcome: 'deferred', rationale: 'Preserves explicit constraints.', requiredSpikes: [] },
    { id: 'ALT-hosted', description: 'Use hosted operation.', outcome: 'deferred', rationale: 'Requires explicit privacy/cost review.', requiredSpikes: ['Validate supplier contract.'] },
  ],
  sourceRefs: undefined as any,
  producer: { roleId: 'sdlc.architecture-proposer', profileId: 'sdlc.architecture-proposer@1', profileDeclarationVersion: 1, policyVersion: 'phase09@1', contextDigest: `sha256:${'a'.repeat(64)}` },
  finalizationAuthority: { kind: 'human', id: 'architecture-board' },
};
proposal.sourceRefs = [driverRef, requirementRef, riskRef];
const riskClassification = (classification = 'low-risk') => ({ status: 'classified', classification, productRef, inputRefs: [riskRef], policy: { id: 'phase09-risk-classification', version: '1.0.0', digest: `sha256:${'1'.repeat(64)}` }, provenance: { producer: 'sdlc.risk-classifier', policyVersion: '1.0.0', contextDigest: `sha256:${'2'.repeat(64)}` }, inputDigest: `sha256:${'3'.repeat(64)}`, requiresHumanOrPolicyGate: classification !== 'low-risk', authoritative: false, persistent: false });
const riskPolicy = { id: 'phase09-risk-policy', version: '1.0.0', digest: `sha256:${'4'.repeat(64)}`, dispositions: { lowRisk: 'continue', unclassified: 'remain-unclassified', policySensitive: 'require-human-review', highImpact: 'require-human-review' }, humanAuthority: { kind: 'human', id: 'risk-owner' } };
const input = (overrides: Record<string, unknown> = {}) => ({ decisionRef, productRef, sourceIdempotencyKey: 'select-1', selectedAlternativeId: 'ALT-local', authority: { kind: 'human', id: 'architecture-board' }, rationale: 'Named board selected the local alternative.', riskClassification: riskClassification(), riskPolicy, spikeResults: [], ...overrides });

function fixture() {
    const decision = exact(decisionRef.logicalId, 'decision');
    decision.payload = { kind: 'architecture', status: 'proposed', alternatives: proposal.alternatives.map(({ id, description, outcome, rationale }) => ({ id, summary: description, outcome, rationale })), extensions: { 'sdlc.architecture-decision-proposal': proposal } };
  const product = exact(productRef.logicalId, 'product'); product.payload = { status: 'active', productBoundary: { authority: { kind: 'human', id: 'architecture-board' } } };
  const requirement = exact(requirementRef.logicalId, 'requirement');
  const risk = exact(riskRef.logicalId, 'planning-issue');
  const driver = exact(driverRef.logicalId, 'decision');
  driver.payload = { kind: 'architecture', extensions: { 'sdlc.architecture-drivers': { drivers: [{ id: 'DRV-local', sources: [{ kind: 'requirement', ref: requirementRef }, { kind: 'risk', ref: riskRef }] }] } } };
  const recordsMap = new Map([[decisionRef.logicalId, [decision]], [productRef.logicalId, [product]], [requirementRef.logicalId, [requirement]], [riskRef.logicalId, [risk]], [driverRef.logicalId, [driver]]]);
  const records = { getHistory: vi.fn(async (logicalId: string) => recordsMap.get(logicalId) ?? []), get: vi.fn(async (logicalId: string) => { const history = recordsMap.get(logicalId) ?? []; return history.find((entry) => entry.isCurrent) ?? history[0] ?? null; }) };
  const relationships = { listByRecord: vi.fn(async () => [{ relationshipType: 'decomposes', category: 'logical', fromLogicalId: productRef.logicalId, fromRecordId: productRef.recordId, toLogicalId: requirementRef.logicalId, toRecordId: requirementRef.recordId, endpointVersions: { source: { status: 'current' }, target: { status: 'current' } } }]) };
  const mutationPlans = { execute: vi.fn(async (plan: any) => { const payload = plan.operations[0].input.payload; const successor = { ...decision, version: 2, currentVersion: 2, recordId: 'decision.architecture-v2', currentRecordId: 'decision.architecture-v2', isCurrent: true, payload }; recordsMap.set(decisionRef.logicalId, [successor, { ...decision, isCurrent: false }]); return { operationReceipts: [{ ref: 'accepted-decision', resultId: 'decision.architecture-v2' }] }; }) };
  return { service: new ArchitectureDecisionFinalizationService(records, relationships, mutationPlans), records, relationships, mutationPlans, recordsMap };
}

describe('P9-58 architecture decision finalization', () => {
  it('publishes a closed exact human-selection DTO with executable negative examples', async () => {
    const { SchemaValidator } = await import('../../../../src/core/schemas/SchemaValidator.js');
    const validator = new SchemaValidator();
    validator.assertCompilable(architectureDecisionFinalizationInputSchema);
    expect(validator.validate(architectureDecisionFinalizationInputSchema, input()).valid).toBe(true);
    for (const example of architectureDecisionFinalizationInputSchema['x-negativeExamples']) {
      expect(validator.validate(architectureDecisionFinalizationInputSchema, { ...input(), ...example.data }).valid, example.reason).toBe(false);
    }
  });

  it('creates one accepted successor with exactly one selected alternative and separate authority provenance', async () => {
    const { service, mutationPlans } = fixture();
    const result = await service.finalize(input(), { namespace });
    expect(result).toMatchObject({ status: 'finalized', persisted: true, authoritative: true, selectedAlternativeId: 'ALT-local', decision: { predecessor: decisionRef, version: 2 } });
    const payload = mutationPlans.execute.mock.calls[0][0].operations[0].input.payload;
    expect(payload.status).toBe('accepted');
    expect(payload.alternatives.filter((alternative: any) => alternative.outcome === 'selected')).toHaveLength(1);
    expect(payload.extensions['sdlc.architecture-selection-finalization']).toMatchObject({ predecessor: decisionRef, productRef, authority: { kind: 'human', id: 'architecture-board' }, policy: { id: 'phase09-policy-decisions', version: '1.0.0' } });
    expect(mutationPlans.execute.mock.calls[0][0].operations[0].input.expectedVersion).toBe(1);
  });

  it('blocks unresolved required spikes, high-impact review, and unknown required material before mutation', async () => {
    const unresolved = fixture();
    await expect(unresolved.service.finalize(input({ selectedAlternativeId: 'ALT-hosted' }), { namespace })).rejects.toMatchObject({ reasonCode: 'SPIKE_UNRESOLVED' });
    expect(unresolved.mutationPlans.execute).not.toHaveBeenCalled();
    const gated = fixture();
    await expect(gated.service.finalize(input({ riskClassification: riskClassification('high-impact') }), { namespace })).rejects.toMatchObject({ reasonCode: 'RISK_AUTHORITY_MISMATCH' });
    expect(gated.mutationPlans.execute).not.toHaveBeenCalled();
    const unknown = fixture();
    await expect(unknown.service.finalize(input({ riskClassification: riskClassification('unclassified') }), { namespace })).rejects.toMatchObject({ reasonCode: 'RISK_UNCLASSIFIED' });
    expect(unknown.mutationPlans.execute).not.toHaveBeenCalled();
  });

  it('requires separate matching risk authority and current spike-result refs', async () => {
    const gated = fixture();
    await expect(gated.service.finalize(input({ riskClassification: riskClassification('privacy-sensitive'), selectedAlternativeId: 'ALT-local' }), { namespace })).rejects.toMatchObject({ reasonCode: 'RISK_AUTHORITY_MISMATCH' });
    expect(gated.mutationPlans.execute).not.toHaveBeenCalled();
    const authorized = fixture();
    await expect(authorized.service.finalize(input({ selectedAlternativeId: 'ALT-hosted', riskClassification: riskClassification('privacy-sensitive'), riskAuthority: { kind: 'human', id: 'risk-owner' }, spikeResults: [{ spike: 'Validate supplier contract.', result: 'Reviewed.', sourceRefs: [riskRef] }] }), { namespace })).resolves.toMatchObject({ status: 'finalized' });
  });

  it('rejects stale exact sources and wrong-product requirement links before mutation', async () => {
    const stale = fixture(); stale.records.getHistory.mockImplementation(async (logicalId: string) => logicalId === riskRef.logicalId ? [{ ...exact(riskRef.logicalId, 'planning-issue', 2), isCurrent: true }] : stale.recordsMap.get(logicalId) ?? []);
    await expect(stale.service.finalize(input(), { namespace })).rejects.toMatchObject({ reasonCode: 'SOURCE_STALE' });
    expect(stale.mutationPlans.execute).not.toHaveBeenCalled();
    const wrongProduct = fixture(); wrongProduct.relationships.listByRecord.mockResolvedValueOnce([]);
    await expect(wrongProduct.service.finalize(input(), { namespace })).rejects.toMatchObject({ reasonCode: 'PRODUCT_REQUIREMENT_MISMATCH' });
    expect(wrongProduct.mutationPlans.execute).not.toHaveBeenCalled();
  });

  it('requires the named selector to match current product and proposal authorities', async () => {
    const productAuthority = fixture();
    productAuthority.recordsMap.get(productRef.logicalId)![0].payload.productBoundary.authority.id = 'different-product-owner';
    await expect(productAuthority.service.finalize(input(), { namespace })).rejects.toMatchObject({ reasonCode: 'PRODUCT_AUTHORITY_MISMATCH' });
    expect(productAuthority.mutationPlans.execute).not.toHaveBeenCalled();

    const proposalAuthority = fixture();
    proposalAuthority.recordsMap.get(productRef.logicalId)![0].payload.productBoundary.authority.id = 'different-proposal-owner';
    await expect(proposalAuthority.service.finalize(input({ authority: { kind: 'human', id: 'different-proposal-owner' } }), { namespace })).rejects.toMatchObject({ reasonCode: 'FINALIZATION_AUTHORITY_MISMATCH' });
    expect(proposalAuthority.mutationPlans.execute).not.toHaveBeenCalled();
  });

  it('replays the exact finalized request and conflicts changed content without a write', async () => {
    const f = fixture();
    await f.service.finalize(input(), { namespace });
    const replay = await f.service.finalize(input(), { namespace });
    expect(replay).toMatchObject({ status: 'unchanged', replayed: true });
    await expect(f.service.finalize(input({ rationale: 'Changed.' }), { namespace })).rejects.toMatchObject({ reasonCode: 'IDEMPOTENCY_CONFLICT' });
    expect(f.mutationPlans.execute).toHaveBeenCalledOnce();
  });

  it('rejects replay after a later immutable decision successor', async () => {
    const f = fixture();
    await f.service.finalize(input(), { namespace });
    const history = f.recordsMap.get(decisionRef.logicalId)!;
    const accepted = history[0];
    const later = { ...accepted, version: 3, currentVersion: 3, recordId: 'decision.architecture-v3', currentRecordId: 'decision.architecture-v3', isCurrent: true };
    const historicalFinalized = { ...accepted, isCurrent: false };
    f.recordsMap.set(decisionRef.logicalId, [later, historicalFinalized, ...history.slice(1).map((entry) => ({ ...entry, isCurrent: false }))]);

    await expect(f.service.finalize(input(), { namespace })).rejects.toMatchObject({ reasonCode: 'DECISION_STALE' });
    expect(f.mutationPlans.execute).toHaveBeenCalledOnce();
  });

  it('maps a race-time generic CAS conflict and leaves rejected requests non-mutating', async () => {
    const f = fixture();
    f.mutationPlans.execute.mockRejectedValueOnce(Object.assign(new Error('stale'), { code: 'VERSION_CONFLICT' }));
    await expect(f.service.finalize(input(), { namespace })).rejects.toMatchObject({ reasonCode: 'VERSION_CONFLICT' });
    expect(f.mutationPlans.execute).toHaveBeenCalledOnce();
    const unauthorized = fixture();
    await expect(unauthorized.service.finalize(input({ authority: { kind: 'agent', id: 'planner' } }), { namespace })).rejects.toBeInstanceOf(ArchitectureDecisionFinalizationError);
    expect(unauthorized.mutationPlans.execute).not.toHaveBeenCalled();
  });
});