import type { AssertionInput, AssertionMutationResult } from '../assertions/contracts.js';
import type { StorageProviderTx } from '../contracts/StorageProvider.js';
import type { QualifiedRecordVersionRef } from '../relationships/references.js';
import type { RelationshipCategory } from '../relationships/relationshipDefinition.js';
import type { CreateRecordInput, CreateRecordResult, UpdateRecordInput } from '../storage/RecordService.js';
import type { TemporalTransitionRequest } from '../temporal/TemporalLifecycleService.js';

export interface MutationPlanRecordAlias { readonly ref: string; }
/** Symbolic reference allowed inside a create-record payload. */
export interface MutationPlanPayloadReference { readonly $planRef: string; }
/** Preallocated exact identity paired with the logical type needed by record persistence. */
export interface MutationPlanPreparedRecordReference extends QualifiedRecordVersionRef { readonly logicalType: string; }
export type MutationPlanRecordReference = QualifiedRecordVersionRef | MutationPlanRecordAlias;
export interface CreateDirectRelationshipPlanInput {
  readonly namespace: string;
  readonly predicate: string;
  readonly category: Exclude<RelationshipCategory, 'lineage'>;
  readonly source: MutationPlanRecordReference;
  readonly target: MutationPlanRecordReference;
  readonly actorId: string;
  readonly reason?: string;
  readonly metadata?: Readonly<Record<string, unknown>>;
}
export interface CreateAssertionPlanInput extends Omit<AssertionInput, 'source' | 'target' | 'evidenceRefs' | 'snapshotRef'> {
  readonly source: MutationPlanRecordReference;
  readonly target: MutationPlanRecordReference;
  readonly evidenceRefs?: readonly MutationPlanRecordReference[];
  readonly snapshotRef?: MutationPlanRecordReference;
}
export type MutationPlanOperation =
  | { readonly op: 'create-record'; readonly ref: string; readonly input: CreateRecordInput }
  | { readonly op: 'update-record'; readonly ref: string; readonly namespace: string; readonly logicalId: string; readonly input: UpdateRecordInput }
  | { readonly op: 'create-relationship'; readonly ref: string; readonly input: CreateDirectRelationshipPlanInput }
  | { readonly op: 'create-assertion'; readonly ref: string; readonly input: CreateAssertionPlanInput };
export interface MutationPlanIdempotency {
  /** Namespace whose source authority owns this retry identity. */
  readonly namespace: string;
  /** Stable integration or caller authority; it is not a module identifier. */
  readonly sourceAuthority: string;
  /** Opaque stable key supplied by the caller for exact retries. */
  readonly key: string;
  /** Optional caller-defined canonical fingerprint when presentation-only plan fields must be excluded. */
  readonly canonicalPlanFingerprint?: string;
}
/** A temporal request is rejected before this legacy composition plan opens its transaction. */
export interface MutationPlan { readonly operations: readonly MutationPlanOperation[]; readonly idempotency?: MutationPlanIdempotency; readonly temporalTransition?: TemporalTransitionRequest; }
export interface MutationPlanPreview { readonly operationRefs: readonly string[]; readonly operationCount: number; }
export interface MutationPlanOperationReceipt { readonly ref: string; readonly op: MutationPlanOperation['op']; readonly resultId: string; }
export interface MutationPlanReceipt { readonly operationReceipts: readonly MutationPlanOperationReceipt[]; }

/** @internal Core composition ports; module code submits MutationPlan DTOs only. */
export interface MutationPlanOperationExecutor {
  /** Allocate a non-persistent exact identity before create-record operations execute. */
  prepareCreateRecord(input: CreateRecordInput): MutationPlanPreparedRecordReference;
  createRecord(tx: StorageProviderTx, input: CreateRecordInput, prepared: MutationPlanPreparedRecordReference): Promise<CreateRecordResult>;
  updateRecord(tx: StorageProviderTx, logicalId: string, input: UpdateRecordInput, namespace: string): Promise<CreateRecordResult>;
  createDirectRelationship(tx: StorageProviderTx, input: ResolvedDirectRelationshipPlanInput): Promise<{ readonly relationshipId: string }>;
  createAssertion(tx: StorageProviderTx, input: ResolvedAssertionPlanInput): Promise<AssertionMutationResult>;
}
/** @internal Durable core receipt store, usable only inside the plan's unit of work. */
export interface MutationPlanIdempotencyRepository {
  findInTransaction(tx: StorageProviderTx, identity: MutationPlanIdempotency): Promise<{ readonly fingerprint: string; readonly receipt: MutationPlanReceipt } | null>;
  saveInTransaction(tx: StorageProviderTx, identity: MutationPlanIdempotency, fingerprint: string, receipt: MutationPlanReceipt): Promise<void>;
}
export interface ResolvedDirectRelationshipPlanInput extends Omit<CreateDirectRelationshipPlanInput, 'source' | 'target'> { readonly source: QualifiedRecordVersionRef; readonly target: QualifiedRecordVersionRef; }
export interface ResolvedAssertionPlanInput extends Omit<CreateAssertionPlanInput, 'source' | 'target' | 'evidenceRefs' | 'snapshotRef'> { readonly source: QualifiedRecordVersionRef; readonly target: QualifiedRecordVersionRef; readonly evidenceRefs?: readonly QualifiedRecordVersionRef[]; readonly snapshotRef?: QualifiedRecordVersionRef; }