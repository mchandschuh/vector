import type { QualifiedRecordVersionRef } from './references.js';
import {
  PROTECTED_LINEAGE_INVERSE_PREDICATE,
  PROTECTED_LINEAGE_PREDICATE,
  type RelationshipCategory,
  type RelationshipTypeDefinition,
} from './relationshipDefinition.js';

/** Core-owned canonical immediate-version provenance; no module owns this vocabulary. */
export { PROTECTED_LINEAGE_PREDICATE, PROTECTED_LINEAGE_INVERSE_PREDICATE } from './relationshipDefinition.js';
export const PROTECTED_LINEAGE_OWNER_MODULE_ID = 'core';

export const RELATIONSHIP_MUTATION_ACTORS = ['public', 'module', 'import', 'system'] as const;
export type RelationshipMutationActor = (typeof RELATIONSHIP_MUTATION_ACTORS)[number];

export interface RelationshipMutationAuthorizationInput {
  readonly actor: RelationshipMutationActor;
  readonly predicate: string;
  readonly category: RelationshipCategory;
  readonly systemManaged: boolean;
  readonly source: QualifiedRecordVersionRef;
  readonly target: QualifiedRecordVersionRef;
}

export interface RelationshipMutationAuthorizationDecision {
  readonly allowed: boolean;
  readonly reason?: 'PROTECTED_LINEAGE' | 'LINEAGE_REQUIRES_SYSTEM_MANAGEMENT' | 'LINEAGE_REQUIRES_IMMEDIATE_PREDECESSOR';
}

/** The protected definition documents public policy; storage/system creation enforces it later. */
export const PROTECTED_REVISION_OF_DEFINITION: RelationshipTypeDefinition = {
  logicalId: 'core.relationship.revision-of',
  predicate: PROTECTED_LINEAGE_PREDICATE,
  category: 'lineage',
  inversePredicate: PROTECTED_LINEAGE_INVERSE_PREDICATE,
  storageMode: 'materialized',
  systemManaged: true,
  acyclic: true,
  crossNamespace: 'deny',
  carryPolicy: 'never',
  ownerModuleId: PROTECTED_LINEAGE_OWNER_MODULE_ID,
  ownerModuleVersion: '1',
};

/**
 * Only core system writes may create lineage, and revisionOf must link adjacent versions
 * of one qualified logical record. `hasRevision` remains a read-only inverse projection.
 */
export function authorizeRelationshipMutation(input: RelationshipMutationAuthorizationInput): RelationshipMutationAuthorizationDecision {
  if (input.predicate === PROTECTED_LINEAGE_INVERSE_PREDICATE) return { allowed: false, reason: 'PROTECTED_LINEAGE' };
  if (input.predicate === PROTECTED_LINEAGE_PREDICATE && input.actor !== 'system') return { allowed: false, reason: 'PROTECTED_LINEAGE' };
  if (input.category !== 'lineage') return { allowed: true };
  if (input.predicate !== PROTECTED_LINEAGE_PREDICATE) return { allowed: false, reason: 'PROTECTED_LINEAGE' };
  if (input.actor !== 'system' || !input.systemManaged) return { allowed: false, reason: 'LINEAGE_REQUIRES_SYSTEM_MANAGEMENT' };
  const sameLogicalRecord = input.source.namespace === input.target.namespace && input.source.logicalId === input.target.logicalId;
  const immediatePredecessor = input.source.version === input.target.version + 1;
  return sameLogicalRecord && immediatePredecessor
    ? { allowed: true }
    : { allowed: false, reason: 'LINEAGE_REQUIRES_IMMEDIATE_PREDECESSOR' };
}

export function isRelationshipMutationActor(value: unknown): value is RelationshipMutationActor {
  return typeof value === 'string' && (RELATIONSHIP_MUTATION_ACTORS as readonly string[]).includes(value);
}
