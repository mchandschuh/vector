export interface AgentWorkReadinessCycleResult {
  readonly processedDefinitions: number;
  readonly processedChanges: number;
  readonly queuedTargets: number;
  readonly failedDefinitions: number;
}

export interface AgentWorkReadinessSupervisorConfig {
  readonly enabled: boolean;
  readonly cadenceMs: number;
  readonly concurrency: number;
  readonly paused: boolean;
}

export interface AgentWorkReadinessSupervisorStatus {
  readonly enabled: boolean;
  readonly paused: boolean;
  readonly running: boolean;
  readonly stopping: boolean;
  readonly cadenceMs: number;
  readonly concurrency: number;
  readonly activeCycles: number;
  readonly lastRunAt: string | null;
  readonly lastError: string | null;
  readonly lastResult: AgentWorkReadinessCycleResult | null;
}

export interface AgentWorkReadinessSupervisorOptions {
  readonly processCycle: () => Promise<AgentWorkReadinessCycleResult>;
  readonly config?: Partial<AgentWorkReadinessSupervisorConfig>;
  readonly now?: () => Date;
}

const DEFAULT_CONFIG: AgentWorkReadinessSupervisorConfig = {
  enabled: process.env.VDB_AGENT_WORK_SUPERVISOR_ENABLED !== 'false',
  cadenceMs: Number(process.env.VDB_AGENT_WORK_SUPERVISOR_CADENCE_MS ?? 1000),
  concurrency: Number(process.env.VDB_AGENT_WORK_SUPERVISOR_CONCURRENCY ?? 1),
  paused: process.env.VDB_AGENT_WORK_SUPERVISOR_PAUSED === 'true',
};

function positiveInteger(value: number, fallback: number): number {
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

function safeError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.length > 500 ? `${message.slice(0, 500)}…` : message;
}

/** Server lifecycle orchestration for the generic, durable AgentWork readiness cycle. */
export class AgentWorkReadinessSupervisor {
  private readonly config: AgentWorkReadinessSupervisorConfig;
  private readonly processCycle: () => Promise<AgentWorkReadinessCycleResult>;
  private readonly now: () => Date;
  private timer: NodeJS.Timeout | undefined;
  private readonly activeRuns = new Set<Promise<void>>();
  private running = false;
  private stopping = false;
  private lastRunAt: string | null = null;
  private lastError: string | null = null;
  private lastResult: AgentWorkReadinessCycleResult | null = null;

  constructor(options: AgentWorkReadinessSupervisorOptions) {
    const configured = { ...DEFAULT_CONFIG, ...options.config };
    this.config = {
      enabled: configured.enabled,
      paused: configured.paused,
      cadenceMs: positiveInteger(configured.cadenceMs, 1000),
      concurrency: positiveInteger(configured.concurrency, 1),
    };
    this.processCycle = options.processCycle;
    this.now = options.now ?? (() => new Date());
  }

  getStatus(): AgentWorkReadinessSupervisorStatus {
    return {
      enabled: this.config.enabled,
      paused: this.config.paused,
      running: this.running,
      stopping: this.stopping,
      cadenceMs: this.config.cadenceMs,
      concurrency: this.config.concurrency,
      activeCycles: this.activeRuns.size,
      lastRunAt: this.lastRunAt,
      lastError: this.lastError,
      lastResult: this.lastResult,
    };
  }

  async start(): Promise<void> {
    if (!this.config.enabled || this.config.paused || this.running) return;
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
  }

  private async tick(): Promise<void> {
    if (!this.running || this.stopping || this.activeRuns.size > 0) return;
    // One cycle owns the durable definition cursors for the authoritative server.
    // Running duplicate global cycles concurrently would race the same CAS cursor;
    // parallelism belongs inside a bounded domain cycle, not at this lifecycle seam.
    await this.runCycle();
  }

  private runCycle(): Promise<void> {
    const run = (async () => {
      try {
        this.lastResult = await this.processCycle();
        this.lastError = null;
        this.lastRunAt = this.now().toISOString();
      } catch (error) {
        this.lastError = safeError(error);
        this.lastRunAt = this.now().toISOString();
      }
    })();
    this.activeRuns.add(run);
    void run.finally(() => this.activeRuns.delete(run));
    return run;
  }
}