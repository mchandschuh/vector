import type { StorageProviderTx } from '../contracts/StorageProvider.js';
import type { RecordVersion } from '../storage/RecordService.js';
import type { Relationship } from '../storage/RelationshipService.js';
import type { QualifiedLogicalRecordRef, QualifiedRecordVersionRef } from './references.js';
import type { RelationshipCategory, RelationshipDefinitionSource, RelationshipTypeDefinition } from './relationshipDefinition.js';

export type RelationshipQueryScope =
  | { readonly kind: 'namespace'; readonly namespace: string }
  | { readonly kind: 'namespaces'; readonly namespaces: readonly string[] };
export type RelationshipEndpointMatch = 'logical' | 'version';

/** Bounded validator filters; provenance filters require the future assertion/provenance migration. */
export interface RelationshipQuery {
  readonly scope: RelationshipQueryScope;
  readonly source?: { readonly ref: QualifiedLogicalRecordRef | QualifiedRecordVersionRef; readonly match: RelationshipEndpointMatch };
  readonly target?: { readonly ref: QualifiedLogicalRecordRef | QualifiedRecordVersionRef; readonly match: RelationshipEndpointMatch };
  readonly predicate?: string;
  readonly category?: RelationshipCategory;
  readonly systemManaged?: boolean;
  readonly definitionLogicalId?: string;
  readonly definitionVersion?: number;
  readonly ownerModuleId?: string;
  readonly storageMode?: RelationshipTypeDefinition['storageMode'];
  readonly crossNamespace?: RelationshipTypeDefinition['crossNamespace'];
  /** Internal bounded-read limit. Receiving more rows than this limit is not permitted. */
  readonly limit?: number;
}

export interface AssertionQuery { readonly relationship: RelationshipQuery; }
export interface RelationshipAssertionSummary { readonly assertionId: string; readonly source: QualifiedRecordVersionRef; readonly target: QualifiedRecordVersionRef; readonly predicate: string; readonly definitionLogicalId: string; readonly definitionVersion: number; }
export interface ModuleInstallationStatus { readonly version: string; readonly status: 'active' | 'disabled' | 'unavailable'; }

export interface ProposedRelationship {
  readonly predicate: string;
  readonly category: RelationshipCategory;
  readonly source: QualifiedRecordVersionRef;
  readonly sourceLogicalType: string;
  readonly target: QualifiedRecordVersionRef;
  readonly targetLogicalType: string;
  readonly reason?: string;
  readonly metadata?: Readonly<Record<string, unknown>>;
  readonly effectiveDefinition: RelationshipTypeDefinition;
  readonly definitionSource: RelationshipDefinitionSource;
}
export interface ProposedRecordChange { readonly logical: QualifiedLogicalRecordRef; readonly current?: QualifiedRecordVersionRef; readonly candidate?: QualifiedRecordVersionRef; readonly logicalType: string; readonly status?: RecordVersion['status']; readonly changedFields: readonly string[]; readonly metadata?: Readonly<Record<string, unknown>>; }
interface ProposedMutationBase { readonly actorId: string; readonly namespace: string; readonly correlationId?: string; readonly dryRun: boolean; readonly context?: Readonly<Record<string, unknown>>; }
export interface ProposedRecordCreateMutation extends ProposedMutationBase { readonly operation: 'record-create'; readonly record: ProposedRecordChange; }
export interface ProposedRecordUpdateMutation extends ProposedMutationBase { readonly operation: 'record-update'; readonly record: ProposedRecordChange; }
export interface ProposedRecordUpdateTransitionMutation extends ProposedMutationBase { readonly operation: 'record-update-transition'; readonly record: ProposedRecordChange; readonly transition: Readonly<{ readonly base: QualifiedRecordVersionRef; readonly successor: QualifiedRecordVersionRef; readonly changedFields: readonly string[]; readonly decisions: readonly Readonly<{ readonly segmentId: string; readonly kind: string; readonly reasonCode: string; readonly policyDigest: string; }>[]; }>; }
export interface ProposedRecordDeleteMutation extends ProposedMutationBase { readonly operation: 'record-delete'; readonly record: ProposedRecordChange; }
export interface ProposedRecordRestoreMutation extends ProposedMutationBase { readonly operation: 'record-restore'; readonly record: ProposedRecordChange; }
export interface ProposedRelationshipCreateMutation extends ProposedMutationBase { readonly operation: 'relationship-create'; readonly relationship: ProposedRelationship; }
export interface ProposedRelationshipDeleteMutation extends ProposedMutationBase { readonly operation: 'relationship-delete'; readonly relationshipId: string; readonly relationship?: ProposedRelationship; }
export type ProposedMutation = ProposedRecordCreateMutation | ProposedRecordUpdateMutation | ProposedRecordUpdateTransitionMutation | ProposedRecordDeleteMutation | ProposedRecordRestoreMutation | ProposedRelationshipCreateMutation | ProposedRelationshipDeleteMutation;

/** Internal factory binds a private caller transaction; validators receive no write/open-transaction API. */
export interface DomainValidationTransaction {
  getRecord(ref: QualifiedLogicalRecordRef | QualifiedRecordVersionRef): Promise<RecordVersion | null>;
  listRelationships(query: RelationshipQuery): Promise<readonly Relationship[]>;
  listAssertions(query: AssertionQuery): Promise<readonly RelationshipAssertionSummary[]>;
  /** Returns a persisted installation when one exists; uninstalled local policies remain valid. */
  getModuleInstallation(namespace: string, moduleId: string): Promise<ModuleInstallationStatus | null>;
}
export interface DomainValidationTransactionFactory { create(tx: StorageProviderTx): DomainValidationTransaction; }

export const DOMAIN_VIOLATION_SEVERITIES = ['error', 'warning'] as const;
export type DomainViolationSeverity = (typeof DOMAIN_VIOLATION_SEVERITIES)[number];
export interface DomainViolation { readonly severity: DomainViolationSeverity; readonly code: string; readonly message: string; readonly details?: Readonly<Record<string, unknown>>; readonly ruleId?: string; readonly ownerModuleId?: string; readonly definitionNamespace?: string; readonly definitionLogicalId?: string; readonly definitionVersion?: number; }
export function isDomainViolationSeverity(value: unknown): value is DomainViolationSeverity { return typeof value === 'string' && (DOMAIN_VIOLATION_SEVERITIES as readonly string[]).includes(value); }

/** Construct a frozen candidate so validators cannot alter the core-built transition plan. */
export function createProposedRecordUpdateTransitionMutation(input: ProposedRecordUpdateTransitionMutation): ProposedRecordUpdateTransitionMutation {
  const decisions = Object.freeze(input.transition.decisions.map((decision) => Object.freeze({ ...decision })));
  const transition = Object.freeze({ ...input.transition, changedFields: Object.freeze([...input.transition.changedFields]), decisions });
  return Object.freeze({ ...input, record: Object.freeze({ ...input.record, changedFields: Object.freeze([...input.record.changedFields]) }), transition });
}
