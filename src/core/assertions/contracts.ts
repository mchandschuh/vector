import type { RelationshipCategory, RelationshipDefinitionSource } from '../relationships/relationshipDefinition.js';
import type { QualifiedRecordVersionRef } from '../relationships/references.js';
import type { RecordVersion } from '../storage/RecordService.js';
import type { ResolvedRelationshipDefinition } from '../relationships/relationshipDefinitionResolver.js';
import type { StorageProviderTx } from '../contracts/StorageProvider.js';
import type { TemporalTransitionRequest } from '../temporal/TemporalLifecycleService.js';

export const ASSERTION_STATES = ['active'] as const;
export type AssertionState = (typeof ASSERTION_STATES)[number];
export const ASSERTION_ACTOR_KINDS = ['human', 'agent', 'service'] as const;
export type AssertionActorKind = (typeof ASSERTION_ACTOR_KINDS)[number];

export interface AssertionActor { readonly kind: AssertionActorKind; readonly id: string; }
export interface AssertionInput {
  readonly namespace: string;
  readonly predicate: string;
  readonly category: Exclude<RelationshipCategory, 'lineage'>;
  readonly source: QualifiedRecordVersionRef;
  readonly target: QualifiedRecordVersionRef;
  readonly definition: RelationshipDefinitionSource;
  /**
   * Explicit opt-in (P4-D1/P4-D3): when true, `source`/`target` may name a namespace
   * other than this assertion's own `namespace`. Omitted/false preserves the Phase 02
   * same-namespace-only contract unchanged. Only `CrossNamespaceAssertionCoordinator`
   * sets this; core never infers it from endpoint namespaces.
   */
  readonly crossNamespace?: boolean;
  readonly reason?: string;
  readonly confidence?: number;
  readonly evidenceRefs?: readonly QualifiedRecordVersionRef[];
  readonly snapshotRef?: QualifiedRecordVersionRef;
  readonly actor: AssertionActor;
  readonly metadata?: Readonly<Record<string, unknown>>;
  /** Core-only temporal opt-in; unavailable lifecycle work fails before assertion validation or persistence. */
  readonly temporalTransition?: TemporalTransitionRequest;
}
export interface RelationshipAssertion extends AssertionInput {
  readonly assertionId: string;
  readonly state: AssertionState;
  readonly createdAt: string;
}
export interface AssertionMutationReceipt {
  readonly assertionId: string;
  readonly state: AssertionState;
  readonly source: QualifiedRecordVersionRef;
  readonly target: QualifiedRecordVersionRef;
  readonly definition: RelationshipDefinitionSource;
  readonly created: true;
}
export interface AssertionMutationResult { readonly assertion: RelationshipAssertion; readonly receipt: AssertionMutationReceipt; }
/** Query DTO for persisted Phase 2 relationship assertions; distinct from validator summaries. */
export interface RelationshipAssertionQuery {
  readonly namespace?: string;
  readonly predicate?: string;
  readonly category?: AssertionInput['category'];
  readonly source?: QualifiedRecordVersionRef;
  readonly target?: QualifiedRecordVersionRef;
  readonly evidenceRef?: QualifiedRecordVersionRef;
  readonly snapshotRef?: QualifiedRecordVersionRef;
  readonly limit?: number;
}
export interface AssertionRepository {
  create(assertion: RelationshipAssertion): Promise<void>;
  get(assertionId: string): Promise<RelationshipAssertion | null>;
  list(query: RelationshipAssertionQuery): Promise<readonly RelationshipAssertion[]>;
}
/** Public domain-neutral assertion capabilities available to commands and modules. */
export interface RelationshipAssertionFacade {
  create(input: AssertionInput, options?: { readonly dryRun?: boolean }): Promise<AssertionMutationResult>;
  get(assertionId: string): Promise<RelationshipAssertion>;
  list(query?: RelationshipAssertionQuery): Promise<readonly RelationshipAssertion[]>;
}
/** @internal PostgreSQL/core composition extension; never provided to modules. */
export interface TransactionalAssertionRepository extends AssertionRepository {
  createInTransaction(tx: StorageProviderTx, assertion: RelationshipAssertion): Promise<void>;
  hasDuplicateInTransaction(tx: StorageProviderTx, input: AssertionInput): Promise<boolean>;
}
/** @internal Generic transaction-bound notification after an append-only assertion write. */
export interface AssertionWriteObserver {
  afterCreateInTransaction(tx: StorageProviderTx, assertion: RelationshipAssertion): Promise<void>;
}

/** Read-only generic collaborators used to validate an assertion before persistence. */
export interface AssertionValidationContext {
  /** Optional transaction is supplied only by core compound-plan composition. */
  getRecord(ref: QualifiedRecordVersionRef, tx?: StorageProviderTx): Promise<RecordVersion | null>;
  resolveDefinition(input: { readonly namespace: string; readonly predicate: string; readonly category: AssertionInput['category']; readonly source: RecordVersion; readonly target: RecordVersion }, tx?: StorageProviderTx): Promise<ResolvedRelationshipDefinition>;
  getModuleInstallation(namespace: string, moduleId: string, tx?: StorageProviderTx): Promise<{ readonly version: string; readonly status: 'active' | 'disabled' | 'unavailable' } | null>;
  hasDuplicate(input: AssertionInput, tx?: StorageProviderTx): Promise<boolean>;
}