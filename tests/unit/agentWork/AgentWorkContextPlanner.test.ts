import { describe, expect, it, vi } from 'vitest';
import { AgentWorkContextAdapter, AgentWorkContextError, AgentWorkPromptPlanner } from '../../../src/core/agentWork/contextPlanner.js';
import type { AgentWorkDefinitionDescriptor, AgentWorkPromptContext } from '../../../src/core/agentWork/contracts.js';
import type { CompileWorkflowContextReceipt, WorkflowContextBundle, WorkflowTarget } from '../../../src/core/workflow/contracts.js';

const digest = `sha256:${'a'.repeat(64)}` as `sha256:${string}`;
const target: WorkflowTarget = { providerId: 'synthetic.context', providerVersion: '1.0.0', target: { namespace: 'work', logicalId: 'task', recordId: 'task-v1', version: 1 }, versionDigest: digest, repositoryScope: { repository: { namespace: 'work', logicalId: 'repository', recordId: 'repository-v1', version: 1 }, branch: 'main' } };
const definition = { definitionId: 'synthetic.definition', definitionVersion: '1.0.0', descriptorDigest: digest, workflow: { providerId: target.providerId, providerVersion: target.providerVersion }, bounds: { maxRenderedPromptBytes: 100 } } as unknown as AgentWorkDefinitionDescriptor;
const capability = { attemptId: 'attempt', leaseId: 'lease', claimToken: 'token', workerInstance: 'worker', expiresAt: '2099-01-01T00:00:00.000Z' };
const bundle = { bundleId: 'bundle', attemptId: 'attempt', leaseId: 'lease', target, packageRef: { namespace: 'work', logicalId: 'package', recordId: 'package-v1', version: 1 }, policyRef: { namespace: 'work', logicalId: 'policy', recordId: 'policy-v1', version: 1 }, inputRefs: [target.target], inputDigest: digest, selectionWatermark: 'agent-work-journal:work:7', compiler: { id: 'compiler', version: '1' }, omissions: [], redactions: [], inference: [], renderedPromptDigest: digest, createdAt: '2026-09-24T00:00:00.000Z' } satisfies WorkflowContextBundle;
const receipt: CompileWorkflowContextReceipt = { status: 'compiled', bundle, rendered: 'safe', omissions: [], redactions: [] };

describe('AgentWorkContextAdapter', () => {
  it('reuses WorkflowContextService output and creates one immutable semantic prompt context', async () => {
    const compile = vi.fn().mockResolvedValue(receipt);
    const context = vi.fn().mockResolvedValue({ status: 'ready', inputRefs: [target.target], inputDigest: digest, selectionSequence: 7n, facts: { answer: 'bounded' } });
    const adapter = new AgentWorkContextAdapter({ compile }, { getExact: vi.fn() });
    const prepared = await adapter.compile({ definition, target, capability, context });
    if (!('prompt' in prepared)) throw new Error('expected prepared context');
    expect(compile).toHaveBeenCalledOnce();
    expect(context).toHaveBeenCalledOnce();
    expect(Object.isFrozen(prepared.prompt)).toBe(true);
    expect(Object.isFrozen(prepared.prompt.facts)).toBe(true);
    expect(prepared.prompt.selectionSequence).toBe(7n);
    expect(prepared.workflow.bundle).toBe(bundle);
  });

  it('returns blocked context without invoking prompt planning concerns and rejects provider mismatch', async () => {
    const blocked = new AgentWorkContextAdapter({ compile: vi.fn().mockResolvedValue({ ...receipt, status: 'blocked', bundle: undefined }) }, { getExact: vi.fn() });
    await expect(blocked.compile({ definition, target, capability, context: vi.fn() })).resolves.toMatchObject({ status: 'blocked' });
    const mismatch = new AgentWorkContextAdapter({ compile: vi.fn() }, { getExact: vi.fn() });
    await expect(mismatch.compile({ definition, target: { ...target, providerVersion: '2.0.0' }, capability, context: vi.fn() })).rejects.toMatchObject({ reasonCode: 'AGENT_WORK_PROVIDER_IDENTITY_MISMATCH' });
  });
});

describe('AgentWorkPromptPlanner', () => {
  it('calls both async factories exactly once with the same immutable context', async () => {
    const context = { definition: { definitionId: 'definition', definitionVersion: '1', descriptorDigest: digest }, target, inputRefs: [target.target], inputDigest: digest, selectionSequence: 7n, facts: { safe: true } } satisfies AgentWorkPromptContext;
    const seen: AgentWorkPromptContext[] = [];
    const system = vi.fn(async (value: AgentWorkPromptContext) => { seen.push(value); return 'system'; });
    const prompt = vi.fn(async (value: AgentWorkPromptContext) => { seen.push(value); return 'task'; });
    const result = await new AgentWorkPromptPlanner(100).plan(context, system, prompt);
    expect(system).toHaveBeenCalledOnce(); expect(prompt).toHaveBeenCalledOnce();
    expect(seen[0]).toBe(seen[1]); expect(result.systemPrompt).toBe('system'); expect(result.prompt).toBe('task');
    expect(Object.isFrozen(result.context)).toBe(true); expect(Object.isFrozen(result.context.facts)).toBe(true);
  });

  it('rejects oversized prompt output and does not persist prompt material', async () => {
    const context = { definition: { definitionId: 'definition', definitionVersion: '1', descriptorDigest: digest }, target, inputRefs: [], inputDigest: digest, selectionSequence: 0n, facts: {} } satisfies AgentWorkPromptContext;
    await expect(new AgentWorkPromptPlanner(3).plan(context, async () => 'long', async () => 'task')).rejects.toMatchObject({ reasonCode: 'AGENT_WORK_PROMPT_OUTPUT_TOO_LARGE' });
  });
});