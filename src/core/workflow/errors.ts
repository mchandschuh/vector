export class WorkflowTargetContractError extends Error {
  readonly code = 'WORKFLOW_CONTRACT_INVALID';
  constructor(readonly reasonCode: string, message: string) { super(message); this.name = 'WorkflowTargetContractError'; }
}

/** A retry identity or exact target was reused for a materially different registration. */
export class WorkflowTargetRegistrationConflictError extends Error {
  readonly code = 'WORKFLOW_TARGET_REGISTRATION_CONFLICT';
  constructor() { super('Workflow target registration identity was already used for different target content.'); this.name = 'WorkflowTargetRegistrationConflictError'; }
}

/** A durable Workflow projection would violate exact-target or write-scope exclusion. */
export class WorkflowProjectionConflictError extends Error {
  readonly code = 'WORKFLOW_PROJECTION_CONFLICT';
  constructor(readonly reasonCode: 'WORKFLOW_QUEUE_TARGET_ACTIVE' | 'WORKFLOW_QUEUE_WRITE_SCOPE_ACTIVE') { super(`Workflow projection conflict: ${reasonCode}.`); this.name = 'WorkflowProjectionConflictError'; }
}
export class WorkflowConditionNotificationConflictError extends Error {
  readonly code = 'WORKFLOW_CONDITION_NOTIFICATION_CONFLICT';
  constructor(readonly reasonCode: string) { super(`Workflow condition notification conflict: ${reasonCode}.`); this.name = 'WorkflowConditionNotificationConflictError'; }
}

/** No exactly compatible trusted provider is available for a generic Workflow request. */
export class WorkflowCapabilityUnavailableError extends Error {
  readonly code = 'WORKFLOW_CAPABILITY_UNAVAILABLE';
  constructor(readonly reasonCode: string) { super(`Workflow capability is unavailable: ${reasonCode}.`); this.name = 'WorkflowCapabilityUnavailableError'; }
}

/** A claim or mutation does not hold the current durable lease capability. */
export class WorkflowLeaseInvalidError extends Error {
  readonly code = 'WORKFLOW_LEASE_INVALID';
  constructor(readonly reasonCode: 'WORKFLOW_LEASE_TOKEN_STALE' | 'WORKFLOW_LEASE_NOT_ACTIVE' | 'WORKFLOW_LEASE_OPERATION_CONFLICT') { super(`Workflow lease is invalid: ${reasonCode}.`); this.name = 'WorkflowLeaseInvalidError'; }
}

/** A runner session source key was reused with different immutable identity. */
export class WorkflowRunnerSessionConflictError extends Error {
  readonly code = 'WORKFLOW_RUNNER_SESSION_CONFLICT';
  constructor(readonly reasonCode: 'WORKFLOW_RUNNER_SESSION_IDENTITY_MISMATCH') {
    super(`Workflow runner session conflict: ${reasonCode}.`);
    this.name = 'WorkflowRunnerSessionConflictError';
  }
}

/** The selected queue item cannot safely become an attempt. */
export class WorkflowClaimConflictError extends Error {
  readonly code = 'WORKFLOW_CLAIM_CONFLICT';
  constructor(readonly reasonCode: 'WORKFLOW_CLAIM_REVALIDATION_REJECTED' | 'WORKFLOW_CLAIM_IDEMPOTENCY_CONFLICT' | 'WORKFLOW_CLAIM_CAPABILITY_UNAVAILABLE') { super(`Workflow claim conflict: ${reasonCode}.`); this.name = 'WorkflowClaimConflictError'; }
}

/** A finalized context compilation is malformed, stale, blocked, or no longer lease-authorized. */
export class WorkflowContextCompilationError extends Error {
  readonly code = 'WORKFLOW_CONTEXT_COMPILATION_INVALID';
  constructor(readonly reasonCode: 'WORKFLOW_CONTEXT_LEASE_INVALID' | 'WORKFLOW_CONTEXT_TARGET_IDENTITY_MISMATCH' | 'WORKFLOW_CONTEXT_COMPILATION_INVALID' | 'WORKFLOW_CONTEXT_REQUIRED_BUDGET_EXCEEDED', message: string) { super(message); this.name = 'WorkflowContextCompilationError'; }
}

export class WorkflowProfileContractError extends Error {
  readonly code = 'WORKFLOW_PROFILE_CONTRACT_INVALID';
  constructor(readonly reasonCode: string, message: string) { super(message); this.name = 'WorkflowProfileContractError'; }
}
export class WorkflowProfileSourceConflictError extends Error {
  readonly code = 'WORKFLOW_PROFILE_SOURCE_CONFLICT';
  constructor() { super('Workflow profile source idempotency identity conflicts with different declaration content.'); this.name = 'WorkflowProfileSourceConflictError'; }
}
export class WorkflowProfileActiveConflictError extends Error {
  readonly code = 'WORKFLOW_PROFILE_ACTIVE_CONFLICT';
  constructor() { super('An enabled declaration already exists; a new enabled version must explicitly supersede it.'); this.name = 'WorkflowProfileActiveConflictError'; }
}
export class WorkflowProfileUnavailableError extends Error {
  readonly code = 'WORKFLOW_PROFILE_UNAVAILABLE';
  constructor(readonly reasonCode: string) { super(`Workflow profile is unavailable: ${reasonCode}.`); this.name = 'WorkflowProfileUnavailableError'; }
}
export class WorkflowAgentRuntimeConfigurationError extends Error {
  readonly code = 'WORKFLOW_AGENT_RUNTIME_INVALID';
  constructor(readonly reasonCode: string, message: string) { super(message); this.name = 'WorkflowAgentRuntimeConfigurationError'; }
}

export class WorkflowWorkerContractError extends Error {
  readonly code = 'WORKFLOW_WORKER_CONTRACT_INVALID';
  constructor(readonly reasonCode: string, message: string) { super(message); this.name = 'WorkflowWorkerContractError'; }
}
export class WorkflowWorkerConflictError extends Error {
  readonly code = 'WORKFLOW_WORKER_CONFLICT';
  constructor(readonly reasonCode: string) { super(`Workflow worker registration conflict: ${reasonCode}.`); this.name = 'WorkflowWorkerConflictError'; }
}
export class WorkflowWorkerUnavailableError extends Error {
  readonly code = 'WORKFLOW_WORKER_UNAVAILABLE';
  constructor(readonly reasonCode: string) { super(`Workflow worker registration is unavailable: ${reasonCode}.`); this.name = 'WorkflowWorkerUnavailableError'; }
}

export class WorkflowWaitContractError extends Error {
  readonly code = 'WORKFLOW_WAIT_CONTRACT_INVALID';
  constructor(readonly reasonCode: string, message: string) { super(message); this.name = 'WorkflowWaitContractError'; }
}
export class WorkflowWaitConflictError extends Error {
  readonly code = 'WORKFLOW_WAIT_CONFLICT';
  constructor(readonly reasonCode: string) { super(`Workflow wait conflict: ${reasonCode}.`); this.name = 'WorkflowWaitConflictError'; }
}
export class WorkflowWaitUnavailableError extends Error {
  readonly code = 'WORKFLOW_WAIT_UNAVAILABLE';
  constructor(readonly reasonCode: string) { super(`Workflow wait is unavailable: ${reasonCode}.`); this.name = 'WorkflowWaitUnavailableError'; }
}