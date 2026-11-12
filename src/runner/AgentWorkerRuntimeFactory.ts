import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ClineCore } from '@cline/sdk';
import { randomUUID } from 'node:crypto';
import type { ClineSdkFactory } from './ClineAdapter.js';
import { selectAgentWorkerExecutionMode, type AgentWorkerExecutionMode } from './AgentWorkerExecutionMode.js';
import { AgentWorkerProcess, type AgentWorkerRuntimeFactory as RuntimeFactory } from './AgentWorkerProcess.js';
import { WorkerControlClient } from './WorkerControlClient.js';
import type { WorkflowAgentRuntimeConfiguration } from '../core/workflow/contracts.js';
import type { WorkflowAttemptManifest } from '../core/workflow/WorkflowAttemptManifestService.js';
import type { ILlmProvider } from 'llm';
import { StructuredAgentWorkerExecutor, type StructuredAgentWorkExecutionResolver } from './StructuredAgentWorkerExecutor.js';

export const DEFAULT_AGENT_WORKER_EXECUTION_MODE: AgentWorkerExecutionMode = 'cline-compatibility';

export function resolveAgentWorkerExecutionMode(value = process.env.VECTOR_AGENT_EXECUTION_MODE): AgentWorkerExecutionMode {
  const mode = value?.trim() || DEFAULT_AGENT_WORKER_EXECUTION_MODE;
  if (mode !== 'cline-compatibility' && mode !== 'structured-completion') throw new Error('AGENT_WORKER_EXECUTION_MODE_INVALID');
  return mode;
}

export function createAgentWorkerRuntimeFactory(
  mode: AgentWorkerExecutionMode,
  creators: {
    readonly clineCompatibility: () => Promise<AgentWorkerProcess>;
    readonly structuredCompletion: () => Promise<AgentWorkerProcess>;
  },
): RuntimeFactory {
  return {
    create: async () => selectAgentWorkerExecutionMode(mode, creators),
  };
}

export function createStructuredAgentWorkerProcess(options: {
  readonly protocol: WorkerControlClient;
  readonly sdk: ClineSdkFactory;
  readonly provider: ILlmProvider;
  readonly resolver: StructuredAgentWorkExecutionResolver;
  readonly workerInstance?: string;
  readonly registrationGeneration: number;
  readonly registerRequest: Omit<Parameters<WorkerControlClient['register']>[0], 'workerInstance'>;
  readonly resolveRuntime: (manifest: WorkflowAttemptManifest) => Promise<WorkflowAgentRuntimeConfiguration>;
}): AgentWorkerProcess {
  const executor = new StructuredAgentWorkerExecutor({ provider: options.provider, resolver: options.resolver, control: options.protocol });
  return new AgentWorkerProcess({
    protocol: options.protocol,
    sdk: options.sdk,
    structuredExecutor: executor,
    workerInstance: options.workerInstance,
    registrationGeneration: options.registrationGeneration,
    registerRequest: options.registerRequest,
    resolveRuntime: options.resolveRuntime,
  });
}

/** Deployment hook for assembling the worker's remote protocol and provider SDK. */
export async function loadConfiguredAgentWorkerFactory(): Promise<RuntimeFactory> {
  const executionMode = resolveAgentWorkerExecutionMode();
  const modulePath = process.env.VECTOR_AGENT_WORKER_RUNTIME_MODULE;
  if (modulePath) {
    const imported = await import(modulePath);
    if (!imported?.createAgentWorkerProcess || typeof imported.createAgentWorkerProcess !== 'function') throw new Error('AGENT_WORKER_RUNTIME_FACTORY_INVALID');
    return createAgentWorkerRuntimeFactory(executionMode, {
      clineCompatibility: () => imported.createAgentWorkerProcess() as Promise<AgentWorkerProcess>,
      structuredCompletion: async () => {
        if (!imported?.createStructuredAgentWorkerProcess || typeof imported.createStructuredAgentWorkerProcess !== 'function') throw new Error('AGENT_WORKER_STRUCTURED_COMPLETION_RUNTIME_UNAVAILABLE');
        return imported.createStructuredAgentWorkerProcess() as Promise<AgentWorkerProcess>;
      },
    });
  }
  const endpoint = process.env.VECTOR_SERVER_ENDPOINT;
  const profileId = process.env.VECTOR_AGENT_PROFILE_ID;
  const declarationVersion = Number(process.env.VECTOR_AGENT_PROFILE_VERSION ?? '1');
  const capabilities = (process.env.VECTOR_AGENT_CAPABILITIES ?? '').split(',').map((value) => value.trim()).filter(Boolean);
  if (!endpoint || !profileId || capabilities.length === 0) throw new Error('AGENT_WORKER_RUNTIME_CONFIGURATION_REQUIRED');
  const protocol = new WorkerControlClient(endpoint);
  const sdk: ClineSdkFactory = { create: async () => {
    const core = await ClineCore.create({ clientName: 'vector-agent-worker', backendMode: 'local' });
    const sessionId = `worker-session-${randomUUID()}`;
    return { sessionId, start: (input) => core.start({ prompt: input.prompt, interactive: false, config: { ...input.config } as never }) as never, stop: async () => core.stop(sessionId), dispose: async () => core.dispose(), abort: async () => core.abort(sessionId) };
  } };
  return createAgentWorkerRuntimeFactory(executionMode, {
    clineCompatibility: async () => new AgentWorkerProcess({
      protocol,
      sdk,
      workerInstance: process.env.VECTOR_AGENT_WORKER_INSTANCE,
      registrationGeneration: Number(process.env.VECTOR_AGENT_WORKER_GENERATION ?? '1'),
      registerRequest: { profileReferences: [{ profileId, declarationVersion }], grantedCapabilityIds: capabilities, sourceAuthority: process.env.VECTOR_AGENT_SOURCE_AUTHORITY ?? 'vector-agent-worker', sourceIdempotencyKey: process.env.VECTOR_AGENT_REGISTRATION_KEY ?? `registration:${process.pid}`, expiresInMs: Number(process.env.VECTOR_AGENT_REGISTRATION_TTL_MS ?? '60000'), safeMetadata: { runnerVersion: 'vector-agent-worker', executionMode } },
      resolveRuntime: async (manifest: WorkflowAttemptManifest): Promise<WorkflowAgentRuntimeConfiguration> => ({ profileId: manifest.profileId, declarationVersion: manifest.profileDeclarationVersion, roleId: process.env.VECTOR_AGENT_ROLE_ID ?? manifest.profileId, agentSettings: { systemPrompt: process.env.VECTOR_AGENT_SYSTEM_PROMPT ?? 'Execute only the bounded operations selected in the manifest.', modelChain: [{ provider: process.env.VECTOR_AGENT_PROVIDER ?? 'openrouter', model: process.env.VECTOR_AGENT_MODEL ?? 'openai/gpt-4o-mini' }] }, ...(process.env.VECTOR_AGENT_API_KEY ? { apiKey: process.env.VECTOR_AGENT_API_KEY } : {}) }),
    }),
    structuredCompletion: async () => { throw new Error('AGENT_WORKER_STRUCTURED_COMPLETION_RUNTIME_UNAVAILABLE'); },
  });
}

export async function assertWorkerBuild(root = join(dirname(fileURLToPath(import.meta.url)), '../..')): Promise<void> {
  await readFile(join(root, 'dist', 'runner', 'AgentWorkerProcess.js'));
}