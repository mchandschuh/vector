import { sameQualifiedRecordVersionRef, type QualifiedRecordVersionRef } from '../relationships/references.js';
import type { WorkflowDirtyTargetNotification, WorkflowReadinessDecision, WorkflowReadinessFacade, WorkflowTarget, WorkflowTargetRecordReader } from './contracts.js';
import { WorkflowTargetContractError } from './errors.js';
import type { WorkflowReadinessProviderRegistry } from './WorkflowReadinessProviderRegistry.js';

/** Core DTO boundary for domain-owned readiness and invalidation; durable projection is intentionally deferred. */
export class WorkflowReadinessService implements WorkflowReadinessFacade {
  constructor(private readonly providers: WorkflowReadinessProviderRegistry, private readonly records: WorkflowTargetRecordReader) {}

  async evaluate(target: WorkflowTarget): Promise<WorkflowReadinessDecision> {
    validateTarget(target);
    const decision = await this.providers.resolve(target.providerId, target.providerVersion).evaluateReadiness(target, this.records);
    if (!sameTarget(decision.target, target)) throw new WorkflowTargetContractError('WORKFLOW_READINESS_TARGET_IDENTITY_MISMATCH', 'Workflow readiness provider changed the exact target identity.');
    return decision;
  }

  async findDirtyTargets(providerId: string, notification: WorkflowDirtyTargetNotification): Promise<readonly QualifiedRecordVersionRef[]> {
    if (!providerId.trim()) throw new WorkflowTargetContractError('WORKFLOW_PROVIDER_ID_INVALID', 'Workflow provider ID is required.');
    if (!notification.reasonCode.trim() || notification.changedRefs.length === 0 || notification.changedRefs.some((ref) => !validExactRef(ref))) {
      throw new WorkflowTargetContractError('WORKFLOW_DIRTY_NOTIFICATION_INVALID', 'Workflow dirty-target notification requires a reason and exact changed references.');
    }
    const targets = await this.providers.resolve(providerId).findDirtyTargets(notification);
    if (targets.some((target) => !validExactRef(target))) throw new WorkflowTargetContractError('WORKFLOW_DIRTY_TARGET_INVALID', 'Workflow readiness provider returned a non-exact dirty target.');
    return [...targets].sort(compareRef).filter((target, index, all) => index === 0 || !sameQualifiedRecordVersionRef(target, all[index - 1]));
  }
}

function validateTarget(target: WorkflowTarget): void {
  if (!target.providerId.trim() || !target.providerVersion.trim() || !validExactRef(target.target) || !validExactRef(target.repositoryScope.repository) || !target.repositoryScope.branch.trim()) {
    throw new WorkflowTargetContractError('WORKFLOW_TARGET_INVALID', 'Workflow readiness requires a complete exact target and repository scope.');
  }
}

function validExactRef(ref: QualifiedRecordVersionRef): boolean {
  return Boolean(ref.namespace?.trim() && ref.logicalId?.trim() && ref.recordId?.trim() && Number.isInteger(ref.version) && ref.version > 0);
}

function sameTarget(left: WorkflowTarget, right: WorkflowTarget): boolean {
  return left.providerId === right.providerId && left.providerVersion === right.providerVersion
    && left.versionDigest === right.versionDigest && left.repositoryScope.branch === right.repositoryScope.branch
    && sameQualifiedRecordVersionRef(left.target, right.target)
    && sameQualifiedRecordVersionRef(left.repositoryScope.repository, right.repositoryScope.repository);
}

function compareRef(left: QualifiedRecordVersionRef, right: QualifiedRecordVersionRef): number {
  return left.namespace.localeCompare(right.namespace) || left.logicalId.localeCompare(right.logicalId)
    || left.recordId.localeCompare(right.recordId) || left.version - right.version;
}