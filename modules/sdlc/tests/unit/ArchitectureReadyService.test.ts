import { describe, expect, it, vi } from 'vitest';
import { ArchitectureReadyService } from '../../src/ArchitectureReadyService.mjs';
import { createArchitectureReadyCommands } from '../../src/ArchitectureReadyCommands.mjs';
import { architectureReadyInputSchema } from '../../src/ArchitectureReadyContract.mjs';
import { SchemaValidator } from '../../../../src/core/schemas/SchemaValidator.js';

const namespace = 'team';
const exactRef = (logicalId: string, recordId = `${logicalId}-v1`, version = 1) => ({ namespace, logicalId, recordId, version });
const digest = (letter: string) => `sha256:${letter.repeat(64)}`;
function fixture(overrides: { selected?: boolean; requiredSpike?: boolean; includeSpikeOutcome?: boolean; riskClassification?: string; staleRequirement?: boolean } = {}) {
  const productRef = exactRef('product.portal');
  const requirementRef = exactRef('requirement.portal');
  const issueRef = exactRef('issue.portal');
  const driverRef = exactRef('decision.drivers');
  const proposedDecisionRef = exactRef('decision.architecture', 'decision.architecture-v1');
  const acceptedDecisionRef = exactRef('decision.architecture', 'decision.architecture-v2', 2);
  const spikeRef = exactRef('external-reference.spike');
  const currentRequirementRef = overrides.staleRequirement
    ? exactRef(requirementRef.logicalId, 'requirement.portal-v2', 2)
    : requirementRef;
  const currentDriverRequirementRef = overrides.staleRequirement ? currentRequirementRef : requirementRef;
  const requiredSpikes = overrides.requiredSpike ? ['Validate supplier contract.'] : [];
  const product = record(productRef, 'product', { status: 'active', productBoundary: { authority: { kind: 'human', id: 'product-owner' } } });
  const requirement = record(currentRequirementRef, 'requirement', {
    kind: 'functional', status: 'approved', acceptanceCriteria: [{ id: 'AC-1-portal-loads', statement: 'The portal loads for a customer.' }],
    extensions: { 'sdlc.requirement-finalization': { product: productRef } },
  });
  const issue = record(issueRef, 'planning-issue', {
    kind: 'ambiguity', state: 'resolved', materiality: 'non-blocking', statement: 'Supplier constraints were resolved.',
    product: productRef, affectedGates: ['requirements-ready', 'architecture-ready'], sourceRefs: [requirementRef], affectedRefs: [productRef],
  });
  const proposal = {
    completeness: 'complete',
    sourceRefs: [driverRef, requirementRef, issueRef],
    alternatives: [{ id: 'ALT-local', description: 'Keep operation local.', outcome: 'deferred', requiredSpikes, sourceRefs: [driverRef, currentRequirementRef, issueRef] }],
  };
  const classification = overrides.riskClassification ?? 'low-risk';
  const driverData = { drivers: [{ id: 'DRV-local', sources: [{ kind: 'requirement', ref: currentDriverRequirementRef }, { kind: 'risk', ref: issueRef }] }] };
  const driver = record(driverRef, 'decision', { kind: 'architecture', status: 'proposed', extensions: { 'sdlc.architecture-drivers': driverData } });
  const predecessor = record(proposedDecisionRef, 'decision', {
    kind: 'architecture', status: 'proposed', alternatives: [{ id: 'ALT-local', summary: 'Keep operation local.', outcome: 'deferred' }],
    extensions: { 'sdlc.architecture-drivers': driverData, 'sdlc.architecture-decision-proposal': proposal },
  });
  const accepted = record(acceptedDecisionRef, 'decision', {
    kind: 'architecture', status: 'accepted',
    alternatives: [{ id: 'ALT-local', summary: 'Keep operation local.', outcome: overrides.selected === false ? 'deferred' : 'selected' }],
    extensions: {
      'sdlc.architecture-drivers': driverData,
      'sdlc.architecture-decision-proposal': proposal,
      'sdlc.architecture-selection-finalization': {
        version: 1, predecessor: proposedDecisionRef, proposalRef: proposedDecisionRef, productRef,
        selectedAlternativeId: 'ALT-local', authority: { kind: 'human', id: 'product-owner' },
        policy: { id: 'phase09-policy-decisions', version: '1.0.0' },
        sourceRefs: [driverRef, currentRequirementRef, issueRef],
        riskClassification: classification,
        riskPolicy: { id: 'phase09-risk-policy', version: '1.0.0', digest: digest('c') },
        riskPolicyDependencyDigest: digest('d'),
        spikeResults: overrides.requiredSpike && overrides.includeSpikeOutcome !== false
          ? [{ spike: requiredSpikes[0], result: 'Reviewed supplier contract.', sourceRefs: [spikeRef] }]
          : [],
      },
    },
  });
  const recordsByLogicalId = new Map<string, any[]>([
    [productRef.logicalId, [product]], [requirementRef.logicalId, [requirement]], [issueRef.logicalId, [issue]],
    [driverRef.logicalId, [driver]],
    [acceptedDecisionRef.logicalId, [accepted, { ...predecessor, isCurrent: false }]],
    ...(overrides.requiredSpike ? [[spikeRef.logicalId, [record(spikeRef, 'external-reference', { kind: 'human-reviewed-spike-result' })]] as [string, any[]]] : []),
  ]);
  const records = {
    list: vi.fn(async ({ namespace: requestedNamespace, logicalType, limit = 20, offset = 0 }: any) => {
      const current = [...recordsByLogicalId.values()].flat().filter((entry) => entry.isCurrent && entry.namespace === requestedNamespace && (!logicalType || entry.logicalType === logicalType));
      return { records: current.slice(offset, offset + limit), total: current.length, limit, offset };
    }),
    getHistory: vi.fn(async (logicalId: string) => recordsByLogicalId.get(logicalId) ?? []),
    create: vi.fn(() => { throw new Error('read-only evaluator must not create records'); }),
    update: vi.fn(() => { throw new Error('read-only evaluator must not update records'); }),
    delete: vi.fn(() => { throw new Error('read-only evaluator must not delete records'); }),
  };
  const edge = (relationshipType: string, target: any, stale = false) => ({
    namespace,
    category: 'logical', relationshipType,
    fromLogicalId: productRef.logicalId, fromRecordId: productRef.recordId,
    toLogicalId: target.logicalId, toRecordId: target.recordId,
    endpointVersions: { source: { status: 'current' }, target: { status: stale ? 'version-stale' : 'current' } },
  });
  const relationships = { listByRecord: vi.fn(async () => [edge('decomposes', overrides.staleRequirement ? requirementRef : currentRequirementRef, overrides.staleRequirement), edge('contains', issueRef)]) };
  const service = new ArchitectureReadyService(records as any, relationships as any);
  return { service, records, recordsMap: recordsByLogicalId, relationships, productRef, requirementRef, issueRef, driverRef, proposedDecisionRef, acceptedDecisionRef, spikeRef };
}

function record(ref: any, logicalType: string, payload: Record<string, unknown>) {
  return { ...ref, logicalType, version: ref.version, currentRecordId: ref.recordId, currentVersion: ref.version, isCurrent: true, payload };
}

describe('P9-59 product-level architecture readiness', () => {
  it('registers a closed public product evaluator command', () => {
    const [command] = createArchitectureReadyCommands();
    expect(command).toMatchObject({ name: 'sdlc architecture ready', command: 'sdlc architecture ready', supportsCommandFile: true });
    expect(command.inputSchema.additionalProperties).toBe(false);
  });

  it('rejects caller-supplied readiness results and authority-shaped fields at runtime', async () => {
    const f = fixture();
    await expect(f.service.evaluate({ productRef: f.productRef, ready: true })).rejects.toMatchObject({ reasonCode: 'INPUT_INVALID' });
    await expect(f.service.evaluate({ productRef: f.productRef, decisionRef: f.acceptedDecisionRef })).rejects.toMatchObject({ reasonCode: 'INPUT_INVALID' });
  });

  it('compiles the closed input schema and executes its positive/negative examples', () => {
    const validator = new SchemaValidator();
    validator.assertCompilable(architectureReadyInputSchema);
    for (const example of architectureReadyInputSchema.examples) expect(validator.validate(architectureReadyInputSchema, example).valid).toBe(true);
    for (const example of architectureReadyInputSchema['x-negativeExamples']) {
      expect(validator.validate(architectureReadyInputSchema, example.data).valid, example.reason).toBe(false);
    }
  });

  it('recomputes requirements readiness from exact current product records and emits immutable no-authority receipt', async () => {
    const f = fixture();
    const result = await f.service.evaluate({ productRef: f.productRef });
    expect(result).toMatchObject({ status: 'ready', gate: 'architecture-ready', authoritative: false, persistent: false,
      repositoryBinding: false, workflowEligible: false, executionAuthorized: false, testStrategyReady: false,
      designComplete: false, riskAccepted: false, spikesExecuted: false,
      requirementsReady: { status: 'ready', gate: 'requirements-ready', authoritative: false, persistent: false },
    });
    expect(result.citations.requirements).toEqual([f.requirementRef]);
    expect(result.citations.decisions).toEqual([f.acceptedDecisionRef]);
    expect(result.citations.spikeResults).toEqual([]);
    expect(result.inputDigest).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(Object.isFrozen(result)).toBe(true);
    expect(f.records.create).not.toHaveBeenCalled();
    expect(f.records.update).not.toHaveBeenCalled();
  });

  it('blocks an unselected decision, unresolved required spike, and stale exact requirement edge', async () => {
    const unselected = fixture({ selected: false });
    await expect(unselected.service.evaluate({ productRef: unselected.productRef })).resolves.toMatchObject({
      status: 'not-ready', blockers: expect.arrayContaining([expect.objectContaining({ code: 'DECISION_NOT_SELECTED' })]),
    });
    const missingSpike = fixture({ requiredSpike: true, includeSpikeOutcome: false });
    await expect(missingSpike.service.evaluate({ productRef: missingSpike.productRef })).resolves.toMatchObject({
      status: 'not-ready', blockers: expect.arrayContaining([expect.objectContaining({ code: 'SPIKE_UNRESOLVED' })]),
    });
    const staleSpike = fixture({ requiredSpike: true });
    const spike = staleSpike.recordsMap.get(staleSpike.spikeRef.logicalId)?.[0];
    spike.recordId = 'external-reference.spike-v2';
    spike.currentRecordId = 'external-reference.spike-v2';
    spike.version = 2;
    spike.currentVersion = 2;
    await expect(staleSpike.service.evaluate({ productRef: staleSpike.productRef })).resolves.toMatchObject({
      status: 'not-ready', blockers: expect.arrayContaining([expect.objectContaining({ code: 'SPIKE_SOURCE_STALE' })]),
    });
    const stale = fixture({ staleRequirement: true });
    await expect(stale.service.evaluate({ productRef: stale.productRef })).resolves.toMatchObject({
      status: 'not-ready', blockers: expect.arrayContaining([expect.objectContaining({ code: 'REQUIREMENT_EDGE_STALE' })]),
    });
  });

  it('blocks risk-review and unclassified decision provenance without accepting a risk gate', async () => {
    for (const classification of ['privacy-sensitive', 'security-sensitive', 'high-impact', 'operationally-critical', 'unclassified']) {
      const f = fixture({ riskClassification: classification });
      const result = await f.service.evaluate({ productRef: f.productRef });
      expect(result.status, classification).toBe('not-ready');
      expect(result.blockers.some((blocker: any) => ['RISK_REVIEW_REQUIRED', 'RISK_UNCLASSIFIED'].includes(blocker.code))).toBe(true);
      expect(result.riskAccepted).toBe(false);
    }
  });

  it('requires current supporting refs for exact bounded required-spike outcomes', async () => {
    const f = fixture({ requiredSpike: true });
    const result = await f.service.evaluate({ productRef: f.productRef });
    expect(result).toMatchObject({ status: 'ready', citations: { spikeResults: [expect.objectContaining({ spike: 'Validate supplier contract.' })] } });
  });

  it('blocks a proposed current architecture decision associated through exact source overlap', async () => {
    const f = fixture();
    const proposedRef = exactRef('decision.proposed', 'decision.proposed-v1');
    const proposed = record(proposedRef, 'decision', {
      kind: 'technology', status: 'proposed', alternatives: [{ id: 'ALT-hosted', outcome: 'deferred' }],
      extensions: { 'sdlc.architecture-decision-proposal': { completeness: 'complete', sourceRefs: [f.requirementRef, f.issueRef, f.driverRef], alternatives: [] } },
    });
    f.recordsMap.set(proposedRef.logicalId, [proposed]);
    const result = await f.service.evaluate({ productRef: f.productRef });
    expect(result).toMatchObject({ status: 'not-ready', blockers: expect.arrayContaining([expect.objectContaining({ code: 'DECISION_NOT_SELECTED' })]) });
  });

  it('blocks unresolved architecture-gate planning issues and exact source conflicts', async () => {
    const f = fixture();
    const issue = f.recordsMap.get(f.issueRef.logicalId)?.[0];
    issue.payload.state = 'active';
    issue.payload.materiality = 'blocking';
    issue.payload.affectedGates = ['architecture-ready'];
    const result = await f.service.evaluate({ productRef: f.productRef });
    expect(result.blockers).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'ARCHITECTURE_ISSUE_AMBIGUITY_ACTIVE' })]));

    const conflict = fixture();
    const accepted = conflict.recordsMap.get(conflict.acceptedDecisionRef.logicalId)?.[0];
    accepted.payload.extensions['sdlc.architecture-selection-finalization'].productRef = exactRef('feature.other');
    await expect(conflict.service.evaluate({ productRef: conflict.productRef })).resolves.toMatchObject({
      status: 'not-ready', blockers: expect.arrayContaining([expect.objectContaining({ code: 'ARCHITECTURE_DECISION_PROVENANCE_CONFLICT' })]),
    });
  });

  it('orders blockers deterministically by contract group and stable reason code', async () => {
    const f = fixture({ selected: false, riskClassification: 'high-impact' });
    const issue = f.recordsMap.get(f.issueRef.logicalId)?.[0];
    issue.payload.state = 'active';
    issue.payload.affectedGates = ['requirements-ready', 'architecture-ready'];
    const result = await f.service.evaluate({ productRef: f.productRef });
    const codes = result.blockers.map((reason: any) => reason.code);
    expect(codes).toEqual([...codes].sort((left, right) => {
      const group = (code: string) => code.startsWith('PRODUCT_') ? 0 : code.startsWith('REQUIREMENTS_') ? 1 : code.startsWith('RISK_') || code.startsWith('ARCHITECTURE_ISSUE') ? 2 : code.startsWith('ARCHITECTURE_DRIVER') ? 3 : code.startsWith('DECISION_') || code.startsWith('ARCHITECTURE_DECISION') ? 4 : 5;
      return group(left) - group(right) || left.localeCompare(right);
    }));
  });

  it('is deterministic, changes its digest with exact source content, and exposes no persistence seam', async () => {
    const f = fixture();
    const input = { productRef: f.productRef };
    const first = await f.service.evaluate(input);
    const repeated = await f.service.evaluate(input);
    const product = f.recordsMap.get(f.productRef.logicalId)?.[0];
    product.payload.productBoundary.desiredOutcome = { statement: 'Changed outcome.', observableResult: 'Current boundary changes the digest.' };
    const changed = await f.service.evaluate(input);
    expect(repeated).toEqual(first);
    expect(changed.inputDigest).not.toBe(first.inputDigest);
    expect(f.records.create).not.toHaveBeenCalled();
    expect(f.records.update).not.toHaveBeenCalled();
    expect(f.records.delete).not.toHaveBeenCalled();
  });
});
