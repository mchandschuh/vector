import { describe, expect, it } from 'vitest';
import { validateWorkflowProfileDefinitions } from '../../../src/core/modules/workflowProfileDefinitions.js';
import { sdlcWorkflowProfileDefinitions } from '../../../modules/sdlc/src/WorkflowProfileDefinitions.mjs';

const source = { moduleId: 'sdlc', moduleVersion: '1.0.0', sourceKind: 'local-path' as const, canonicalSourceLocation: '/trusted/sdlc', entrypoint: 'index.mjs', apiVersion: 1 as const };

describe('trusted Workflow profile definitions', () => {
  it('admits all seven SDLC roles with denied authority and exact successor policy', () => {
    expect(sdlcWorkflowProfileDefinitions.map((definition) => definition.profileId)).toEqual([
      'sdlc.clarification-author@1', 'sdlc.architecture-proposer@1', 'sdlc.requirement-author@1', 'sdlc.test-planner@1', 'sdlc.hello-world-implementor@1', 'sdlc.hello-world-python-implementor@1', 'sdlc.independent-reviewer@1',
    ]);
    expect(() => validateWorkflowProfileDefinitions(sdlcWorkflowProfileDefinitions, source)).not.toThrow();
    expect(sdlcWorkflowProfileDefinitions.find((definition) => definition.profileId === 'sdlc.clarification-author@1')?.agentSettings.modelChain).toEqual([
      { provider: 'openrouter', model: 'openai/gpt-5.6-luna' },
    ]);
    expect(sdlcWorkflowProfileDefinitions.find((definition) => definition.profileId === 'sdlc.clarification-author@1')?.agentSettings.systemPrompt).toContain('Clarification proposed.');
    const requirementAuthor = sdlcWorkflowProfileDefinitions.find((definition) => definition.profileId === 'sdlc.requirement-author@1');
    expect(requirementAuthor).toMatchObject({
      declarationVersion: 1,
      roleId: 'sdlc.requirement-author',
      capabilityIds: ['cap.requirement.read', 'cap.requirement.propose'],
      allowedToolOperationIds: ['sdlc.requirement-author.read-bounded-context@1', 'sdlc.requirement-author.propose@1'],
      filesystemPosture: 'none',
      networkPosture: 'none',
      outputContractId: 'sdlc.requirement-proposal.v1',
    });
    expect(requirementAuthor?.agentSettings.modelChain).toEqual([{ provider: 'openrouter', model: 'openai/gpt-5.6-luna' }]);
    expect(requirementAuthor?.agentSettings.systemPrompt).toContain('do not finalize requirements');
    expect(requirementAuthor?.agentSettings.systemPrompt).toContain('Requirement proposal submitted.');
    expect(requirementAuthor?.descriptorDigest).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(requirementAuthor?.capabilityIds).not.toEqual(expect.arrayContaining(['cap.hello-world.implement', 'cap.review.recommend']));
    expect(sdlcWorkflowProfileDefinitions.every((definition) => Object.values(definition.deniedAuthority).every((value) => value === false))).toBe(true);
    expect(sdlcWorkflowProfileDefinitions.every((definition) => definition.successorPackagePolicy.silentRetargetAllowed === false)).toBe(true);
  });

  it.each([
    ['duplicate profile IDs', [...sdlcWorkflowProfileDefinitions, sdlcWorkflowProfileDefinitions[0]]],
    ['source identity mismatch', [{ ...sdlcWorkflowProfileDefinitions[0], moduleVersion: '9.0.0' }]],
    ['secret setting', [{ ...sdlcWorkflowProfileDefinitions[0], agentSettings: { ...sdlcWorkflowProfileDefinitions[0].agentSettings, apiKey: 'forbidden' } }]],
    ['authority grant', [{ ...sdlcWorkflowProfileDefinitions[0], deniedAuthority: { ...sdlcWorkflowProfileDefinitions[0].deniedAuthority, canExecute: true } }]],
  ])('rejects %s', (_label, definitions) => expect(() => validateWorkflowProfileDefinitions(definitions, source)).toThrow());
});