import { describe, expect, it } from 'vitest';
import { requirementAuthorAgentWork, requirementAuthorCompatibility } from '../../src/agent-work/requirementAuthor.agentWork.mjs';
import { vdbDomainModule } from '../../index.mjs';
import { AgentWorkDefinitionAdmission } from '../../../../src/core/agentWork/index.js';

describe('SDLC requirement-author AgentWork migration', () => {
  it('publishes one exact bundled definition without changing the legacy profile/tool contract', () => {
    expect(vdbDomainModule.agentWorkDefinitions).toEqual(expect.arrayContaining([requirementAuthorAgentWork]));
    expect(requirementAuthorCompatibility).toMatchObject({ definitionId: 'sdlc.requirement-author', profileId: 'sdlc.requirement-author@1', providerId: 'sdlc.repository-bound-planning', outputContractId: 'sdlc.requirement-proposal.v1' });
    expect(requirementAuthorCompatibility.toolOperationIds).toEqual(['sdlc.requirement-author.read-bounded-context@1', 'sdlc.requirement-author.propose@1']);
  });

  it('admits through generic core with exact provider bindings and no SDLC core branch', () => {
    const registry = new AgentWorkDefinitionAdmission();
    const generation = registry.admit({ moduleId: 'sdlc', moduleVersion: '1.0.0', sourceIntegrity: `sha256:${'b'.repeat(64)}`, definitions: [requirementAuthorAgentWork], directTargetProviders: [
      { providerId: 'sdlc.repository-bound-planning', version: '1.0.0', resolveTarget: async () => null },
    ], directReadinessProviders: [{ providerId: 'sdlc.repository-bound-planning', version: '1.0.0', evaluateReadiness: async (target) => ({ target, outcome: 'blocked', inputDigest: `sha256:${'b'.repeat(64)}`, policy: { id: 'p', version: '1' }, evaluator: { id: 'e', version: '1' }, reasons: [] }), findDirtyTargets: async () => [] }] });
    expect(generation.generation).toBe(1);
    expect(registry.resolve('sdlc.requirement-author', '1.0.0').descriptor.workflow).toMatchObject({ providerId: 'sdlc.repository-bound-planning', providerVersion: '1.0.0' });
  });
});