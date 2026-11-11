import { DomainError } from '../contracts/DomainError.js';
import type { DomainViolation, ProposedMutation } from './validation.js';

export interface RelationshipContractDetails { readonly violations: readonly DomainViolation[]; readonly predicate?: string; readonly definitionLogicalId?: string; readonly namespace?: string; }
export class RelationshipContractError extends DomainError<RelationshipContractDetails> { readonly kind = 'RELATIONSHIP_CONTRACT_INVALID'; readonly code = 'RELATIONSHIP_CONTRACT_INVALID' as const; constructor(details: RelationshipContractDetails, options?: ErrorOptions) { super(details.violations.map((violation) => violation.message).join(' '), details, options); this.name = 'RelationshipContractError'; } }

export interface DomainValidationDetails { readonly violations: readonly DomainViolation[]; readonly executedValidatorIds: readonly string[]; readonly operation: ProposedMutation['operation']; readonly correlationId?: string; }
export class DomainValidationError extends DomainError<DomainValidationDetails> { readonly kind = 'DOMAIN_VALIDATION_FAILED'; readonly code = 'DOMAIN_VALIDATION_FAILED' as const; constructor(details: DomainValidationDetails, options?: ErrorOptions) { super(details.violations.map((violation) => violation.message).join(' '), details, options); this.name = 'DomainValidationError'; } }