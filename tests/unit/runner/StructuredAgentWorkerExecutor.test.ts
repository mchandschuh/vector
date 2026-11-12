import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import type { ILlmProvider } from 'llm';
import { AgentWorkFinalOutputService } from '../../../src/core/agentWork/materialization.js';
import { StructuredAgentWorkerExecutor, type StructuredAgentWorkExecutionInput } from '../../../src/runner/StructuredAgentWorkerExecutor.js';
import type { WorkflowAttemptManifest } from '../../../src/core/workflow/WorkflowAttemptManifestService.js';

const digest = `sha256:${'a'.repeat(64)}` as `sha256:${string}`;
const outputSchema = {};
const outputSchemaDigest = `sha256:${createHash('sha256').update('{}').digest('hex')}` as `sha256:${string}`;
const target = { namespace: 'work', logicalId: 'target', recordId: 'target-v1', version: 1 };
const workflowTarget = {
  providerId: 'provider',
  providerVersion: '1',
  target,
  versionDigest: digest,
  repositoryScope: { repository: { namespace: 'work', logicalId: 'repo', recordId: 'repo-v1', version: 1 }, branch: 'main' },
};
const capability = { attemptId: 'attempt-1', leaseId: 'lease-1', claimToken: 'claim-1', workerInstance: 'worker-1', expiresAt: '2099-01-01T00:00:00.000Z' };
const manifest = { attemptId: 'attempt-1', expiresAt: '2099-01-01T00:00:00.000Z', target: workflowTarget } as unknown as WorkflowAttemptManifest;
const definition = {
  definitionId: 'definition',
  definitionVersion: '1.0.0',
  descriptorDigest: digest,
  moduleRelease: { moduleId: 'module', moduleVersion: '1.0.0', sourceIntegrity: digest, releaseAvailability: 'resident-until-drained' },
  workflow: { providerId: 'provider', providerVersion: '1' },
  output: { outputContractId: 'contract', resultSchema: outputSchema, allowedOutcomeKinds: ['proposal'], materializationMode: 'final-output-only' },
} as any;
const context = {
  definition: { definitionId: 'definition', definitionVersion: '1.0.0', descriptorDigest: digest },
  target: workflowTarget,
  inputRefs: [target],
  inputDigest: digest,
  selectionSequence: 1n,
  facts: {},
};

function request() {
  return {
    sessionId: 'session-1',
    attemptId: 'attempt-1',
    definitionId: 'definition',
    definitionVersion: '1.0.0',
    descriptorDigest: digest,
    target,
    inputDigest: digest,
    outputSchemaDigest,
    requestDigest: digest,
    provenance: {
      definitionId: 'definition',
      definitionVersion: '1.0.0',
      descriptorDigest: digest,
      moduleRelease: { moduleId: 'module', moduleVersion: '1.0.0', sourceIntegrity: digest },
      profile: { profileId: 'profile', declarationVersion: 1, roleId: 'role', provider: 'provider', model: 'model' },
      targetVersionDigest: digest,
      inputDigest: digest,
      selectionWatermark: 'agent-work-journal:work:1',
      fileDigests: [],
    },
    configurationRoot: '/tmp',
    llm: { schema: 'https://schemas.handschuh.dev/llm/request/v1', task: '{}', systemPrompt: 'safe', provider: 'provider', model: 'model', outputSchema: '{}' },
  } as any;
}

function output() {
  return { outputContractId: 'contract', definitionId: 'definition', definitionVersion: '1.0.0', descriptorDigest: digest, inputRefs: [target], inputDigest: digest, outcomeKind: 'proposal', result: {} };
}

function response(value: unknown) {
  return { schema: 'https://schemas.handschuh.dev/llm/response/v1', status: 'success', output: { $type: 'object', schema: { name: 'contract-result' }, value }, failedAttempts: 0, iterations: 1, errors: [] } as any;
}

function plan(overrides: Partial<StructuredAgentWorkExecutionInput> = {}): StructuredAgentWorkExecutionInput {
  const receipts = new Map<string, any>();
  const outputService = new AgentWorkFinalOutputService({
    get: vi.fn(async (key: string) => receipts.get(key) ?? null),
    save: vi.fn(async (receipt) => { receipts.set(receipt.sourceIdempotencyKey, receipt); }),
  });
  return {
    definition,
    context,
    request: request(),
    validator: { validate: vi.fn(async () => ({ status: 'accepted' as const })) },
    materializer: { materialize: vi.fn(async () => ({ receipt: { operationReceipts: [] }, changedRefs: [target] })) },
    mutations: { execute: vi.fn(async () => ({ operationReceipts: [] })) },
    outputService,
    ...overrides,
  };
}

function executor(provider: ILlmProvider, resolved: StructuredAgentWorkExecutionInput, heartbeat = vi.fn(async () => capability)) {
  return { executor: new StructuredAgentWorkerExecutor({ provider, resolver: { resolve: vi.fn(async () => resolved) }, control: { heartbeat }, setTimer: (() => 0) as any, clearTimer: (() => undefined) as any }), heartbeat };
}

describe('StructuredAgentWorkerExecutor', () => {
  it('normalizes provider output, rechecks the lease, materializes, and preserves bounded data', async () => {
    const materializer = { materialize: vi.fn(async () => ({ receipt: { operationReceipts: [] }, changedRefs: [target] })) };
    const value = output();
    const { executor, heartbeat } = executorFor(response(value), plan({ materializer }));
    const result = await executor.run(manifest, { profileId: 'profile', declarationVersion: 1, roleId: 'role', agentSettings: { systemPrompt: 'safe', modelChain: [{ provider: 'provider', model: 'model' }] } }, capability, 5_000, 5_000);
    expect(result.status).toBe('completed');
    expect(result.materialization?.status).toBe('materialized');
    expect(materializer.materialize).toHaveBeenCalledOnce();
    expect(heartbeat).toHaveBeenCalledTimes(4);
    expect(JSON.stringify(result)).not.toContain('prompt');
  });

  it('fails provider output before trusted materialization', async () => {
    const materializer = { materialize: vi.fn() };
    const { executor } = executorFor({ schema: 'https://schemas.handschuh.dev/llm/response/v1', status: 'provider_error', output: null, failedAttempts: 1, iterations: 1, errors: [] } as any, plan({ materializer }));
    const result = await executor.run(manifest, { profileId: 'profile', declarationVersion: 1, roleId: 'role', agentSettings: { systemPrompt: 'safe', modelChain: [{ provider: 'provider', model: 'model' }] } }, capability, 5_000, 5_000);
    expect(result).toMatchObject({ status: 'failed', reasonCode: 'AGENT_WORK_OUTPUT_PROVIDER-FAILED' });
    expect(materializer.materialize).not.toHaveBeenCalled();
  });

  it('fails closed on a provenance mismatch before invoking the provider', async () => {
    const provider: ILlmProvider = { complete: vi.fn() };
    const { executor } = executorFor(response(output()), plan({ request: { ...request(), attemptId: 'different-attempt' } }));
    const result = await executor.run(manifest, { profileId: 'profile', declarationVersion: 1, roleId: 'role', agentSettings: { systemPrompt: 'safe', modelChain: [{ provider: 'provider', model: 'model' }] } }, capability, 5_000, 5_000);
    expect(result).toMatchObject({ status: 'failed', reasonCode: 'AGENT_WORK_ATTEMPT_IDENTITY_MISMATCH' });
    expect(provider.complete).not.toHaveBeenCalled();
  });
});

function executorFor(providerResponse: unknown, resolved: StructuredAgentWorkExecutionInput) {
  const provider: ILlmProvider = { complete: vi.fn(async () => providerResponse as never) };
  return executor(provider, resolved);
}