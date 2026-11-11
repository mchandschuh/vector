import { describe, expect, it } from 'vitest';
import { AgentWorkDefinitionAdmission, normalizeAgentWorkDefinition } from '../../../src/core/agentWork/index.js';
import { contribution } from '../../fixtures/modules/agent-work-portability/index.mjs';
import type { AgentWorkAdmissionModule, AgentWorkDefinitionContribution } from '../../../src/core/agentWork/contracts.js';

const source = { moduleId: 'synthetic-agent-work', moduleVersion: '1.0.0', sourceIntegrity: `sha256:${'a'.repeat(64)}` as const };
const module = (definitions: readonly AgentWorkDefinitionContribution[] = [contribution as AgentWorkDefinitionContribution]): AgentWorkAdmissionModule => ({ ...source, definitions, directTargetProviders: [], directReadinessProviders: [] });

describe('AgentWorkDefinitionAdmission', () => {
  it('normalizes a local contribution into data-only descriptor and exact provider adapters', () => {
    const registry = new AgentWorkDefinitionAdmission();
    const generation = registry.admit(module());
    const admitted = registry.resolve('synthetic.agent-work-definition', '1.0.0');
    expect(generation.generation).toBe(1);
    expect(generation.targetProviders).toHaveLength(1);
    expect(generation.readinessProviders).toHaveLength(1);
    expect(admitted.descriptor.workflow).toMatchObject({ providerId: 'synthetic.agent-work', providerVersion: '1.0.0', targetProvider: { kind: 'definition-local' } });
    expect(JSON.stringify(admitted.descriptor)).not.toContain('resolveTarget');
    expect(admitted.descriptor.descriptorDigest).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(admitted.components.get('synthetic-agent-work.prompt.v1')).toBeTypeOf('function');
  });

  it('publishes no generation when a later contribution is invalid', () => {
    const registry = new AgentWorkDefinitionAdmission();
    const invalid = { ...contribution, definition: { ...contribution.definition, modelSelection: { mode: 'profile-primary', modelIndex: 1 } } } as unknown as AgentWorkDefinitionContribution;
    expect(() => registry.admit(module([contribution as AgentWorkDefinitionContribution, invalid]))).toThrow('AGENT_WORK_UNSUPPORTED_MODEL_SELECTION');
    expect(registry.generation).toMatchObject({ generation: 0, definitions: [], targetProviders: [], readinessProviders: [] });
  });

  it('rejects exact direct/local provider collisions before publication', () => {
    const direct = { providerId: 'synthetic.agent-work', version: '1.0.0', resolveTarget: async () => null };
    expect(() => registryWithDirect(direct)).toThrow('AGENT_WORK_TARGET_PROVIDER_COLLISION');
  });

  it('retains prior adapters and rejects a second active definition with the same Workflow identity', () => {
    const registry = new AgentWorkDefinitionAdmission();
    registry.admit(module());
    expect(registry.generation.targetProviders).toHaveLength(1);
    const second = { ...contribution, definition: { ...contribution.definition, definitionId: 'synthetic.agent-work-definition-two' } };
    expect(() => registry.admit({ ...module([second as AgentWorkDefinitionContribution]), directTargetProviders: [], directReadinessProviders: [] })).toThrow('AGENT_WORK_PROVIDER_IDENTITY_COLLISION');
    expect(registry.generation.generation).toBe(1);
    expect(registry.generation.targetProviders).toHaveLength(1);
  });

  it('allows multiple definitions to share one exact existing Workflow provider', () => {
    const directTarget = { providerId: 'synthetic.shared', version: '1.0.0', resolveTarget: async () => null };
    const directReadiness = { providerId: 'synthetic.shared', version: '1.0.0', evaluateReadiness: async (target: any) => ({ target, outcome: 'blocked', inputDigest: source.sourceIntegrity, policy: { id: 'p', version: '1' }, evaluator: { id: 'e', version: '1' }, reasons: [] }), findDirtyTargets: async () => [] };
    const first = { ...contribution, definition: { ...contribution.definition, definitionId: 'synthetic.existing-one' }, workflow: { ...contribution.workflow, providerId: 'synthetic.shared', providerVersion: '1.0.0', targetProvider: { kind: 'existing-provider' }, readinessProvider: { kind: 'existing-provider' } } } as unknown as AgentWorkDefinitionContribution;
    const second = { ...first, definition: { ...first.definition, definitionId: 'synthetic.existing-two' } };
    const registry = new AgentWorkDefinitionAdmission();
    const generation = registry.admit({ ...module([first, second]), directTargetProviders: [directTarget], directReadinessProviders: [directReadiness] });
    expect(generation.generation).toBe(1);
    expect(generation.definitions).toHaveLength(2);
    expect(generation.targetProviders).toHaveLength(1);
    expect(generation.readinessProviders).toHaveLength(1);
  });

  it('supports an existing provider only when the exact ID and version are present', () => {
    const existing = { providerId: 'synthetic.agent-work', version: '1.0.0', resolveTarget: async () => null };
    const existingContribution = { ...contribution, workflow: { ...contribution.workflow, targetProvider: { kind: 'existing-provider' }, readinessProvider: { kind: 'existing-provider' } } } as unknown as AgentWorkDefinitionContribution;
    expect(normalizeAgentWorkDefinition({ ...module([existingContribution]), directTargetProviders: [existing], directReadinessProviders: [{ providerId: 'synthetic.agent-work', version: '1.0.0', evaluateReadiness: async (target: any) => ({ target, outcome: 'blocked', inputDigest: source.sourceIntegrity, policy: { id: 'p', version: '1' }, evaluator: { id: 'e', version: '1' }, reasons: [] }), findDirtyTargets: async () => [] }] }, existingContribution).descriptor.workflow.targetProvider).toEqual({ kind: 'existing-provider' });
    expect(() => normalizeAgentWorkDefinition(module([existingContribution]), existingContribution)).toThrow('AGENT_WORK_TARGET_PROVIDER_UNAVAILABLE');
  });
});

function registryWithDirect(provider: { providerId: string; version: string; resolveTarget: () => Promise<null> }): AgentWorkDefinitionAdmission {
  const registry = new AgentWorkDefinitionAdmission();
  registry.admit({ ...module(), directTargetProviders: [provider] });
  return registry;
}