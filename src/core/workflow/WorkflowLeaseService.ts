import type { WorkflowAttemptOperationRequest, WorkflowAttemptRepository, WorkflowClaimReceipt, WorkflowClaimRevalidation, WorkflowClaimRequest, WorkflowLegacyClaimRequest, WorkflowLeaseCapability, WorkflowReadinessFacade } from './contracts.js';

/** Core composition service that revalidates a queued exact target immediately before claim. */
export class WorkflowLeaseService {
  constructor(private readonly attempts: WorkflowAttemptRepository, private readonly readiness: WorkflowReadinessFacade) {}

  claimNext(request: WorkflowClaimRequest): Promise<WorkflowClaimReceipt | null> {
    return this.attempts.claimNext(request, this.revalidate.bind(this));
  }

  /** Pre-P8-05 compatibility path used only by historical generic lease fixtures. */
  claimNextLegacy(request: WorkflowLegacyClaimRequest): Promise<WorkflowClaimReceipt | null> {
    return this.attempts.claimNextLegacy(request, this.revalidate.bind(this));
  }

  /** Returns `true` for an unchanged auto-dispatch entry, otherwise the current decision, which the claim stores while it removes the entry from the queue. */
  private async revalidate(entry: import('./contracts.js').WorkflowQueueEntry): Promise<WorkflowClaimRevalidation> {
    const current = await this.readiness.evaluate(entry.projection.target);
    if (current.outcome !== 'auto-dispatch' || current.target.versionDigest !== entry.projection.target.versionDigest || current.inputDigest !== entry.projection.inputDigest) return Object.freeze({ ready: false as const, decision: current });
    return true;
  }
  heartbeat(request: WorkflowAttemptOperationRequest & { readonly leaseDurationMs: number }): Promise<WorkflowLeaseCapability> { return this.attempts.heartbeat(request); }
  complete(request: WorkflowAttemptOperationRequest) { return this.attempts.complete(request); }
  fail(request: WorkflowAttemptOperationRequest) { return this.attempts.fail(request); }
  release(request: WorkflowAttemptOperationRequest) { return this.attempts.release(request); }
  markExecutedNotRecorded(request: WorkflowAttemptOperationRequest) { return this.attempts.markExecutedNotRecorded(request); }
  reapExpired() { return this.attempts.reapExpired(); }
  getAttempt(attemptId: string) { return this.attempts.getAttempt(attemptId); }
}