import type { WorkflowRunnerClaimReceipt, WorkflowRunnerControlFacade } from '../core/workflow/WorkflowRunnerControlService.js';
import type { WorkflowAttemptManifest, WorkflowAttemptManifestService, WorkflowToolManifestEntry } from '../core/workflow/WorkflowAttemptManifestService.js';
import type { WorkflowContextCompilationStatus } from '../core/workflow/contracts.js';

export interface PullWorkerClaimRequest { readonly workerInstance: string; readonly registrationGeneration: number; readonly sourceIdempotencyKey: string; readonly reconcileBatchKey?: string; }
export interface PullWorkerPollOptions { readonly maxPolls: number; readonly delayMs: number; readonly sleep?: (delayMs: number) => Promise<void>; }
export interface PullWorkerManifestDependencies { readonly registrationDigest: `sha256:${string}`; readonly profileId: string; readonly profileDeclarationVersion: number; readonly grantDigest: `sha256:${string}`; readonly context: { readonly status: WorkflowContextCompilationStatus; readonly bundle?: import('../core/workflow/contracts.js').WorkflowContextBundle; readonly redactions?: readonly string[]; readonly omissions?: readonly string[] }; readonly tools: readonly WorkflowToolManifestEntry[]; }

/** One-claim pull boundary; transport, scheduling, and tool execution remain external/later. */
export class PullWorker {
  constructor(private readonly control: WorkflowRunnerControlFacade, private readonly manifests: WorkflowAttemptManifestService, private readonly dependencies: (claim: WorkflowRunnerClaimReceipt) => Promise<PullWorkerManifestDependencies>) {}
  async claimOne(request: PullWorkerClaimRequest): Promise<WorkflowAttemptManifest | null> {
    const claim = await this.control.claimOne({ ...request, leaseDurationMs: 60_000, maxReconcileTargets: 1, reconcileBatchKey: request.reconcileBatchKey ?? `pull:${request.workerInstance}:${request.sourceIdempotencyKey}` });
    if (!claim) return null;
    const dependencies = await this.dependencies(claim);
    return this.manifests.assemble({ claim, registrationGeneration: request.registrationGeneration, ...dependencies });
  }
  async poll(request: PullWorkerClaimRequest, options: PullWorkerPollOptions): Promise<WorkflowAttemptManifest | null> {
    if (!Number.isInteger(options.maxPolls) || options.maxPolls < 1 || !Number.isInteger(options.delayMs) || options.delayMs < 0) throw new Error('WORKFLOW_PULL_POLL_BOUNDS_INVALID');
    const sleep = options.sleep ?? ((delayMs: number) => new Promise<void>((resolve) => setTimeout(resolve, delayMs)));
    for (let poll = 0; poll < options.maxPolls; poll += 1) {
      const manifest = await this.claimOne({ ...request, sourceIdempotencyKey: `${request.sourceIdempotencyKey}:${poll + 1}` });
      if (manifest) return manifest;
      if (poll + 1 < options.maxPolls) await sleep(options.delayMs);
    }
    return null;
  }
}
