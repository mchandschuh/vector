import type { EmbeddingSupervisorStatus } from './embeddingSupervisor.js';
import type { AgentWorkReadinessSupervisorStatus } from './agentWorkReadinessSupervisor.js';

export interface VectorHealthFacts {
  readonly database: { readonly configured: boolean };
  readonly modules: { readonly loaded: number };
  readonly queue: { readonly depth: number | null };
  readonly workers: { readonly state: 'external' | 'not-configured'; readonly active: number };
  readonly activeAttempts: number;
  readonly embedding: Pick<EmbeddingSupervisorStatus, 'enabled' | 'running' | 'stopping' | 'activeWorkers' | 'queueDepth' | 'lastRunAt' | 'lastError'>;
  readonly agentWork: Pick<AgentWorkReadinessSupervisorStatus, 'enabled' | 'paused' | 'running' | 'stopping' | 'activeCycles' | 'lastRunAt' | 'lastError' | 'lastResult'>;
}

export interface VectorHealthSnapshot {
  readonly status: 'ok' | 'degraded' | 'not-ready';
  readonly live: true;
  readonly ready: boolean;
  readonly degraded: boolean;
  readonly facts: VectorHealthFacts;
}

export function buildVectorHealth(options: {
  readonly databaseConfigured: boolean;
  readonly loadedModules: number;
  readonly embedding: EmbeddingSupervisorStatus;
  readonly agentWork?: AgentWorkReadinessSupervisorStatus;
  readonly externalWorkersConfigured?: boolean;
}): VectorHealthSnapshot {
  const agentWork = options.agentWork ?? {
    enabled: false, paused: false, running: false, stopping: false, cadenceMs: 0, concurrency: 0, activeCycles: 0, lastRunAt: null, lastError: null, lastResult: null,
  };
  const degraded = options.embedding.lastError !== null || agentWork.lastError !== null || (agentWork.lastResult?.failedDefinitions ?? 0) > 0;
  const ready = options.databaseConfigured && options.embedding.running && !options.embedding.stopping && (!agentWork.enabled || agentWork.running) && !agentWork.stopping && !degraded;
  return {
    status: ready ? (degraded ? 'degraded' : 'ok') : (degraded ? 'degraded' : 'not-ready'),
    live: true,
    ready,
    degraded,
    facts: {
      database: { configured: options.databaseConfigured },
      modules: { loaded: options.loadedModules },
      queue: { depth: options.embedding.queueDepth },
      workers: { state: options.externalWorkersConfigured ? 'external' : 'not-configured', active: options.embedding.activeWorkers },
      activeAttempts: options.embedding.activeWorkers,
      embedding: {
        enabled: options.embedding.enabled,
        running: options.embedding.running,
        stopping: options.embedding.stopping,
        activeWorkers: options.embedding.activeWorkers,
        queueDepth: options.embedding.queueDepth,
        lastRunAt: options.embedding.lastRunAt,
        lastError: options.embedding.lastError,
      },
      agentWork: {
        enabled: agentWork.enabled,
        paused: agentWork.paused,
        running: agentWork.running,
        stopping: agentWork.stopping,
        activeCycles: agentWork.activeCycles,
        lastRunAt: agentWork.lastRunAt,
        lastError: agentWork.lastError,
        lastResult: agentWork.lastResult,
      },
    },
  };
}