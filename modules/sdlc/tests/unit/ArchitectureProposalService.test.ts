import { describe, expect, it } from 'vitest';
import { ArchitectureProposalError, submitArchitectureProposal, validateArchitectureProposal } from '../../src/ArchitectureProposalService.mjs';
import { architectureProposerAgentWork, architectureProposerCompatibility } from '../../src/agent-work/architectureProposer.agentWork.mjs';
import { vdbDomainModule } from '../../index.mjs';
import { AgentWorkDefinitionAdmission } from '../../../../src/core/agentWork/index.js';
import { SchemaValidator } from '../../../../src/core/schemas/SchemaValidator.js';

const digest = `sha256:${'a'.repeat(64)}`;
const driverRef = { namespace: 'team', logicalId: 'driver.local', recordId: 'driver-local-v1', version: 1 };
const requirementRef = { namespace: 'team', logicalId: 'requirement.local', recordId: 'requirement-local-v1', version: 1 };
const riskRef = { namespace: 'team', logicalId: 'risk.privacy', recordId: 'risk-privacy-v1', version: 1 };
const repository = { namespace: 'team', logicalId: 'repository', recordId: 'repository-v1', version: 1 };
const host = { attemptId: 'attempt-1', sessionId: 'session-1', profileId: 'sdlc.architecture-proposer@1', profileDeclarationVersion: 1, contextDigest: digest, targetRef: 'work-item-1@1', repository, branch: 'main', sourceRefs: [driverRef, requirementRef, riskRef] };
const base = { summary: 'Compare bounded local-first and hosted alternatives without selecting one.', alternatives: [{ id: 'ALT-local-first', description: 'Retain bounded local-first behavior.', tradeOffs: ['Lower connectivity dependency; backup remains a concern.'], assumptions: ['The initial dataset remains small.'], requiredSpikes: ['Measure recovery interval under representative data.'], sourceRefs: [driverRef, requirementRef] }, { id: 'ALT-hosted', description: 'Evaluate hosted operation as a later alternative.', tradeOffs: ['Potential availability gains; privacy and cost require review.'], assumptions: ['A human/policy authority reviews privacy impact.'], requiredSpikes: ['Validate unknown supplier API contract.'], sourceRefs: [driverRef, riskRef] }] };

describe('P9-56 restricted architecture-proposal role/profile/tools', () => {
  it('returns bounded provenance-backed proposal material without selection or readiness authority', () => {
    const result = validateArchitectureProposal(base, host);
    expect(result).toMatchObject({ status: 'accepted', authority: 'deterministic-validation-required', provenance: { profileId: host.profileId, targetRef: host.targetRef, contextDigest: digest } });
    expect(result.proposalRef).toMatch(/^proposal:[0-9a-f]{64}$/u);
    expect(result.proposal.alternatives).toHaveLength(2);
    expect(result).not.toHaveProperty('selectedTechnology');
    expect(result).not.toHaveProperty('ready');
    expect(result).not.toHaveProperty('finalized');
  });

  it.each([
    ['foreign source', { alternatives: [{ ...base.alternatives[0], sourceRefs: [{ namespace: 'other', logicalId: 'driver', recordId: 'foreign', version: 1 }] }] }, 'SOURCE_INVALID'],
    ['duplicate alternative', { alternatives: [{ ...base.alternatives[0] }, { ...base.alternatives[1], id: 'ALT-local-first' }] }, 'ALTERNATIVE_INVALID'],
    ['technology selection field', { selectedTechnology: 'postgres' }, 'INPUT_INVALID'],
  ])('rejects %s without authority', (_name, override, reasonCode) => {
    if (override.selectedTechnology) expect(() => validateArchitectureProposal({ ...base, ...override }, host)).toThrowError(expect.objectContaining({ reasonCode: 'INPUT_INVALID' } satisfies Partial<ArchitectureProposalError>));
    else expect(() => validateArchitectureProposal({ ...base, ...override }, host)).toThrowError(expect.objectContaining({ reasonCode } satisfies Partial<ArchitectureProposalError>));
  });

  it('returns schema-valid actionable feedback for malformed or stale host context', () => {
    const result = submitArchitectureProposal({ ...base, alternatives: [{ ...base.alternatives[0], sourceRefs: [riskRef] }] }, { ...host, sourceRefs: [driverRef] });
    expect(result).toMatchObject({ status: 'rejected', reasonCode: 'SOURCE_INVALID', retryable: true, authority: 'deterministic-validation-required' });
    expect(new SchemaValidator().validate(architectureProposerAgentWork.definition.output.resultSchema, result).valid).toBe(true);
  });

  it('publishes a distinct profile/tool pair and admits through generic core without an SDLC branch', () => {
    expect(vdbDomainModule.agentWorkDefinitions).toContain(architectureProposerAgentWork);
    expect(architectureProposerCompatibility).toMatchObject({ definitionId: 'sdlc.architecture-proposer', profileId: 'sdlc.architecture-proposer@1', providerId: 'sdlc.architecture-proposal', outputContractId: 'sdlc.architecture-proposal.v1' });
    const tools = vdbDomainModule.agentToolDefinitions.filter((tool) => tool.profileId === host.profileId);
    expect(tools.map((tool) => tool.operationId)).toEqual(['sdlc.architecture-proposer.read-bounded-context@1', 'sdlc.architecture-proposer.propose@1']);
    expect(tools.every((tool) => tool.mutability === 'read-only')).toBe(true);
    const admission = new AgentWorkDefinitionAdmission();
    const generation = admission.admit({ moduleId: 'sdlc', moduleVersion: '1.0.0', sourceIntegrity: `sha256:${'b'.repeat(64)}`, definitions: [architectureProposerAgentWork], directTargetProviders: [{ providerId: 'sdlc.architecture-proposal', version: '1.0.0', resolveTarget: async () => null }], directReadinessProviders: [{ providerId: 'sdlc.architecture-proposal', version: '1.0.0', evaluateReadiness: async (target) => ({ target, outcome: 'blocked', inputDigest: digest, policy: { id: 'p', version: '1' }, evaluator: { id: 'e', version: '1' }, reasons: [] }), findDirtyTargets: async () => [] }] });
    expect(generation.generation).toBe(1);
    expect(admission.resolve('sdlc.architecture-proposer', '1.0.0').descriptor.profile.profileId).toBe(host.profileId);
  });
});