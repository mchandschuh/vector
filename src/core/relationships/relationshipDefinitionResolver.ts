import type { QualifiedLogicalRecordRef } from './references.js';
import type { RelationshipCategory, RelationshipDefinitionSource, RelationshipDefinitionSourceKind, RelationshipTypeDefinition } from './relationshipDefinition.js';

/** Resolution happens with logical endpoints; the facade resolves immutable versions before mutation validation. */
export type RelationshipDefinitionResolutionOperation = 'create' | 'update' | 'delete' | 'validate';
export type RelationshipDefinitionResolutionOutcome = 'selected' | 'not-found' | 'inapplicable';

export interface RelationshipDefinitionResolutionTraceEntry {
  readonly kind: RelationshipDefinitionSourceKind;
  readonly outcome: RelationshipDefinitionResolutionOutcome;
  readonly definitionLogicalId?: string;
  readonly detail?: string;
}

export interface ResolveRelationshipDefinitionInput {
  readonly namespace: string;
  readonly predicate?: string;
  readonly category: RelationshipCategory;
  readonly source: QualifiedLogicalRecordRef;
  readonly sourceLogicalType: string;
  readonly target: QualifiedLogicalRecordRef;
  readonly targetLogicalType: string;
  readonly operation: RelationshipDefinitionResolutionOperation;
}

export interface ResolvedRelationshipDefinition {
  readonly definition: RelationshipTypeDefinition;
  readonly source: RelationshipDefinitionSource;
  readonly resolutionTrace: readonly RelationshipDefinitionResolutionTraceEntry[];
}

/** A loaded active projection was corrupt or no longer satisfies the policy contract. */
export class InvalidActiveRelationshipDefinitionError extends Error {
  readonly code = 'ACTIVE_DEFINITION_INVALID' as const;
  constructor(
    readonly source: RelationshipDefinitionSource,
    readonly issues: readonly { readonly code: string; readonly message: string; readonly field?: string }[],
  ) {
    super(`Active relationship definition '${source.definitionLogicalId}' is invalid.`);
    this.name = 'InvalidActiveRelationshipDefinitionError';
  }
}

export interface RelationshipDefinitionResolver {
  resolve(input: ResolveRelationshipDefinitionInput): Promise<ResolvedRelationshipDefinition>;
  /** Discards cached selections for one namespace, or every selection when omitted. */
  invalidate(namespace?: string): void;
}
