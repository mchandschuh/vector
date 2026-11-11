export class MutationPlanValidationError extends Error {
  readonly code = 'MUTATION_PLAN_INVALID';
  constructor(readonly issues: readonly string[]) { super(`Invalid mutation plan: ${issues.join(' ')}`); this.name = 'MutationPlanValidationError'; }
}

/** A retry key was reused with materially different declared plan content. */
export class MutationPlanConflictError extends Error {
  readonly code = 'MUTATION_PLAN_CONFLICT';
  constructor() { super('Mutation plan idempotency key was already used for different plan content.'); this.name = 'MutationPlanConflictError'; }
}