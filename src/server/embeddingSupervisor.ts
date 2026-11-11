import type { EmbeddingWorker, EmbeddingWorkerRunSummary } from '../core/embeddings/EmbeddingWorker.js';
import type { StorageProvider } from '../core/contracts/StorageProvider.js';

export interface EmbeddingSupervisorConfig {
  readonly enabled: boolean;
  readonly cadenceMs: number;
  readonly concurrency: number;
  readonly batchSize: number;
  readonly claimLimit: number;
}

export interface EmbeddingSupervisorStatus {
  readonly enabled: boolean;
  readonly running: boolean;
  readonly stopping: boolean;
  readonly concurrency: number;
  readonly cadenceMs: number;
  readonly activeWorkers: number;
  readonly queueDepth: number | null;
  readonly lastRunAt: string | null;
  readonly lastError: string | null;
  readonly lastSummary: EmbeddingWorkerRunSummary | null;
}

export interface EmbeddingSupervisorOptions {
  readonly storage: StorageProvider;
  readonly createWorker: () => EmbeddingWorker;
  readonly config?: Partial<EmbeddingSupervisorConfig>;
  readonly now?: () => Date;
}

const DEFAULT_CONFIG: EmbeddingSupervisorConfig = {
  enabled: process.env.VDB_EMBEDDING_SUPERVISOR_ENABLED !== 'false',
  cadenceMs: Number(process.env.VDB_EMBEDDING_SUPERVISOR_CADENCE_MS ?? 1000),
  concurrency: Number(process.env.VDB_EMBEDDING_SUPERVISOR_CONCURRENCY ?? 1),
  batchSize: Number(process.env.VDB_EMBEDDING_SUPERVISOR_BATCH_SIZE ?? 10),
  claimLimit: Number(process.env.VDB_EMBEDDING_SUPERVISOR_CLAIM_LIMIT ?? 1),
};

function positiveInteger(value: number, fallback: number): number {
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

function safeError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.length > 500 ? `${message.slice(0, 500)}…` : message;
}

export class EmbeddingSupervisor {
  private readonly storage: StorageProvider;
  private readonly createWorker: () => EmbeddingWorker;
  private readonly config: EmbeddingSupervisorConfig;
  private readonly now: () => Date;
  private timer: NodeJS.Timeout | undefined;
  private activeWorkers = 0;
  private running = false;
  private stopping = false;
  private queueDepth: number | null = null;
  private lastRunAt: string | null = null;
  private lastError: string | null = null;
  private lastSummary: EmbeddingWorkerRunSummary | null = null;
  private readonly activeRuns = new Set<Promise<void>>();

  constructor(options: EmbeddingSupervisorOptions) {
    this.storage = options.storage;
    this.createWorker = options.createWorker;
    const configured = { ...DEFAULT_CONFIG, ...options.config };
    this.config = {
      enabled: configured.enabled,
      cadenceMs: positiveInteger(configured.cadenceMs, 1000),
      concurrency: positiveInteger(configured.concurrency, 1),
      batchSize: positiveInteger(configured.batchSize, 10),
      claimLimit: positiveInteger(configured.claimLimit, 1),
    };
    this.now = options.now ?? (() => new Date());
  }

  getStatus(): EmbeddingSupervisorStatus {
    return {
      enabled: this.config.enabled,
      running: this.running,
      stopping: this.stopping,
      concurrency: this.config.concurrency,
      cadenceMs: this.config.cadenceMs,
      activeWorkers: this.activeWorkers,
      queueDepth: this.queueDepth,
      lastRunAt: this.lastRunAt,
      lastError: this.lastError,
      lastSummary: this.lastSummary,
    };
  }

  async start(): Promise<void> {
    if (!this.config.enabled || this.running) return;
    this.running = true;
    this.stopping = false;
    await this.tick();
    if (this.running) this.timer = setInterval(() => { void this.tick(); }, this.config.cadenceMs);
  }

  async stop(): Promise<void> {
    this.stopping = true;
    this.running = false;
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    await Promise.allSettled([...this.activeRuns]);
    this.activeWorkers = 0;
  }

  private async tick(): Promise<void> {
    if (!this.running || this.stopping || this.activeRuns.size > 0) return;
    const runs = Array.from({ length: this.config.concurrency }, () => this.runWorker());
    await Promise.all(runs);
    await this.refreshQueueDepth();
  }

  private runWorker(): Promise<void> {
    this.activeWorkers += 1;
    const run = (async () => {
      try {
        const summary = await this.createWorker().run({
          once: true,
          batchSize: this.config.batchSize,
          claimLimit: this.config.claimLimit,
        });
        this.lastSummary = summary;
        this.lastRunAt = this.now().toISOString();
        this.lastError = null;
      } catch (error) {
        this.lastError = safeError(error);
        this.lastRunAt = this.now().toISOString();
      } finally {
        this.activeWorkers -= 1;
      }
    })();
    this.activeRuns.add(run);
    void run.finally(() => this.activeRuns.delete(run));
    return run;
  }

  private async refreshQueueDepth(): Promise<void> {
    try {
      const rows = await this.storage.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM embedding_queue WHERE status IN ('pending', 'in_progress')`,
      );
      this.queueDepth = Number(rows[0]?.count ?? 0);
    } catch (error) {
      this.lastError = safeError(error);
    }
  }
}
