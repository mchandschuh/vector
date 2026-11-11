import { describe, expect, it, vi } from 'vitest';
import { ArchitectureDecisionProposalError, ArchitectureDecisionProposalService, architectureDecisionProposalInputSchema, validateArchitectureDecisionProposal } from '../../src/ArchitectureDecisionProposalService.mjs';

const namespace = 'team';
const ref = (logicalId: string, version = 1, recordId = `${logicalId}-v${version}`) => ({ namespace, logicalId, recordId, version });
const decisionRef = ref('decision.architecture');
const driverRef = ref('decision.driver');
const requirementRef = ref('requirement.local');
const riskRef = ref('risk.privacy');
const proposal = { summary: 'Compare bounded local-first and hosted alternatives.', producer: { roleId: 'sdlc.architecture-proposer', profileId: 'sdlc.architecture-proposer@1', profileDeclarationVersion: 1, policyVersion: 'phase09@1', contextDigest: `sha256:${'a'.repeat(64)}` }, finalizationAuthority: { kind: 'human', id: 'architecture-board' }, alternatives: [{ id: 'ALT-local-first', description: 'Retain local-first operation.', outcome: 'deferred', rationale: 'Preserves the declared local constraint.', tradeOffs: ['Recovery interval remains unmeasured.'], assumptions: ['Initial data remains small.'], requiredSpikes: ['Measure recovery interval.'], sourceRefs: [driverRef, requirementRef] }, { id: 'ALT-hosted', description: 'Evaluate hosted operation.', outcome: 'deferred', rationale: 'Requires privacy and cost review.', tradeOffs: ['Potential availability gains; privacy review required.'], assumptions: ['Supplier API contract is not known.'], requiredSpikes: ['Validate supplier API and privacy boundary.'], sourceRefs: [driverRef, riskRef] }] };
const input = (overrides: Record<string, unknown> = {}) => ({ decisionRef, sourceIdempotencyKey: 'proposal-1', proposal, ...overrides });

function fixture() {
  const records = new Map<string, any>([
    ['decision.architecture', { namespace, logicalId: 'decision.architecture', currentRecordId: decisionRef.recordId, currentVersion: 1, logicalType: 'decision', payload: { kind: 'architecture', status: 'proposed', extensions: { 'sdlc.architecture-drivers': { drivers: [{ id: 'DRV-local', sources: [{ ref: driverRef }] }] } } } }],
    ['decision.driver', { namespace, logicalId: 'decision.driver', currentRecordId: driverRef.recordId, currentVersion: 1, logicalType: 'decision', payload: { kind: 'architecture', status: 'proposed' } }],
    ['requirement.local', { namespace, logicalId: 'requirement.local', currentRecordId: requirementRef.recordId, currentVersion: 1, logicalType: 'requirement', payload: {} }],
    ['risk.privacy', { namespace, logicalId: 'risk.privacy', currentRecordId: riskRef.recordId, currentVersion: 1, logicalType: 'planning-issue', payload: {} }],
  ]);
  const facade = { get: vi.fn(async (logicalId: string) => records.get(logicalId) ?? (() => { throw Object.assign(new Error('not found'), { code: 'NOT_FOUND' }); })()), update: vi.fn(async (logicalId: string, update: any) => { const current = records.get(logicalId)!; const updated = { ...current, currentRecordId: `${logicalId}-v2`, currentVersion: 2, payload: update.payload }; records.set(logicalId, updated); return updated; }) };
  return { service: new ArchitectureDecisionProposalService(facade), records: facade };
}

describe('P9-57 architecture decision proposal', () => {
  it('normalizes a closed proposal without selection, acceptance, readiness, or finalization', () => {
    expect(architectureDecisionProposalInputSchema.additionalProperties).toBe(false);
    const result = validateArchitectureDecisionProposal(input(), { namespace });
    expect(result).toMatchObject({ status: 'valid', persisted: false, selected: false, finalized: false, ready: false });
    expect(result.proposal.alternatives.every((alternative: any) => alternative.outcome !== 'selected')).toBe(true);
  });

  it.each([
    ['selected alternative', { proposal: { ...proposal, alternatives: [{ ...proposal.alternatives[0], outcome: 'selected' }] } }, 'ALTERNATIVE_INVALID'],
    ['accepted decision', { decisionRef: ref('decision.accepted') }, 'DECISION_ALREADY_ACCEPTED'],
    ['authority-like field', { selectedTechnology: 'sqlite' }, 'UNKNOWN_FIELD'],
  ])('rejects %s before mutation', async (_name, override, reasonCode) => {
    const { service, records } = fixture();
    if (reasonCode === 'DECISION_ALREADY_ACCEPTED') records.get.mockImplementation(async (logicalId: string) => logicalId === 'decision.accepted' ? { namespace, logicalId, currentRecordId: 'decision.accepted-v1', currentVersion: 1, logicalType: 'decision', payload: { kind: 'architecture', status: 'accepted' } } : (() => { throw Object.assign(new Error('not found'), { code: 'NOT_FOUND' }); })());
    await expect(service.apply(input(override), { namespace })).rejects.toMatchObject({ reasonCode });
    expect(records.update).not.toHaveBeenCalled();
  });

  it('persists existing decision semantics with exact sources and incomplete blockers when a driver is uncovered', async () => {
    const { service, records } = fixture();
    const result = await service.apply(input(), { namespace });
    expect(result).toMatchObject({ status: 'created', persisted: true, selected: false, finalized: false, decision: { version: 2 }, completeness: 'complete' });
    const payload = records.update.mock.calls[0][1].payload;
    expect(payload.kind).toBe('architecture');
    expect(payload.status).toBe('proposed');
    expect(payload.alternatives.every((alternative: any) => alternative.outcome !== 'selected')).toBe(true);
    expect(payload.extensions['sdlc.architecture-decision-proposal'].sourceRefs).toEqual(expect.arrayContaining([driverRef, requirementRef, riskRef]));
    const current = { namespace, logicalId: 'decision.architecture', currentRecordId: 'decision.architecture-v2', currentVersion: 2, logicalType: 'decision', payload: records.update.mock.calls[0][1].payload };
    records.get.mockImplementation(async (logicalId: string) => logicalId === 'decision.architecture' ? current : { namespace, logicalId, currentRecordId: `${logicalId}-v1`, currentVersion: 1, logicalType: logicalId.startsWith('risk') ? 'planning-issue' : logicalId.startsWith('requirement') ? 'requirement' : 'decision', payload: {} });
    const incomplete = await service.apply(input({ decisionRef: { ...decisionRef, recordId: 'decision.architecture-v2', version: 2 }, sourceIdempotencyKey: 'proposal-2', proposal: { ...proposal, alternatives: [{ ...proposal.alternatives[0], sourceRefs: [requirementRef] }] } }), { namespace });
    expect(incomplete.completeness).toBe('incomplete');
    expect(incomplete.blockers).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'MATERIAL_DRIVER_UNCOVERED' })]));
  });

  it('replays identical source content and rejects changed content without another update', async () => {
    const { service, records } = fixture();
    await service.apply(input(), { namespace });
    const current = { namespace, logicalId: 'decision.architecture', currentRecordId: 'decision.architecture-v2', currentVersion: 2, logicalType: 'decision', payload: records.update.mock.calls[0][1].payload };
    records.get.mockImplementation(async (logicalId: string) => logicalId === 'decision.architecture' ? current : { namespace, logicalId, currentRecordId: `${logicalId}-v1`, currentVersion: 1, logicalType: logicalId.startsWith('risk') ? 'planning-issue' : logicalId.startsWith('requirement') ? 'requirement' : 'decision', payload: {} });
    await expect(service.apply(input({ decisionRef: { ...decisionRef, recordId: 'decision.architecture-v2', version: 2 } }), { namespace })).resolves.toMatchObject({ status: 'unchanged', replayed: true });
    await expect(service.apply(input({ decisionRef: { ...decisionRef, recordId: 'decision.architecture-v2', version: 2 }, proposal: { ...proposal, summary: 'Changed content.' } }), { namespace })).rejects.toMatchObject({ reasonCode: 'IDEMPOTENCY_CONFLICT' });
    expect(records.update).toHaveBeenCalledOnce();
  });
});