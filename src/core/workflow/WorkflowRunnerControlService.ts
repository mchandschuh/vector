import type { CompileWorkflowContextReceipt, CompileWorkflowContextRequest, EnterWorkflowWaitRequest, RecordWorkflowCandidateRequest, WorkflowCandidateReceipt, WorkflowClaimRequest, WorkflowLeaseCapability, WorkflowReconciliationFacade, WorkflowWait, WorkflowWaitFacade, WorkflowCandidateFacade, RegisterWorkflowWorkerRequest, RenewWorkflowWorkerRequest, WorkflowWorkerRegistration, WorkflowWorkerRegistrationFacade, WorkflowConditionNotificationReceipt, WorkflowConditionSatisfiedRequest, WorkflowReconcileBatchReceipt, WorkflowTarget } from './contracts.js';
import type { QualifiedRecordVersionRef } from '../relationships/references.js';
import { WorkflowTargetContractError } from './errors.js';
import type { WorkflowContextService } from './WorkflowContextService.js';
import type { WorkflowLeaseService } from './WorkflowLeaseService.js';

export interface WorkflowRunnerControlFacade {
  registerWorker(request: RegisterWorkflowWorkerRequest): Promise<{ readonly status: 'created' | 'unchanged'; readonly registration: WorkflowWorkerRegistration }>;
  renewWorker(request: RenewWorkflowWorkerRequest): Promise<WorkflowWorkerRegistration>;
  reconcileOnce(request: { readonly maxTargets: number; readonly batchKey: string; readonly targetRefs?: readonly import('../relationships/references.js').QualifiedRecordVersionRef[] }): Promise<WorkflowReconcileBatchReceipt>;
  notifyConditionSatisfied(request: WorkflowConditionSatisfiedRequest): Promise<WorkflowConditionNotificationReceipt>;
  claimOne(request: WorkflowClaimRequest & { readonly maxReconcileTargets?: number; readonly reconcileBatchKey?: string; readonly targetRefs?: readonly QualifiedRecordVersionRef[] }): Promise<WorkflowRunnerClaimReceipt | null>;
  heartbeat(request: { readonly capability: WorkflowLeaseCapability; readonly sourceIdempotencyKey: string; readonly leaseDurationMs: number }): Promise<WorkflowLeaseCapability>;
  complete(request: { readonly capability: WorkflowLeaseCapability; readonly sourceIdempotencyKey: string }): Promise<WorkflowRunnerAttemptReceipt>;
  fail(request: { readonly capability: WorkflowLeaseCapability; readonly sourceIdempotencyKey: string }): Promise<WorkflowRunnerAttemptReceipt>;
  release(request: { readonly capability: WorkflowLeaseCapability; readonly sourceIdempotencyKey: string }): Promise<WorkflowRunnerAttemptReceipt>;
  markExecutedNotRecorded(request: { readonly capability: WorkflowLeaseCapability; readonly sourceIdempotencyKey: string }): Promise<WorkflowRunnerAttemptReceipt>;
  compileContext(request: CompileWorkflowContextRequest): Promise<CompileWorkflowContextReceipt>;
  enterWait(request: EnterWorkflowWaitRequest): Promise<{ readonly status: 'created' | 'unchanged'; readonly wait: WorkflowWait }>;
  recordCandidate(request: RecordWorkflowCandidateRequest): Promise<WorkflowCandidateReceipt>;
  getAttemptStatus(request: { readonly capability: WorkflowLeaseCapability }): Promise<WorkflowRunnerAttemptReceipt | null>;
  reapExpired(): Promise<readonly string[]>;
}
export interface WorkflowRunnerAttemptReceipt { readonly attemptId: string; readonly state: string; readonly workerInstance: string; readonly sourceIdempotencyKey: string; readonly claimedAt: string; readonly finishedAt?: string; readonly target?: WorkflowRunnerTargetReceipt; }
export interface WorkflowRunnerTargetReceipt { readonly providerId: string; readonly providerVersion: string; readonly target: QualifiedRecordVersionRef; readonly versionDigest: `sha256:${string}`; readonly repositoryScope: WorkflowTarget['repositoryScope']; readonly executionRequirement?: import('./contracts.js').WorkflowExecutionRequirement; }
export interface WorkflowRunnerClaimReceipt { readonly status: 'created' | 'unchanged'; readonly attempt: WorkflowRunnerAttemptReceipt; readonly capability: WorkflowLeaseCapability; }

/** Narrow DTO-only runner composition façade; it exposes no repositories, storage, records, or CLI. */
export class WorkflowRunnerControlService implements WorkflowRunnerControlFacade {
  constructor(private readonly reconciliation: WorkflowReconciliationFacade, private readonly leases: WorkflowLeaseService, private readonly context: WorkflowContextService, private readonly waits: WorkflowWaitFacade, private readonly candidates: WorkflowCandidateFacade, private readonly workers?: WorkflowWorkerRegistrationFacade) {}
  registerWorker(request: RegisterWorkflowWorkerRequest) { if (!this.workers) throw unavailable('WORKFLOW_RUNNER_WORKER_SERVICE_UNAVAILABLE'); return this.workers.register(request); }
  renewWorker(request: RenewWorkflowWorkerRequest) { if (!this.workers) throw unavailable('WORKFLOW_RUNNER_WORKER_SERVICE_UNAVAILABLE'); return this.workers.renew(request); }
  reconcileOnce(request: { readonly maxTargets: number; readonly batchKey: string; readonly targetRefs?: readonly QualifiedRecordVersionRef[] }) { return this.reconciliation.reconcileBatch(request); }
  notifyConditionSatisfied(request: WorkflowConditionSatisfiedRequest) { return this.reconciliation.acceptConditionSatisfied(request); }
  async claimOne(request: WorkflowClaimRequest & { readonly maxReconcileTargets?: number; readonly reconcileBatchKey?: string; readonly targetRefs?: readonly QualifiedRecordVersionRef[] }): Promise<WorkflowRunnerClaimReceipt | null> { validateWorkerRequest(request); await this.leases.reapExpired(); await this.reconciliation.reconcileBatch({ maxTargets: request.maxReconcileTargets ?? 1, batchKey: request.reconcileBatchKey ?? `runner-claim:${request.workerInstance}:${request.sourceIdempotencyKey}`, ...(request.targetRefs ? { targetRefs: request.targetRefs } : {}) }); const receipt = await this.leases.claimNext(request); return receipt ? Object.freeze({ status: receipt.status, attempt: safeAttempt(receipt.attempt), capability: receipt.capability }) : null; }
  heartbeat(request: { readonly capability: WorkflowLeaseCapability; readonly sourceIdempotencyKey: string; readonly leaseDurationMs: number }) { return this.leases.heartbeat(request); }
  async complete(request: { readonly capability: WorkflowLeaseCapability; readonly sourceIdempotencyKey: string }) { return safeAttempt(await this.leases.complete(request)); }
  async fail(request: { readonly capability: WorkflowLeaseCapability; readonly sourceIdempotencyKey: string }) { return safeAttempt(await this.leases.fail(request)); }
  async release(request: { readonly capability: WorkflowLeaseCapability; readonly sourceIdempotencyKey: string }) { return safeAttempt(await this.leases.release(request)); }
  async markExecutedNotRecorded(request: { readonly capability: WorkflowLeaseCapability; readonly sourceIdempotencyKey: string }) { return safeAttempt(await this.leases.markExecutedNotRecorded(request)); }
  compileContext(request: CompileWorkflowContextRequest) { return this.context.compile(request); }
  enterWait(request: EnterWorkflowWaitRequest) { return this.waits.enterWait(request); }
  recordCandidate(request: RecordWorkflowCandidateRequest) { return this.candidates.record(request); }
  async getAttemptStatus(request: { readonly capability: WorkflowLeaseCapability }): Promise<WorkflowRunnerAttemptReceipt | null> { const attempt = await this.leases.getAttempt(request.capability.attemptId); if (!attempt || attempt.workerInstance !== request.capability.workerInstance) throw unavailable('WORKFLOW_RUNNER_ATTEMPT_STATUS_UNAVAILABLE'); return safeAttempt(attempt); }
  reapExpired() { return this.leases.reapExpired(); }
}
function validateWorkerRequest(request: WorkflowClaimRequest): void { if (!request.workerInstance.trim() || !request.sourceIdempotencyKey.trim() || !Number.isInteger(request.registrationGeneration) || (request.registrationGeneration ?? 0) < 1) throw new WorkflowTargetContractError('WORKFLOW_RUNNER_WORKER_AUTHORITY_INVALID', 'Runner claim requires a positive registered worker generation and source identity.'); }
function unavailable(reasonCode: string): Error { return new WorkflowTargetContractError(reasonCode, 'The requested runner control capability is unavailable.'); }
function safeAttempt(attempt: { attemptId: string; state: string; workerInstance: string; sourceIdempotencyKey: string; claimedAt: string; finishedAt?: string; queueEntry?: { projection: { target: WorkflowTarget } } }): WorkflowRunnerAttemptReceipt { const target = attempt.queueEntry?.projection?.target; return Object.freeze({ attemptId: attempt.attemptId, state: attempt.state, workerInstance: attempt.workerInstance, sourceIdempotencyKey: attempt.sourceIdempotencyKey, claimedAt: attempt.claimedAt, ...(attempt.finishedAt ? { finishedAt: attempt.finishedAt } : {}), ...(target ? { target: safeTarget(target) } : {}) }); }
function safeTarget(target: WorkflowTarget): WorkflowRunnerTargetReceipt { return Object.freeze({ providerId: target.providerId, providerVersion: target.providerVersion, target: Object.freeze({ ...target.target }), versionDigest: target.versionDigest, repositoryScope: Object.freeze({ repository: Object.freeze({ ...target.repositoryScope.repository }), branch: target.repositoryScope.branch }), ...(target.executionRequirement ? { executionRequirement: Object.freeze({ ...target.executionRequirement, requiredCapabilityIds: Object.freeze([...target.executionRequirement.requiredCapabilityIds]) }) } : {}) }); }
