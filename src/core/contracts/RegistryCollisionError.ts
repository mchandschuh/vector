import { DomainError } from './DomainError.js';

export const REGISTRY_COLLISION_KINDS = ['module-id', 'command-name', 'core-command', 'core-family', 'predicate-definition', 'schema-logical-id', 'schema-target-type'] as const;
export type RegistryCollisionKind = (typeof REGISTRY_COLLISION_KINDS)[number];
export interface RegistryCollisionParticipant {
  readonly source: 'core' | 'module' | 'definition' | 'schema';
  readonly moduleId?: string;
  readonly commandName?: string;
  readonly definitionLogicalId?: string;
}
export interface RegistryCollisionDetails {
  readonly kind: RegistryCollisionKind;
  readonly key: string;
  readonly namespace?: string;
  readonly existing: RegistryCollisionParticipant;
  readonly candidate: RegistryCollisionParticipant;
  readonly policy: 'rejected' | string;
  readonly repairHint: string;
}
export class RegistryCollisionError extends DomainError<RegistryCollisionDetails> {
  readonly kind = 'REGISTRY_COLLISION';
  constructor(details: RegistryCollisionDetails, options?: ErrorOptions) {
    super(`Registry collision for ${details.kind} '${details.key}'.`, details, options);
    this.name = 'RegistryCollisionError';
  }
}