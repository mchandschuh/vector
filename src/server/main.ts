import { fileURLToPath } from 'node:url';
import { createCli, discoverCommands } from '../cli/main.js';
import { runCommandFileDocument } from '../core/cli/commandFileRunner.js';
import { startCliRuntime, type StartedCliRuntime } from '../core/cli/runtimeStartup.js';
import { DefaultErrorMapper } from '../core/contracts/ErrorMapper.js';
import { createVectorHttpServer, listenVectorHttpServer, type StartedVectorHttpServer } from './httpServer.js';
import { acquireVectorServerOwnership, VectorServerOwnershipError, type VectorServerOwnershipLease, type VectorServerOwnershipOptions } from './serverOwnership.js';
import { EmbeddingWorker } from '../core/embeddings/EmbeddingWorker.js';
import { EmbeddingSupervisor } from './embeddingSupervisor.js';
import { buildVectorHealth } from './health.js';
import { DurableOperationService, PostgresDurableOperationRepository } from '../core/operations/index.js';
import { AgentWorkReadinessCycle } from './agentWorkReadinessCycle.js';
import { AgentWorkReadinessSupervisor } from './agentWorkReadinessSupervisor.js';
import { VectorWorkerControlProtocol } from './workerControlProtocol.js';
import { assertCliCommandAuthority, type CommandAuthorityClass } from '../core/cli/commandAuthority.js';
import {
  PostgresWorkflowAttemptRepository,
  PostgresWorkflowContextBundleRepository,
  PostgresWorkflowProfileRepository,
  PostgresWorkflowWorkerRepository,
  WorkflowContextProviderRegistry,
  WorkflowContextService,
  WorkflowLeaseService,
  WorkflowProfileService,
  WorkflowRunnerControlService,
  WorkflowWorkerService,
  RecordServiceWorkflowTargetRecordReader,
  WorkflowAttemptManifestService,
} from '../core/workflow/index.js';

export interface VectorServerOptions {
  readonly host?: string;
  readonly port?: number;
  readonly controlHost?: string;
  readonly controlPort?: number;
  readonly maxBodyBytes?: number;
  readonly ownership?: VectorServerOwnershipOptions;
}

export async function startVectorServer(options: VectorServerOptions = {}): Promise<{ http: StartedVectorHttpServer; controlHttp: StartedVectorHttpServer; runtime: StartedCliRuntime; ownership: VectorServerOwnershipLease; embeddingSupervisor: EmbeddingSupervisor; operations: DurableOperationService; agentWorkSupervisor: AgentWorkReadinessSupervisor; workerProtocol: VectorWorkerControlProtocol }> {
  const host = options.host ?? process.env.VDB_HTTP_HOST ?? '0.0.0.0';
  const port = options.port ?? Number(process.env.VDB_HTTP_PORT ?? '10001');
  const controlHost = options.controlHost ?? process.env.VDB_CONTROL_HOST ?? '127.0.0.1';
  const controlPort = options.controlPort ?? Number(process.env.VDB_CONTROL_PORT ?? '10002');
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('VDB_HTTP_PORT must be an integer between 0 and 65535.');
  if (!Number.isInteger(controlPort) || controlPort < 0 || controlPort > 65535) throw new Error('VDB_CONTROL_PORT must be an integer between 0 and 65535.');
  const runtime = await startCliRuntime({ discoverCommands });
  let ownership: VectorServerOwnershipLease;
  try {
    ownership = await acquireVectorServerOwnership(runtime.config, options.ownership);
  } catch (error) {
    await runtime.close();
    throw error;
  }
  const embeddingSupervisor = new EmbeddingSupervisor({
    storage: runtime.context.storage,
    createWorker: () => new EmbeddingWorker({ storage: runtime.context.storage, embeddings: runtime.context.embeddings }),
  });
  const operations = new DurableOperationService({
    repository: new PostgresDurableOperationRepository(runtime.context.storage),
    execute: async (operation) => {
      if (operation.kind !== 'command-file') throw Object.assign(new Error(`Unsupported operation kind '${operation.kind}'.`), { code: 'OPERATION_KIND_UNSUPPORTED' });
      return runCommandFileDocument(operation.payload, runtime.registry, { runtimeContext: runtime.context, commandAuthorityClass: 'user' });
    },
  });
  const agentWorkCycle = new AgentWorkReadinessCycle({ storage: runtime.context.storage, modules: runtime.moduleRegistry });
  const agentWorkSupervisor = new AgentWorkReadinessSupervisor({ processCycle: () => agentWorkCycle.processCycle() });
  const workflowProfiles = new WorkflowProfileService(new PostgresWorkflowProfileRepository(runtime.context.storage));
  const workflowWorkers = new WorkflowWorkerService(workflowProfiles, new PostgresWorkflowWorkerRepository(runtime.context.storage));
  const workflowAttempts = new PostgresWorkflowAttemptRepository(runtime.context.storage);
  const workflowLeases = new WorkflowLeaseService(workflowAttempts, runtime.context.workflowReadiness);
  const workflowRecords = new RecordServiceWorkflowTargetRecordReader(runtime.context.records, runtime.context.relationships);
  const workflowBundles = new PostgresWorkflowContextBundleRepository(runtime.context.storage, workflowAttempts);
  const workflowContext = new WorkflowContextService(new WorkflowContextProviderRegistry(runtime.moduleRegistry), workflowRecords, workflowBundles);
  const workflowControl = new WorkflowRunnerControlService(runtime.context.workflowReconciliation, workflowLeases, workflowContext, runtime.context.workflowWaits, runtime.context.workflowCandidates, workflowWorkers);
  const workerProtocol = new VectorWorkerControlProtocol({
    control: workflowControl,
    workers: workflowWorkers,
    profiles: workflowProfiles,
    modules: runtime.moduleRegistry,
    context: workflowContext,
    manifests: new WorkflowAttemptManifestService(),
  });
  let commandQueue = Promise.resolve();
  const enqueue = <T>(operation: () => Promise<T>): Promise<T> => {
    const result = commandQueue.then(operation, operation);
    commandQueue = result.then(() => undefined, () => undefined);
    return result;
  };
  const commonHttpOptions = {
    maxBodyBytes: options.maxBodyBytes,
    health: () => buildVectorHealth({
      databaseConfigured: runtime.config.database.host.length > 0 && runtime.config.database.database.length > 0,
      loadedModules: runtime.moduleRegistry.getAll().length,
      embedding: embeddingSupervisor.getStatus(),
      agentWork: agentWorkSupervisor.getStatus(),
      externalWorkersConfigured: true,
    }) as unknown as Record<string, unknown>,
    readiness: () => {
      const health = buildVectorHealth({
        databaseConfigured: runtime.config.database.host.length > 0 && runtime.config.database.database.length > 0,
        loadedModules: runtime.moduleRegistry.getAll().length,
        embedding: embeddingSupervisor.getStatus(),
        agentWork: agentWorkSupervisor.getStatus(),
        externalWorkersConfigured: true,
      });
      return { ready: health.ready, body: health as unknown as Record<string, unknown> };
    },
    operations,
    workerProtocol,
    executeCli: async (args: readonly string[], authorityClass: CommandAuthorityClass) => {
      assertCliCommandAuthority(args, runtime.registry, authorityClass);
      let stdout = '';
      let stderr = '';
      let exitCode = 0;
      const cli = createCli([...runtime.commands], { args, embedded: true, adapterDeps: {
        runtimeContext: runtime.context,
        registry: runtime.registry,
        writeOut: (value) => { stdout += `${value}\n`; },
        writeErr: (value) => { stderr += `${value}\n`; },
        onError: (code) => { exitCode = code; },
      } });
      let parseError: Error | undefined;
      await cli.parseAsync(args, {}, (error, _argv, output) => {
        if (output) stdout += output;
        if (error) parseError = error;
      });
      if (parseError) {
        stderr += `${parseError.message}\n`;
        exitCode = exitCode || 1;
      }
      return { stdout, stderr, exitCode };
    },
    enqueue,
  };
  const executeCli = commonHttpOptions.executeCli;
  const executeCommandFile = (document: unknown, authorityClass: CommandAuthorityClass, options: { readonly dryRun?: boolean; readonly namespace?: string } = {}) => runCommandFileDocument(document, runtime.registry, { runtimeContext: runtime.context, commandAuthorityClass: authorityClass, dryRun: options.dryRun, namespace: options.namespace });
  const serverWithCommands = createVectorHttpServer({ ...commonHttpOptions, allowedAuthorityClasses: ['user'], executeCommandFile, executeCli });
  const controlServerWithCommands = createVectorHttpServer({ ...commonHttpOptions, allowedAuthorityClasses: ['maintenance', 'admin'], operations: undefined, workerProtocol: undefined, executeCommandFile, executeCli });
  let startedHttp: StartedVectorHttpServer | undefined;
  let startedControlHttp: StartedVectorHttpServer | undefined;
  try {
    startedHttp = await listenVectorHttpServer(serverWithCommands, host, port);
    startedControlHttp = await listenVectorHttpServer(controlServerWithCommands, controlHost, controlPort);
    await embeddingSupervisor.start();
    operations.start();
    await agentWorkSupervisor.start();
    return { http: startedHttp, controlHttp: startedControlHttp, runtime, ownership, embeddingSupervisor, operations, agentWorkSupervisor, workerProtocol };
  } catch (error) {
    await startedControlHttp?.close().catch(() => undefined);
    await startedHttp?.close().catch(() => undefined);
    await agentWorkSupervisor.stop().catch(() => undefined);
    await operations.stop().catch(() => undefined);
    await embeddingSupervisor.stop().catch(() => undefined);
    await ownership.close();
    await runtime.close();
    throw error;
  }
}

export async function main(): Promise<void> {
  let started: Awaited<ReturnType<typeof startVectorServer>> | undefined;
  try {
    started = await startVectorServer();
    const shutdown = async () => {
      await started?.embeddingSupervisor.stop().catch(() => undefined);
      await started?.operations.stop().catch(() => undefined);
      await started?.agentWorkSupervisor.stop().catch(() => undefined);
      await started?.http.close().catch(() => undefined);
      await started?.controlHttp.close().catch(() => undefined);
      await started?.ownership.close().catch(() => undefined);
      await started?.runtime.close().catch(() => undefined);
    };
    process.once('SIGINT', () => { void shutdown().finally(() => process.exit(0)); });
    process.once('SIGTERM', () => { void shutdown().finally(() => process.exit(0)); });
    console.log(JSON.stringify({ service: 'vector-http', address: started.http.address }));
  } catch (error) {
    const mapped: { code: string; message: string; details?: unknown } = error instanceof VectorServerOwnershipError
      ? { code: error.code, message: error.message }
      : new DefaultErrorMapper().map(error);
    console.error(JSON.stringify({ error: mapped.code, message: mapped.message, ...(mapped.details === undefined ? {} : { details: mapped.details }) }));
    process.exitCode = 1;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) void main();