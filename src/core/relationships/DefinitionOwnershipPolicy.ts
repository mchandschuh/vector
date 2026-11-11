import type { RelationshipTypeDefinition } from './relationshipDefinition.js';

export interface ActiveDefinitionOwner {
  readonly logicalId: string;
  readonly moduleId: string;
  readonly moduleVersion: string;
}
/** Future policy modules may permit a narrowly declared transfer; Phase 1 never does. */
export interface DefinitionOwnershipPolicy {
  mayReplace(input: { namespace: string; selector: string; existing: ActiveDefinitionOwner; candidate: RelationshipTypeDefinition }): boolean;
}
export const rejectDefinitionOwnershipTransfer: DefinitionOwnershipPolicy = {
  mayReplace: () => false,
};