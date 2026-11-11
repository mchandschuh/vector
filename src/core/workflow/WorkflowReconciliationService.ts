import { createHash } from 'node:crypto';
import type { ReconcileWorkflowBatchRequest, WorkflowConditionNotificationReceipt, WorkflowConditionNotificationRepository, WorkflowConditionSatisfiedRequest, WorkflowProjectionRepository, WorkflowReadinessFacade, WorkflowReconcileBatchReceipt, WorkflowReconciliationFacade, WorkflowTargetRegistrationRepository } from './contracts.js';
import type { QualifiedRecordVersionRef } from '../relationships/references.js';
import { WorkflowTargetContractError } from './errors.js';

/** Generic durable reconciliation of registered exact targets; it has no claim or worker capability. */
export class WorkflowReconciliationService implements WorkflowReconciliationFacade {
  constructor(private readonly registrations: WorkflowTargetRegistrationRepository, private readonly readiness: WorkflowReadinessFacade, private readonly projections: WorkflowProjectionRepository, private readonly notifications?: WorkflowConditionNotificationRepository) {}

  async acceptConditionSatisfied(request: WorkflowConditionSatisfiedRequest): Promise<WorkflowConditionNotificationReceipt> {
    if (!this.notifications) throw new WorkflowTargetContractError('WORKFLOW_CONDITION_NOTIFICATION_UNAVAILABLE', 'Condition notification persistence is unavailable.');
    validateConditionNotification(request);
    const registration = await this.registrations.get(request.providerId, request.target);
    if (!registration) throw new WorkflowTargetContractError('WORKFLOW_CONDITION_TARGET_UNKNOWN', 'Condition notification target is not a registered exact target.');
    const dirtyRefs = await this.readiness.findDirtyTargets(request.providerId, { reasonCode: request.reasonCode, changedRefs: request.changedRefs });
    const affectedTargets = [];
    for (const ref of dirtyRefs) {
      const target = await this.registrations.get(request.providerId, ref);
      if (!target) continue;
      await this.projections.markDirty(target, { reasonCode: request.reasonCode, changedRefs: request.changedRefs });
      affectedTargets.push(ref);
    }
    return this.notifications.record({ ...request, requestDigest: notificationDigest(request), affectedTargets });
  }

  async reconcileRegisteredTargets(): Promise<readonly { readonly target: string; readonly queued: boolean }[]> {
    const registrations = await this.registrations.list();
    const results = [];
    for (const registration of registrations) {
      const decision = await this.readiness.evaluate(registration);
      const receipt = await this.projections.reconcile(decision);
      results.push(Object.freeze({ target: `${registration.providerId}:${registration.target.namespace}:${registration.target.logicalId}:${registration.target.recordId}:${registration.target.version}`, queued: receipt.queueEntry !== undefined }));
    }
    return Object.freeze(results);
  }

  async reconcileBatch(request: ReconcileWorkflowBatchRequest): Promise<WorkflowReconcileBatchReceipt> {
    if (!Number.isInteger(request.maxTargets) || request.maxTargets < 1 || request.maxTargets > 1000) throw new WorkflowTargetContractError('WORKFLOW_RECONCILIATION_BATCH_INVALID', 'Reconciliation maxTargets must be between 1 and 1000.');
    if (!request.batchKey.trim()) throw new WorkflowTargetContractError('WORKFLOW_RECONCILIATION_BATCH_KEY_INVALID', 'Reconciliation batchKey is required.');
    validateTargetRefs(request.targetRefs);
    const requested = request.targetRefs ? new Set(request.targetRefs.map(targetKey)) : undefined;
    const registrations = (await this.registrations.list()).filter((registration) => !requested || requested.has(targetKey(registration.target))).slice(0, request.maxTargets);
    const items: import('./contracts.js').WorkflowReconcileItem[] = [];
    for (const registration of registrations) {
      const target = `${registration.providerId}:${registration.target.namespace}:${registration.target.logicalId}:${registration.target.recordId}:${registration.target.version}`;
      try {
        const decision = await this.readiness.evaluate(registration);
        const receipt = await this.projections.reconcile(decision);
        items.push(Object.freeze({ target, status: receipt.queueEntry ? 'queued' : decision.outcome === 'auto-dispatch' ? 'unchanged' : 'not-ready', outcome: decision.outcome, reasonCodes: Object.freeze(decision.reasons.map((reason) => reason.code)) }));
      } catch (error) {
        items.push(Object.freeze({ target, status: 'failed', reasonCodes: Object.freeze([error instanceof Error ? error.name : 'RECONCILIATION_TARGET_FAILED']) }));
      }
    }
    return Object.freeze({ batchKey: request.batchKey.trim(), requestedMaxTargets: request.maxTargets, processedTargets: items.length, items: Object.freeze(items) });
  }
}

function validateTargetRefs(refs: readonly QualifiedRecordVersionRef[] | undefined): void {
  if (refs === undefined) return;
  if (refs.length === 0 || refs.some((ref) => !ref.namespace?.trim() || !ref.logicalId?.trim() || !ref.recordId?.trim() || !Number.isInteger(ref.version) || ref.version < 1)) throw new WorkflowTargetContractError('WORKFLOW_RECONCILIATION_TARGET_INVALID', 'Reconciliation targetRefs must contain exact positive record references.');
}
function validateConditionNotification(request: WorkflowConditionSatisfiedRequest): void { if (!request.providerId.trim() || !request.reasonCode.trim() || !request.sourceAuthority.trim() || !request.sourceIdempotencyKey.trim() || !validRef(request.target) || !request.changedRefs.length || request.changedRefs.some((ref) => !validRef(ref)) || !request.condition.conditionId.trim() || !request.condition.conditionVersion.trim() || !/^sha256:[0-9a-f]{64}$/.test(request.condition.conditionDigest)) throw new WorkflowTargetContractError('WORKFLOW_CONDITION_NOTIFICATION_INVALID', 'Condition notification requires provider, exact target/changed references, opaque condition identity, reason, and source provenance.'); }
function validRef(ref: QualifiedRecordVersionRef): boolean { return Boolean(ref.namespace?.trim() && ref.logicalId?.trim() && ref.recordId?.trim() && Number.isInteger(ref.version) && ref.version > 0); }
function notificationDigest(request: WorkflowConditionSatisfiedRequest): `sha256:${string}` { return `sha256:${createHash('sha256').update(JSON.stringify(request)).digest('hex')}`; }
function targetKey(ref: QualifiedRecordVersionRef): string { return `${ref.namespace}\u0000${ref.logicalId}\u0000${ref.recordId}\u0000${ref.version}`; }