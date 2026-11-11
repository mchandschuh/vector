export class DurableOperationValidationError extends Error {
  readonly code = 'OPERATION_INVALID';
  constructor(message: string) { super(message); this.name = 'DurableOperationValidationError'; }
}

export class DurableOperationConflictError extends Error {
  readonly code = 'OPERATION_IDEMPOTENCY_CONFLICT';
  constructor() { super('The idempotency key was already used for a different operation request.'); this.name = 'DurableOperationConflictError'; }
}