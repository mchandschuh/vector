import { mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AgentWorkProviderRequestComposer, normalizeAgentWorkDefinition } from '../../../src/core/agentWork/index.js';
import type { AgentWorkAdmissionModule, AgentWorkDefinitionContribution, AgentWorkPromptContext } from '../../../src/core/agentWork/contracts.js';
import type { WorkflowAgentRuntimeConfiguration, WorkflowTarget } from '../../../src/core/workflow/contracts.js';
import { contribution } from '../../fixtures/modules/agent-work-portability/index.mjs';

const digest = `sha256:${'a'.repeat(64)}` as const;
const target: WorkflowTarget = {
  providerId: 'synthetic.agent-work',
  providerVersion: '1.0.0',
  target: { namespace: 'synthetic', logicalId: 'work', recordId: 'work-v1', version: 1 },
  versionDigest: digest,
  repositoryScope: { repository: { namespace: 'synthetic', logicalId: 'repo', recordId: 'repo-v1', version: 1 }, branch: 'main' },
};
const runtime: WorkflowAgentRuntimeConfiguration = {
  profileId: 'synthetic.profile',
  declarationVersion: 1,
  roleId: 'synthetic-agent-work',
  agentSettings: { systemPrompt: 'profile prompt', modelChain: [{ provider: 'synthetic', model: 'fixture' }] },
};
const taskSchema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'Synthetic task',
  description: 'A bounded synthetic task supplied to the model.',
  type: 'object',
  additionalProperties: false,
  required: ['value'],
  properties: { value: { description: 'The bounded task value.', type: 'string' } },
};

function moduleFor(definitions: readonly AgentWorkDefinitionContribution[]): AgentWorkAdmissionModule {
  return { moduleId: 'synthetic-agent-work', moduleVersion: '1.0.0', sourceIntegrity: digest, definitions, directTargetProviders: [], directReadinessProviders: [] };
}

function admitted(completion: NonNullable<AgentWorkDefinitionContribution['definition']['completion']>) {
  const base = contribution as unknown as AgentWorkDefinitionContribution;
  const updated = {
    ...base,
    definition: { ...base.definition, bounds: { ...base.definition.bounds, maxContextRefs: 4 }, completion },
    prompt: { ...base.prompt, implementation: async () => JSON.stringify({ value: 'bounded' }) },
  } as AgentWorkDefinitionContribution;
  return normalizeAgentWorkDefinition(moduleFor([updated]), updated);
}

function context(definition: ReturnType<typeof admitted>['descriptor'], inputDigest = digest): AgentWorkPromptContext {
  return { definition: { definitionId: definition.definitionId, definitionVersion: definition.definitionVersion, descriptorDigest: definition.descriptorDigest }, target, inputRefs: [target.target], inputDigest, selectionSequence: 7n, facts: { bounded: true } };
}

describe('AgentWorkProviderRequestComposer', () => {
  it('composes exact profile, schemas, ordered files, and provenance without file contents', async () => {
    const root = await mkdtemp(join(tmpdir(), 'vector-agent-work-'));
    try {
      await writeFile(join(root, 'first.md'), 'PRIVATE_CONTEXT_FIRST', 'utf8');
      await writeFile(join(root, 'second.json'), '{"safe":true}', 'utf8');
      const definition = admitted({ taskSchema, referenceFiles: [
        { name: 'first', path: 'first.md', type: 'text/markdown', purpose: 'Primary bounded reference.' },
        { name: 'second', path: 'second.json', type: 'application/json', purpose: 'Secondary bounded reference.' },
      ], maxFileBytes: 128, maxTotalFileBytes: 256 });
      const result = await new AgentWorkProviderRequestComposer().compose({ admitted: definition, context: context(definition.descriptor), sessionId: 'session-1', attemptId: 'attempt-1', runtime, approvedReadOnlyRoot: root });
      expect(result.llm).toMatchObject({ provider: 'synthetic', model: 'fixture', task: '{"value":"bounded"}', outputSchema: JSON.stringify({ type: 'object' }) });
      expect(JSON.parse(result.llm.taskSchema ?? '{}')).toEqual(taskSchema);
      expect(result.llm.files).toEqual([
        { name: 'first', path: 'first.md', type: 'text/markdown', purpose: 'Primary bounded reference.', encoding: 'utf8' },
        { name: 'second', path: 'second.json', type: 'application/json', purpose: 'Secondary bounded reference.', encoding: 'utf8' },
      ]);
      expect(result.provenance.selectionWatermark).toBe('agent-work-journal:synthetic:7');
      expect(result.requestDigest).toMatch(/^sha256:[0-9a-f]{64}$/);
      expect(JSON.stringify(result)).not.toContain('PRIVATE_CONTEXT_FIRST');
      expect(result.configurationRoot).toBe(root);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('binds request identity to context provenance and rejects legacy definitions from this path', async () => {
    const root = await mkdtemp(join(tmpdir(), 'vector-agent-work-'));
    try {
      const definition = admitted({ referenceFiles: [], maxFileBytes: 1, maxTotalFileBytes: 1 });
      const composer = new AgentWorkProviderRequestComposer();
      const first = await composer.compose({ admitted: definition, context: context(definition.descriptor), sessionId: 'session-1', attemptId: 'attempt-1', runtime, approvedReadOnlyRoot: root });
      const second = await composer.compose({ admitted: definition, context: context(definition.descriptor, `sha256:${'b'.repeat(64)}`), sessionId: 'session-1', attemptId: 'attempt-1', runtime, approvedReadOnlyRoot: root });
      expect(second.requestDigest).not.toBe(first.requestDigest);

      const legacy = normalizeAgentWorkDefinition(moduleFor([contribution as unknown as AgentWorkDefinitionContribution]), contribution as unknown as AgentWorkDefinitionContribution);
      await expect(composer.compose({ admitted: legacy, context: context({ ...legacy.descriptor, descriptorDigest: legacy.descriptor.descriptorDigest }), sessionId: 'session-1', attemptId: 'attempt-1', runtime, approvedReadOnlyRoot: root })).rejects.toMatchObject({ reasonCode: 'AGENT_WORK_STRUCTURED_COMPLETION_UNDECLARED' });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('rejects traversal, symlink escape, and oversized references before provider use', async () => {
    const root = await mkdtemp(join(tmpdir(), 'vector-agent-work-'));
    const outside = await mkdtemp(join(tmpdir(), 'vector-agent-work-outside-'));
    try {
      await writeFile(join(root, 'large.txt'), '123456789', 'utf8');
      await writeFile(join(outside, 'outside.txt'), 'outside', 'utf8');
      await symlink(join(outside, 'outside.txt'), join(root, 'link.txt'));
      const composer = new AgentWorkProviderRequestComposer();
      const cases = [{ path: 'link.txt', reasonCode: 'AGENT_WORK_REFERENCE_FILE_SYMLINK' }] as const;
      for (const testCase of cases) {
        const definition = admitted({ referenceFiles: [{ name: 'reference', path: testCase.path, type: 'text/plain', purpose: 'bounded' }], maxFileBytes: 32, maxTotalFileBytes: 32 });
        await expect(composer.compose({ admitted: definition, context: context(definition.descriptor), sessionId: 'session-1', attemptId: 'attempt-1', runtime, approvedReadOnlyRoot: root })).rejects.toMatchObject({ reasonCode: testCase.reasonCode });
      }
      const oversized = admitted({ referenceFiles: [{ name: 'large', path: 'large.txt', type: 'text/plain', purpose: 'bounded' }], maxFileBytes: 4, maxTotalFileBytes: 4 });
      await expect(composer.compose({ admitted: oversized, context: context(oversized.descriptor), sessionId: 'session-1', attemptId: 'attempt-1', runtime, approvedReadOnlyRoot: root })).rejects.toMatchObject({ reasonCode: 'AGENT_WORK_REFERENCE_FILE_TOO_LARGE' });
    } finally {
      await rm(root, { recursive: true, force: true });
      await rm(outside, { recursive: true, force: true });
    }
  });

  it('rejects traversal declarations during admission before any provider request exists', () => {
    const base = contribution as unknown as AgentWorkDefinitionContribution;
    expect(() => normalizeAgentWorkDefinition(moduleFor([{ ...base, definition: { ...base.definition, completion: { referenceFiles: [{ name: 'bad', path: '../bad', type: 'text/plain', purpose: 'bad' }], maxFileBytes: 1, maxTotalFileBytes: 1 } } }]), { ...base, definition: { ...base.definition, completion: { referenceFiles: [{ name: 'bad', path: '../bad', type: 'text/plain', purpose: 'bad' }], maxFileBytes: 1, maxTotalFileBytes: 1 } } })).toThrow('AGENT_WORK_COMPLETION_FILE_DECLARATION_INVALID');
  });
});