import type { QualifiedRecordVersionRef } from '../relationships/references.js';
import type { RegisterWorkflowTargetRequest, WorkflowTarget, WorkflowTargetFacade, WorkflowTargetRecordReader, WorkflowTargetRegistration, WorkflowTargetRegistrationReceipt, WorkflowTargetRegistrationRepository } from './contracts.js';
import { WorkflowCapabilityUnavailableError, WorkflowTargetContractError } from './errors.js';
import type { WorkflowTargetProviderRegistry } from './WorkflowTargetProviderRegistry.js';

/** Core-owned target registration façade: modules provide semantics, core owns operational state. */
export class WorkflowTargetService implements WorkflowTargetFacade {
  constructor(private readonly providers: WorkflowTargetProviderRegistry, private readonly repository: WorkflowTargetRegistrationRepository, private readonly records: WorkflowTargetRecordReader) {}

  async register(request: RegisterWorkflowTargetRequest): Promise<WorkflowTargetRegistrationReceipt> {
    validateRequest(request);
    const provider = this.providers.resolve(request.providerId);
    const record = await this.records.getExact(request.target);
    if (!record) throw new WorkflowCapabilityUnavailableError('WORKFLOW_TARGET_UNRESOLVABLE');
    const target = await provider.resolveTarget(record);
    if (!target) throw new WorkflowCapabilityUnavailableError('WORKFLOW_TARGET_UNRESOLVABLE');
    validateResolvedTarget(target, request, provider.version);
    return this.repository.register(target, request.sourceIdempotencyKey);
  }

  get(providerId: string, target: QualifiedRecordVersionRef): Promise<WorkflowTargetRegistration | null> {
    if (!providerId.trim()) throw new WorkflowTargetContractError('WORKFLOW_PROVIDER_ID_INVALID', 'Workflow provider ID is required.');
    validateExactRef(target, 'target');
    return this.repository.get(providerId, target);
  }
}

function validateRequest(request: RegisterWorkflowTargetRequest): void {
  if (!request.providerId.trim()) throw new WorkflowTargetContractError('WORKFLOW_PROVIDER_ID_INVALID', 'Workflow provider ID is required.');
  if (!request.sourceIdempotencyKey.trim()) throw new WorkflowTargetContractError('WORKFLOW_SOURCE_IDEMPOTENCY_KEY_INVALID', 'Workflow source idempotency key is required.');
  validateExactRef(request.target, 'target');
}

function validateResolvedTarget(target: WorkflowTarget, request: RegisterWorkflowTargetRequest, providerVersion: string): void {
  if (target.providerId !== request.providerId || target.providerVersion !== providerVersion) throw new WorkflowTargetContractError('WORKFLOW_PROVIDER_IDENTITY_MISMATCH', 'Resolved Workflow target provider identity does not match the selected provider.');
  if (!sameRef(target.target, request.target)) throw new WorkflowTargetContractError('WORKFLOW_TARGET_IDENTITY_MISMATCH', 'Resolved Workflow target does not match the requested exact version.');
  validateExactRef(target.repositoryScope.repository, 'repositoryScope.repository');
  if (target.repositoryScope.repository.namespace !== target.target.namespace) throw new WorkflowTargetContractError('WORKFLOW_REPOSITORY_SCOPE_NAMESPACE_MISMATCH', 'Workflow target and repository scope must use one namespace.');
  if (!target.repositoryScope.branch.trim()) throw new WorkflowTargetContractError('WORKFLOW_REPOSITORY_BRANCH_INVALID', 'Workflow repository branch is required.');
  if (!/^sha256:[0-9a-f]{64}$/.test(target.versionDigest)) throw new WorkflowTargetContractError('WORKFLOW_VERSION_DIGEST_INVALID', 'Workflow target version digest must be a sha256 digest.');
}

function validateExactRef(ref: QualifiedRecordVersionRef, field: string): void {
  if (!ref.namespace?.trim() || !ref.logicalId?.trim() || !ref.recordId?.trim() || !Number.isInteger(ref.version) || ref.version < 1) throw new WorkflowTargetContractError('WORKFLOW_EXACT_REF_INVALID', `Workflow ${field} must include namespace, logicalId, recordId, and positive version.`);
}

function sameRef(left: QualifiedRecordVersionRef, right: QualifiedRecordVersionRef): boolean {
  return left.namespace === right.namespace && left.logicalId === right.logicalId && left.recordId === right.recordId && left.version === right.version;
}