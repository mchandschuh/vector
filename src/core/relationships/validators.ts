import type { DomainValidationTransaction, DomainViolation, ProposedMutation, ProposedRelationship } from './validation.js';

/** Canonical fully resolved candidate. Definition, provenance, refs, and endpoint types live on relationship. */
export interface ValidatedRelationshipInput { readonly relationship: ProposedRelationship; readonly actor?: import('./lineagePolicy.js').RelationshipMutationActor; readonly systemManaged?: boolean; readonly inheritedCrossNamespace?: 'allow' | 'deny'; }

/** Generic policy seam; implementations validate category, endpoint, cardinality, cycle, duplicate, storage, and namespace policy. */
export interface RelationshipContractValidator {
  validateCreate(input: ValidatedRelationshipInput, context: DomainValidationTransaction): Promise<readonly DomainViolation[]>;
}

export interface DomainValidator {
  readonly id: string;
  readonly moduleId: string;
  /** Optional generic applicability selectors. Omitted selectors preserve global validation. */
  readonly appliesTo?: {
    readonly logicalTypes?: readonly string[];
    readonly predicates?: readonly string[];
    readonly namespaces?: readonly string[];
    readonly operations?: readonly ProposedMutation['operation'][];
  };
  validateMutation(context: DomainValidationTransaction, mutation: ProposedMutation): Promise<readonly DomainViolation[]>;
}

export interface DomainValidationResult {
  readonly violations: readonly DomainViolation[];
  readonly executedValidatorIds: readonly string[];
  readonly hasBlockingViolations: boolean;
}

/** Selects applicable validators and aggregates them in deterministic module/validator order. */
export interface DomainValidationRunner {
  selectValidators(mutation: ProposedMutation): readonly DomainValidator[];
  validateMutation(context: DomainValidationTransaction, mutation: ProposedMutation): Promise<DomainValidationResult>;
}

export function sortDomainValidators<T extends DomainValidator>(validators: readonly T[]): T[] {
  return [...validators].sort((left, right) => left.moduleId.localeCompare(right.moduleId) || left.id.localeCompare(right.id));
}
export function hasBlockingDomainViolations(violations: readonly DomainViolation[]): boolean { return violations.some((violation) => violation.severity === 'error'); }
