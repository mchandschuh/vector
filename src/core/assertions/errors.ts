import { DomainError } from '../contracts/DomainError.js';

export class AssertionContractError extends DomainError<{ readonly issues: readonly string[] }> {
  readonly kind = 'ASSERTION_CONTRACT_INVALID';
  readonly code = 'ASSERTION_CONTRACT_INVALID' as const;
  constructor(issues: readonly string[]) { super(issues.join(' '), { issues }); this.name = 'AssertionContractError'; }
}
export class AssertionNotFoundError extends DomainError<{ readonly assertionId: string }> {
  readonly kind = 'ASSERTION_NOT_FOUND';
  readonly code = 'ASSERTION_NOT_FOUND' as const;
  constructor(assertionId: string) { super(`Assertion '${assertionId}' was not found.`, { assertionId }); this.name = 'AssertionNotFoundError'; }
}