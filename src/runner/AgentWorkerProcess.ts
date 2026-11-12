import { randomUUID } from 'node:crypto';
import type { WorkflowAttemptManifest } from '../core/workflow/WorkflowAttemptManifestService.js';
import type { WorkflowAgentRuntimeConfiguration, WorkflowLeaseCapability } from '../core/workflow/contracts.js';
import { ClineAdapter, type ClineSdkFactory, type ClineToolHost } from './ClineAdapter.js';
import type { WorkerControlProtocol } from '../server/workerControlProtocol.js';
import type { StructuredAgentWorkerExecutor, StructuredAgentWorkerOutcome } from './StructuredAgentWorkerExecutor.js';

export interface AgentWorkerProcessOptions {
  readonly protocol: WorkerControlProtocol;
  readonly sdk: ClineSdkFactory;
  readonly resolveRuntime: (manifest: WorkflowAttemptManifest) => Promise<WorkflowAgentRuntimeConfiguration>;
  readonly createAdapter?: (capability: Pick<WorkflowLeaseCapability, 'attemptId' | 'leaseId' | 'claimToken' | 'workerInstance' | 'expiresAt'>) => ClineAdapter;
  readonly structuredExecutor?: Pick<StructuredAgentWorkerExecutor, 'run'>;
  readonly toolHost?: (manifest: WorkflowAttemptManifest) => ClineToolHost;
  readonly workerInstance?: string;
  readonly registrationGeneration: number;
  readonly registerRequest: Omit<Parameters<WorkerControlProtocol['register']>[0], 'workerInstance'>;
  readonly pollMs?: number;
  readonly heartbeatMs?: number;
  readonly sessionTimeoutMs?: number;
  readonly registrationTtlMs?: number;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly now?: () => number;
}

export interface AgentWorkerRuntimeFactory {
  create(): Promise<AgentWorkerProcess>;
}

export interface AgentWorkerProcessStatus {
  readonly workerInstance: string;
  readonly registrationGeneration: number;
  readonly running: boolean;
  readonly stopping: boolean;
  readonly activeAttemptId: string | null;
  readonly lastError: string | null;
  readonly completedAttempts: number;
  readonly failedAttempts: number;
}

/** Replaceable, server-authorized worker loop. It owns no database, queue, or readiness state. */
export class AgentWorkerProcess {
  private readonly protocol: WorkerControlProtocol;
  private readonly sdk: ClineSdkFactory;
  private readonly resolveRuntime: AgentWorkerProcessOptions['resolveRuntime'];
  private readonly createAdapter: NonNullable<AgentWorkerProcessOptions['createAdapter']>;
  private readonly toolHost: NonNullable<AgentWorkerProcessOptions['toolHost']>;
  private readonly structuredExecutor?: NonNullable<AgentWorkerProcessOptions['structuredExecutor']>;
  private readonly workerInstance: string;
  private readonly registrationGeneration: number;
  private readonly registerRequest: AgentWorkerProcessOptions['registerRequest'];
  private readonly pollMs: number;
  private readonly heartbeatMs: number;
  private readonly sessionTimeoutMs: number;
  private readonly registrationTtlMs: number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => number;
  private stopping = false;
  private running = false;
  private activeAttemptId: string | null = null;
  private lastError: string | null = null;
  private completedAttempts = 0;
  private failedAttempts = 0;
  private activeAdapter?: ClineAdapter;
  private activeRun?: Promise<void>;
  private renewalTimer?: ReturnType<typeof setInterval>;

  constructor(options: AgentWorkerProcessOptions) {
    if (!Number.isInteger(options.registrationGeneration) || options.registrationGeneration < 1) throw new Error('AGENT_WORKER_GENERATION_INVALID');
    this.protocol = options.protocol;
    this.sdk = options.sdk;
    this.resolveRuntime = options.resolveRuntime;
    this.createAdapter = options.createAdapter ?? ((_capability) => new ClineAdapter({ heartbeat: (request) => this.protocol.heartbeat(request) }, this.sdk));
    this.structuredExecutor = options.structuredExecutor;
    this.toolHost = options.toolHost ?? (() => ({ listTools: () => [], callTool: async () => { throw new Error('AGENT_WORKER_TOOL_HOST_UNAVAILABLE'); } }));
    this.workerInstance = options.workerInstance?.trim() || `vector-agent-worker-${randomUUID()}`;
    this.registrationGeneration = options.registrationGeneration;
    this.registerRequest = options.registerRequest;
    this.pollMs = positive(options.pollMs ?? 1000, 1000);
    this.heartbeatMs = positive(options.heartbeatMs ?? 5000, 5000);
    this.sessionTimeoutMs = positive(options.sessionTimeoutMs ?? 120_000, 120_000);
    this.registrationTtlMs = positive(options.registrationTtlMs ?? options.registerRequest.expiresInMs, options.registerRequest.expiresInMs);
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.now = options.now ?? Date.now;
  }

  getStatus(): AgentWorkerProcessStatus {
    return { workerInstance: this.workerInstance, registrationGeneration: this.registrationGeneration, running: this.running, stopping: this.stopping, activeAttemptId: this.activeAttemptId, lastError: this.lastError, completedAttempts: this.completedAttempts, failedAttempts: this.failedAttempts };
  }

  async start(): Promise<void> {
    if (this.running) return;
    this.stopping = false;
    this.running = true;
    await this.protocol.register({ ...this.registerRequest, workerInstance: this.workerInstance });
    this.renewalTimer = setInterval(() => {
      void this.protocol.renew({ workerInstance: this.workerInstance, registrationGeneration: this.registrationGeneration, sourceAuthority: this.registerRequest.sourceAuthority, sourceIdempotencyKey: `renew:${this.workerInstance}`, expiresInMs: this.registrationTtlMs }).catch((error) => { this.lastError = safeError(error); });
    }, Math.max(1000, Math.floor(this.registrationTtlMs / 2)));
    while (!this.stopping) {
      try {
        const claim = await this.protocol.claim({ workerInstance: this.workerInstance, registrationGeneration: this.registrationGeneration, sourceIdempotencyKey: `claim:${this.workerInstance}:${this.now()}`, leaseDurationMs: Math.max(this.heartbeatMs * 3, 10_000) });
        if (claim) await this.runAttempt(bindHostCapability(claim.manifest, claim.claim.capability), claim.claim.capability);
        else await this.sleep(this.pollMs);
      } catch (error) {
        this.lastError = safeError(error);
        await this.sleep(this.pollMs);
      }
    }
    if (this.renewalTimer) clearInterval(this.renewalTimer);
    this.renewalTimer = undefined;
    this.running = false;
  }

  async stop(): Promise<void> {
    this.stopping = true;
    if (this.renewalTimer) clearInterval(this.renewalTimer);
    this.renewalTimer = undefined;
    await this.activeAdapter?.cleanup().catch(() => undefined);
    await this.activeRun;
    await Promise.resolve(this.protocol.revoke?.({ workerInstance: this.workerInstance, registrationGeneration: this.registrationGeneration, sourceAuthority: this.registerRequest.sourceAuthority, sourceIdempotencyKey: `revoke:${this.workerInstance}` })).catch(() => undefined);
  }

  private async runAttempt(manifest: WorkflowAttemptManifest, capability: WorkflowLeaseCapability): Promise<void> {
    this.activeAttemptId = manifest.attemptId;
    if (this.structuredExecutor) {
      const run = this.executeStructuredAttempt(manifest, capability);
      this.activeRun = run;
      try { await run; } finally { this.activeRun = undefined; }
      return;
    }
    const adapter = this.createAdapter(capability);
    this.activeAdapter = adapter;
    const run = this.executeAttempt(manifest, capability, adapter);
    this.activeRun = run;
    try { await run; } finally { this.activeRun = undefined; this.activeAdapter = undefined; }
  }

  private async executeStructuredAttempt(manifest: WorkflowAttemptManifest, capability: WorkflowLeaseCapability): Promise<void> {
    try {
      const runtime = await this.resolveRuntime(manifest);
      const result = await this.structuredExecutor!.run(manifest, runtime, capability, this.heartbeatMs, this.sessionTimeoutMs);
      const terminal = await this.recordStructuredOutcome(manifest, result);
      if (terminal === 'completed') this.completedAttempts += 1;
      if (terminal === 'failed' || terminal === 'executed-not-recorded') this.failedAttempts += 1;
      this.lastError = result.reasonCode && terminal !== 'completed' ? result.reasonCode : null;
    } catch (error) {
      this.lastError = safeError(error);
      this.failedAttempts += 1;
      if (!isLeaseError(error)) await this.protocol.fail({ capability, sourceIdempotencyKey: `fail:${manifest.attemptId}` }).catch(() => undefined);
    } finally { this.activeAttemptId = null; }
  }

  private async recordStructuredOutcome(manifest: WorkflowAttemptManifest, result: StructuredAgentWorkerOutcome): Promise<'completed' | 'failed' | 'executed-not-recorded' | 'waiting' | 'lease-lost'> {
    if (result.status === 'completed') {
      await this.protocol.complete({ capability: result.capability, sourceIdempotencyKey: `complete:${manifest.attemptId}` });
      return 'completed';
    }
    if (result.status === 'failed') {
      await this.protocol.fail({ capability: result.capability, sourceIdempotencyKey: `fail:${manifest.attemptId}` });
      return 'failed';
    }
    if (result.status === 'executed-not-recorded') {
      await this.protocol.markExecutedNotRecorded({ capability: result.capability, sourceIdempotencyKey: `executed-not-recorded:${manifest.attemptId}` });
      return 'executed-not-recorded';
    }
    if (result.status === 'waiting') return 'waiting';
    return 'lease-lost';
  }

  private async executeAttempt(manifest: WorkflowAttemptManifest, capability: WorkflowLeaseCapability, adapter: ClineAdapter): Promise<void> {
    try {
      const runtime = await this.resolveRuntime(manifest);
      const result = await adapter.run(manifest, runtime, '', this.toolHost(manifest), this.heartbeatMs, this.sessionTimeoutMs);
      const terminal = result.rawCompletion.status === 'completed' ? 'complete' : 'fail';
      if (terminal === 'complete') { await this.protocol.complete({ capability, sourceIdempotencyKey: `complete:${manifest.attemptId}` }); this.completedAttempts += 1; }
      else { await this.protocol.fail({ capability, sourceIdempotencyKey: `fail:${manifest.attemptId}` }); this.failedAttempts += 1; }
      this.lastError = null;
    } catch (error) {
      this.lastError = safeError(error);
      this.failedAttempts += 1;
      await adapter.cleanup().catch(() => undefined);
      await this.protocol.fail({ capability, sourceIdempotencyKey: `fail:${manifest.attemptId}` }).catch(() => undefined);
    } finally { this.activeAttemptId = null; }
  }
}

function positive(value: number, fallback: number): number { return Number.isInteger(value) && value > 0 ? value : fallback; }
function safeError(error: unknown): string { const message = error instanceof Error ? error.message : String(error); return message.replace(/(?:password|secret|token|api[_-]?key|authorization)\s*[:=]\s*\S+/gi, '[REDACTED]').slice(0, 500); }
function isLeaseError(error: unknown): boolean { const message = error instanceof Error ? error.message : String(error); return /LEASE|STALE|EXPIRED|HEARTBEAT/i.test(message); }
function bindHostCapability(manifest: WorkflowAttemptManifest, capability: WorkflowLeaseCapability): WorkflowAttemptManifest {
  const bound = { ...manifest } as WorkflowAttemptManifest;
  Object.defineProperty(bound, 'hostCapability', { value: capability, enumerable: false, writable: false, configurable: false });
  return Object.freeze(bound);
}