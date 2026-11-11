import type { WorkflowAttemptOperationRequest, WorkflowAttemptRepository, WorkflowClaimReceipt, WorkflowClaimRequest, WorkflowLegacyClaimRequest, WorkflowLeaseCapability, WorkflowReadinessFacade } from './contracts.js';
import { WorkflowClaimConflictError } from './errors.js';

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

  private async revalidate(entry: import('./contracts.js').WorkflowQueueEntry): Promise<boolean> {
    const current = await this.readiness.evaluate(entry.projection.target);
    if (current.outcome !== 'auto-dispatch' || current.target.versionDigest !== entry.projection.target.versionDigest || current.inputDigest !== entry.projection.inputDigest) throw new WorkflowClaimConflictError('WORKFLOW_CLAIM_REVALIDATION_REJECTED');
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