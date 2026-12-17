import type { QualifiedRecordVersionRef } from '../relationships/references.js';

export type WorkflowProfileLifecycle = 'enabled' | 'disabled' | 'superseded';

export interface WorkflowProfileInstructionArtifact {
  readonly id: string;
  readonly version: string;
  readonly digest?: `sha256:${string}`;
}

export const WORKFLOW_PROFILE_SYSTEM_PROMPT_MAX_LENGTH = 32_000;
export const WORKFLOW_PROFILE_AGENT_IDENTIFIER_MAX_LENGTH = 512;

export interface WorkflowProfileModelSelection {
  readonly provider: string;
  readonly model: string;
  readonly [key: string]: unknown;
}

export interface WorkflowProfileAgentSettings {
  readonly systemPrompt: string;
  readonly modelChain: readonly WorkflowProfileModelSelection[];
  readonly [key: string]: unknown;
}

export interface WorkflowAgentRuntimeConfiguration {
  readonly profileId: string;
  readonly declarationVersion: number;
  readonly roleId: string;
  readonly agentSettings: WorkflowProfileAgentSettings;
  readonly apiKey?: string;
}

export interface ResolveWorkflowAgentRuntimeRequest {
  readonly profileId: string;
  readonly declarationVersion: number;
  readonly roleId: string;
  readonly apiKey?: string;
}

export interface WorkflowAgentRuntimeSummary {
  readonly profileId: string;
  readonly declarationVersion: number;
  readonly roleId: string;
  readonly providerId: string;
  readonly modelId: string;
  readonly apiKeyConfigured: boolean;
}

/** Immutable, domain-neutral policy metadata for one external execution role. */
export interface WorkflowProfileDeclaration {
  readonly profileId: string;
  readonly declarationVersion: number;
  readonly descriptorDigest: `sha256:${string}`;
  readonly roleId: string;
  readonly capabilityIds: readonly string[];
  readonly allowedToolOperationIds: readonly string[];
  readonly instructionArtifact?: WorkflowProfileInstructionArtifact;
  readonly agentSettings: WorkflowProfileAgentSettings;
  readonly runnerConstraints: Readonly<Record<string, unknown>>;
  readonly filesystemPosture: string;
  readonly networkPosture: string;
  readonly outputContractId: string;
  readonly moduleId: string;
  readonly moduleVersion: string;
  readonly sourceAuthority: string;
  readonly sourceIdempotencyKey: string;
  readonly lifecycle: WorkflowProfileLifecycle;
  readonly supersedesVersion?: number;
  readonly createdAt: string;
  readonly disabledAt?: string;
}

export interface DeclareWorkflowProfileRequest {
  readonly profileId: string;
  readonly declarationVersion: number;
  readonly roleId: string;
  readonly capabilityIds: readonly string[];
  readonly allowedToolOperationIds?: readonly string[];
  readonly instructionArtifact?: WorkflowProfileInstructionArtifact;
  readonly agentSettings: WorkflowProfileAgentSettings;
  readonly runnerConstraints: Readonly<Record<string, unknown>>;
  readonly filesystemPosture: string;
  readonly networkPosture: string;
  readonly outputContractId: string;
  readonly moduleId: string;
  readonly moduleVersion: string;
  readonly sourceAuthority: string;
  readonly sourceIdempotencyKey: string;
  readonly lifecycle?: WorkflowProfileLifecycle;
  readonly supersedesVersion?: number;
}

export interface WorkflowProfileReceipt {
  readonly status: 'created' | 'unchanged';
  readonly profile: WorkflowProfileDeclaration;
}

export interface WorkflowProfileLifecycleRequest {
  readonly profileId: string;
  readonly declarationVersion: number;
  readonly sourceAuthority: string;
  readonly sourceIdempotencyKey: string;
}

export interface WorkflowProfileRepository {
  declare(request: DeclareWorkflowProfileRequest & { readonly descriptorDigest: `sha256:${string}` }): Promise<WorkflowProfileReceipt>;
  getExact(profileId: string, declarationVersion: number): Promise<WorkflowProfileDeclaration | null>;
  getEnabled(profileId: string): Promise<WorkflowProfileDeclaration | null>;
  disable(request: WorkflowProfileLifecycleRequest): Promise<WorkflowProfileDeclaration>;
}

export interface WorkflowProfileFacade {
  declare(request: DeclareWorkflowProfileRequest): Promise<WorkflowProfileReceipt>;
  getExact(profileId: string, declarationVersion: number): Promise<WorkflowProfileDeclaration | null>;
  getEnabled(profileId: string): Promise<WorkflowProfileDeclaration | null>;
  disable(request: WorkflowProfileLifecycleRequest): Promise<WorkflowProfileDeclaration>;
}

export type WorkflowWorkerRegistrationLifecycle = 'active' | 'expired' | 'revoked' | 'replaced';
export interface WorkflowWorkerProfileReference { readonly profileId: string; readonly declarationVersion: number; }
export interface WorkflowWorkerRegistration {
  readonly workerInstance: string;
  readonly registrationGeneration: number;
  readonly registrationDigest: `sha256:${string}`;
  readonly profileReferences: readonly WorkflowWorkerProfileReference[];
  readonly grantedCapabilityIds: readonly string[];
  readonly grantDigest: `sha256:${string}`;
  readonly safeMetadata: Readonly<Record<string, unknown>>;
  readonly sourceAuthority: string;
  readonly sourceIdempotencyKey: string;
  readonly lifecycle: WorkflowWorkerRegistrationLifecycle;
  readonly registeredAt: string;
  readonly lastSeenAt: string;
  readonly expiresAt: string;
  readonly revokedAt?: string;
}
export interface RegisterWorkflowWorkerRequest {
  readonly workerInstance: string;
  readonly registrationGeneration?: number;
  readonly profileReferences: readonly WorkflowWorkerProfileReference[];
  readonly grantedCapabilityIds: readonly string[];
  readonly safeMetadata?: Readonly<Record<string, unknown>>;
  readonly sourceAuthority: string;
  readonly sourceIdempotencyKey: string;
  readonly expiresInMs: number;
  readonly replaceActive?: boolean;
}
export interface RenewWorkflowWorkerRequest {
  readonly workerInstance: string;
  readonly registrationGeneration: number;
  readonly sourceAuthority: string;
  readonly sourceIdempotencyKey: string;
  readonly expiresInMs: number;
}
export interface RevokeWorkflowWorkerRequest {
  readonly workerInstance: string;
  readonly registrationGeneration: number;
  readonly sourceAuthority: string;
  readonly sourceIdempotencyKey: string;
}
export interface WorkflowWorkerRegistrationFacade {
  register(request: RegisterWorkflowWorkerRequest): Promise<{ readonly status: 'created' | 'unchanged'; readonly registration: WorkflowWorkerRegistration }>;
  renew(request: RenewWorkflowWorkerRequest): Promise<WorkflowWorkerRegistration>;
  revoke(request: RevokeWorkflowWorkerRequest): Promise<WorkflowWorkerRegistration>;
  getActive(workerInstance: string): Promise<WorkflowWorkerRegistration | null>;
  reapExpired(): Promise<readonly string[]>;
}

/** A domain-neutral, immutable record version selected for Workflow coordination. */
export interface WorkflowTarget {
  readonly providerId: string;
  readonly providerVersion: string;
  readonly target: QualifiedRecordVersionRef;
  /** Digest supplied by the domain provider for the exact target content it resolved. */
  readonly versionDigest: `sha256:${string}`;
  /** Optional until P8-05; capability-aware claim paths require this exact opaque requirement. */
  readonly executionRequirement?: WorkflowExecutionRequirement;
}

export interface WorkflowExecutionRequirement {
  readonly requirementVersion: string;
  readonly requirementDigest: `sha256:${string}`;
  readonly profileId: string;
  readonly profileDeclarationVersion: number;
  readonly requiredCapabilityIds: readonly string[];
  readonly providerId: string;
  readonly providerVersion: string;
}

/** Exact immutable record data resolved by core before a domain provider receives it. */
export interface WorkflowTargetRecord {
  readonly ref: QualifiedRecordVersionRef;
  readonly logicalType: string;
  readonly title?: string;
  readonly payload?: Readonly<Record<string, unknown>>;
  /** Immutable non-secret record metadata required by trusted provider policy. */
  readonly metadata?: Readonly<Record<string, unknown>>;
}

/** Generic exact incoming relationship metadata exposed to trusted read-only providers. */
export interface WorkflowIncomingRelationship {
  readonly predicate: string;
  readonly ref: QualifiedRecordVersionRef;
}

/** Core-owned read-only exact-record boundary used only for generic provider resolution. */
export interface WorkflowTargetRecordReader {
  getExact(ref: QualifiedRecordVersionRef): Promise<WorkflowTargetRecord | null>;
  /** Optional generic relationship read; unavailable providers must fail closed. */
  listIncoming?(ref: QualifiedRecordVersionRef): Promise<readonly WorkflowIncomingRelationship[]>;
}

/** A trusted module supplies domain semantics through this generic, read-only seam. */
export interface WorkflowTargetProvider {
  readonly providerId: string;
  readonly version: string;
  resolveTarget(record: WorkflowTargetRecord): Promise<WorkflowTarget | null>;
}

export interface RegisterWorkflowTargetRequest {
  readonly providerId: string;
  readonly target: QualifiedRecordVersionRef;
  /** Opaque caller retry identity, scoped to one provider. */
  readonly sourceIdempotencyKey: string;
}

export interface WorkflowTargetRegistration extends WorkflowTarget {
  readonly sourceIdempotencyKey: string;
  readonly registeredAt: string;
}

export interface WorkflowTargetRegistrationReceipt {
  readonly status: 'created' | 'unchanged';
  readonly registration: WorkflowTargetRegistration;
}

/** Public generic façade. It exposes target DTOs, never a provider repository or transaction. */
export interface WorkflowTargetFacade {
  register(request: RegisterWorkflowTargetRequest): Promise<WorkflowTargetRegistrationReceipt>;
  get(providerId: string, target: QualifiedRecordVersionRef): Promise<WorkflowTargetRegistration | null>;
}

/** Internal core persistence port; domain modules never receive it. */
export interface WorkflowTargetRegistrationRepository {
  register(target: WorkflowTarget, sourceIdempotencyKey: string): Promise<WorkflowTargetRegistrationReceipt>;
  registerInTransaction?(tx: { query<T = unknown>(sql: string, params?: unknown[]): Promise<T[]> }, target: WorkflowTarget, sourceIdempotencyKey: string): Promise<WorkflowTargetRegistrationReceipt>;
  get(providerId: string, target: QualifiedRecordVersionRef): Promise<WorkflowTargetRegistration | null>;
  list(): Promise<readonly WorkflowTargetRegistration[]>;
}

/** Ordered, domain-owned explanation for one exact readiness evaluation. */
export interface WorkflowReadinessReason {
  readonly code: string;
  readonly refs: readonly QualifiedRecordVersionRef[];
}

/** Attributed inference may inform a domain decision but never grants Workflow authority. */
export interface WorkflowReadinessInference {
  readonly producer: string;
  readonly profileVersion: string;
  readonly inputDigest: `sha256:${string}`;
  readonly uncertainty: string;
  readonly disposition: string;
}

/**
 * Readiness outcome of one target. Only `auto-dispatch` is acted on by the runtime: it queues the
 * target for dispatch. Every other outcome is a non-empty name declared by the module that owns
 * the readiness policy; the runtime stores it and does not queue the target.
 */
export type WorkflowReadinessOutcome = 'auto-dispatch' | (string & NonNullable<unknown>);

/** Domain readiness result over one immutable Workflow target; it is not a queue entry or lease. */
export interface WorkflowReadinessDecision {
  readonly target: WorkflowTarget;
  readonly outcome: WorkflowReadinessOutcome;
  readonly inputDigest: `sha256:${string}`;
  readonly policy: { readonly id: string; readonly version: string };
  readonly evaluator: { readonly id: string; readonly version: string };
  readonly reasons: readonly WorkflowReadinessReason[];
  readonly inference?: readonly WorkflowReadinessInference[];
  readonly schedulingHint?: { readonly priority: number; readonly tieBreaker: string };
  readonly executionRequirement?: WorkflowExecutionRequirement;
}

/** Generic mutation/change signal whose durable projection is deferred to P6-05. */
export interface WorkflowDirtyTargetNotification {
  readonly changedRefs: readonly QualifiedRecordVersionRef[];
  readonly reasonCode: string;
}

/** Trusted module semantics for readiness and dependency invalidation of its own targets. */
export interface WorkflowReadinessProvider {
  readonly providerId: string;
  readonly version: string;
  /** `records` resolves immutable exact inputs only; it never exposes current pointers, storage, or a transaction. */
  evaluateReadiness(target: WorkflowTarget, records: WorkflowTargetRecordReader): Promise<WorkflowReadinessDecision>;
  findDirtyTargets(notification: WorkflowDirtyTargetNotification): Promise<readonly QualifiedRecordVersionRef[]>;
}

/** Public generic evaluator façade. It returns DTOs only and has no persistence capability. */
export interface WorkflowReadinessFacade {
  evaluate(target: WorkflowTarget): Promise<WorkflowReadinessDecision>;
  findDirtyTargets(providerId: string, notification: WorkflowDirtyTargetNotification): Promise<readonly QualifiedRecordVersionRef[]>;
}

/** Durable generic invalidation signal for one registered exact target. */
export interface WorkflowDirtyTarget {
  readonly target: WorkflowTarget;
  readonly reasonCode: string;
  readonly changedRefs: readonly QualifiedRecordVersionRef[];
  readonly markedAt: string;
}

/** Immutable persisted readiness decision over one exact target and input digest. */
export interface WorkflowReadinessProjection extends WorkflowReadinessDecision {
  readonly projectionId: string;
  readonly projectedAt: string;
}

/** Durable dispatchable frontier entry. It grants no claim, lease, or worker capability. */
export interface WorkflowQueueEntry {
  readonly projection: WorkflowReadinessProjection;
  readonly orderKey: readonly [number, string];
  readonly queuedAt: string;
}

/** Core-internal durable projection storage; trusted modules never receive this repository. */
export interface WorkflowProjectionRepository {
  markDirty(target: WorkflowTarget, notification: WorkflowDirtyTargetNotification): Promise<WorkflowDirtyTarget>;
  clearDirty(target: WorkflowTarget): Promise<void>;
  storeProjection(decision: WorkflowReadinessDecision): Promise<{ readonly status: 'created' | 'unchanged'; readonly projection: WorkflowReadinessProjection }>;
  enqueue(projection: WorkflowReadinessProjection): Promise<WorkflowQueueEntry>;
  removeQueueEntry(target: WorkflowTarget): Promise<void>;
  listQueue(): Promise<readonly WorkflowQueueEntry[]>;
  reconcile(decision: WorkflowReadinessDecision): Promise<{ readonly projection: WorkflowReadinessProjection; readonly queueEntry?: WorkflowQueueEntry }>;
  reconcileInTransaction?(tx: { query<T = unknown>(sql: string, params?: unknown[]): Promise<T[]> }, decision: WorkflowReadinessDecision): Promise<{ readonly projection: WorkflowReadinessProjection; readonly queueEntry?: WorkflowQueueEntry }>;
}

export interface WorkflowConditionSatisfiedRequest {
  readonly providerId: string;
  readonly target: QualifiedRecordVersionRef;
  readonly condition: WorkflowConditionReference;
  readonly reasonCode: string;
  readonly changedRefs: readonly QualifiedRecordVersionRef[];
  readonly sourceAuthority: string;
  readonly sourceIdempotencyKey: string;
}
export interface WorkflowConditionNotificationReceipt {
  readonly status: 'created' | 'unchanged';
  readonly providerId: string;
  readonly target: QualifiedRecordVersionRef;
  readonly condition: WorkflowConditionReference;
  readonly affectedTargets: readonly QualifiedRecordVersionRef[];
  readonly requestDigest: `sha256:${string}`;
  readonly recordedAt: string;
}
export interface WorkflowConditionNotificationRepository {
  record(request: WorkflowConditionSatisfiedRequest & { readonly requestDigest: `sha256:${string}`; readonly affectedTargets: readonly QualifiedRecordVersionRef[] }): Promise<WorkflowConditionNotificationReceipt>;
}

export interface ReconcileWorkflowBatchRequest { readonly maxTargets: number; readonly batchKey: string; readonly targetRefs?: readonly QualifiedRecordVersionRef[]; }
export type WorkflowReconcileItem = { readonly target: string; readonly status: 'queued' | 'not-ready' | 'unchanged' | 'failed'; readonly outcome?: WorkflowReadinessOutcome; readonly reasonCodes?: readonly string[]; };
export interface WorkflowReconcileBatchReceipt { readonly batchKey: string; readonly requestedMaxTargets: number; readonly processedTargets: number; readonly items: readonly WorkflowReconcileItem[]; }
export interface WorkflowReconciliationFacade { reconcileBatch(request: ReconcileWorkflowBatchRequest): Promise<WorkflowReconcileBatchReceipt>; acceptConditionSatisfied(request: WorkflowConditionSatisfiedRequest): Promise<WorkflowConditionNotificationReceipt>; }

/** Opaque, runner-held authority for one active generic Workflow attempt. */
export interface WorkflowLeaseCapability {
  readonly attemptId: string;
  readonly leaseId: string;
  readonly claimToken: string;
  readonly workerInstance: string;
  readonly expiresAt: string;
}

export type WorkflowAttemptState = 'leased' | 'waiting-for-condition' | 'completed' | 'failed' | 'released' | 'expired' | 'cancelled' | 'executed-not-recorded';

/** Immutable operational attempt history; it is not a domain record or Phase 02 receipt. */
export interface WorkflowAttempt {
  readonly attemptId: string;
  readonly queueEntry: WorkflowQueueEntry;
  readonly workerInstance: string;
  readonly sourceIdempotencyKey: string;
  readonly state: WorkflowAttemptState;
  readonly claimedAt: string;
  readonly finishedAt?: string;
}

export interface WorkflowClaimRequest {
  readonly workerInstance: string;
  readonly sourceIdempotencyKey: string;
  readonly leaseDurationMs: number;
  /** P8-05 exact worker registration generation used for capability-aware claims. */
  readonly registrationGeneration: number;
}

/** Pre-P8-05 fixture compatibility only; it is not a runner claim authority. */
export type WorkflowLegacyClaimRequest = Omit<WorkflowClaimRequest, 'registrationGeneration'>;

export interface WorkflowClaimReceipt {
  readonly status: 'created' | 'unchanged';
  readonly attempt: WorkflowAttempt;
  readonly capability: WorkflowLeaseCapability;
}

export interface WorkflowAttemptOperationRequest {
  readonly capability: WorkflowLeaseCapability;
  readonly sourceIdempotencyKey: string;
}

export type WorkflowWaitState = 'waiting' | 'satisfied' | 'cancelled' | 'expired';
export interface WorkflowConditionReference { readonly conditionId: string; readonly conditionVersion: string; readonly conditionDigest: `sha256:${string}`; }
export interface WorkflowWait {
  readonly waitId: string;
  readonly attemptId: string;
  readonly condition: WorkflowConditionReference;
  readonly reasonCode: string;
  readonly correlationId: string;
  readonly sourceAuthority: string;
  readonly sourceIdempotencyKey: string;
  readonly requestDigest: `sha256:${string}`;
  readonly state: WorkflowWaitState;
  readonly requestedAt: string;
  readonly enteredAt: string;
  readonly expiresAt?: string;
  readonly resolvedAt?: string;
  readonly cancelledAt?: string;
}
export interface EnterWorkflowWaitRequest {
  readonly capability: WorkflowLeaseCapability;
  readonly condition: WorkflowConditionReference;
  readonly reasonCode: string;
  readonly correlationId: string;
  readonly sourceAuthority: string;
  readonly sourceIdempotencyKey: string;
  readonly expiresInMs?: number;
}
export interface SatisfyWorkflowWaitRequest {
  readonly waitId: string;
  readonly attemptId: string;
  readonly condition: WorkflowConditionReference;
  readonly sourceAuthority: string;
  readonly sourceIdempotencyKey: string;
  /** Defaults to true for ordinary same-target resumption; successor workflows set false before separately reconciling a new target. */
  readonly resumeAttempt?: boolean;
}
export interface CancelWorkflowWaitRequest {
  readonly waitId: string;
  readonly attemptId: string;
  readonly sourceAuthority: string;
  readonly sourceIdempotencyKey: string;
}
export interface WorkflowWaitFacade {
  enterWait(request: EnterWorkflowWaitRequest): Promise<{ readonly status: 'created' | 'unchanged'; readonly wait: WorkflowWait }>;
  satisfy(request: SatisfyWorkflowWaitRequest): Promise<WorkflowWait>;
  cancel(request: CancelWorkflowWaitRequest): Promise<WorkflowWait>;
  get(waitId: string): Promise<WorkflowWait | null>;
  reapExpired(): Promise<readonly string[]>;
}

/**
 * Result of the readiness revalidation a claim runs for a queued entry: `true` when the entry is still ready, otherwise
 * the current readiness decision, which the claim stores in place of the queued projection before it goes on to the next entry.
 */
export type WorkflowClaimRevalidation = true | { readonly ready: false; readonly decision: WorkflowReadinessDecision };

/** Core-internal operational store; no module or agent receives this repository. */
export interface WorkflowAttemptRepository {
  /** Claims the first queued entry that is still ready, taking each entry found no longer ready out of the queue; a bounded number of entries is examined per claim. */
  claimNext(request: WorkflowClaimRequest, revalidate: (entry: WorkflowQueueEntry) => Promise<WorkflowClaimRevalidation>): Promise<WorkflowClaimReceipt | null>;
  /** Explicitly isolated compatibility path for pre-P8-05 generic lease fixtures. */
  claimNextLegacy(request: WorkflowLegacyClaimRequest, revalidate: (entry: WorkflowQueueEntry) => Promise<WorkflowClaimRevalidation>): Promise<WorkflowClaimReceipt | null>;
  heartbeat(request: WorkflowAttemptOperationRequest & { readonly leaseDurationMs: number }): Promise<WorkflowLeaseCapability>;
  complete(request: WorkflowAttemptOperationRequest): Promise<WorkflowAttempt>;
  fail(request: WorkflowAttemptOperationRequest): Promise<WorkflowAttempt>;
  release(request: WorkflowAttemptOperationRequest): Promise<WorkflowAttempt>;
  markExecutedNotRecorded(request: WorkflowAttemptOperationRequest): Promise<WorkflowAttempt>;
  reapExpired(): Promise<readonly string[]>;
  getAttempt(attemptId: string): Promise<WorkflowAttempt | null>;
}

/** Exact source material selected by a trusted domain provider before generic rendering. */
export interface WorkflowContextSection {
  readonly sectionId: string;
  readonly order: number;
  readonly required: boolean;
  readonly content: string;
  readonly sourceRefs: readonly QualifiedRecordVersionRef[];
}

export interface WorkflowContextOmission {
  readonly sectionId: string;
  readonly reasonCode: string;
}

export interface WorkflowContextRedaction {
  readonly sectionId: string;
  readonly reasonCode: string;
}

export type WorkflowContextCompilationStatus = 'compiled' | 'blocked' | 'stale' | 'unverifiable';

/** Domain-selected exact material; this DTO neither exposes storage nor performs rendering. */
export interface WorkflowContextCompilation {
  readonly status: WorkflowContextCompilationStatus;
  readonly target: WorkflowTarget;
  readonly packageRef: QualifiedRecordVersionRef;
  readonly policyRef: QualifiedRecordVersionRef;
  readonly inputRefs: readonly QualifiedRecordVersionRef[];
  readonly inputDigest: `sha256:${string}`;
  readonly selectionWatermark: string;
  readonly compiler: { readonly id: string; readonly version: string };
  readonly sections: readonly WorkflowContextSection[];
  readonly omissions: readonly WorkflowContextOmission[];
  readonly inference: readonly WorkflowReadinessInference[];
}

/** Trusted module contribution for one target provider; it receives exact records only. */
export interface WorkflowContextProvider {
  readonly providerId: string;
  readonly version: string;
  compileContext(target: WorkflowTarget, records: WorkflowTargetRecordReader): Promise<WorkflowContextCompilation>;
}

/** The caller receives rendered content transiently; durable bundles retain only this safe receipt. */
export interface WorkflowContextBundle {
  readonly bundleId: string;
  readonly attemptId: string;
  readonly leaseId: string;
  readonly target: WorkflowTarget;
  readonly packageRef: QualifiedRecordVersionRef;
  readonly policyRef: QualifiedRecordVersionRef;
  readonly inputRefs: readonly QualifiedRecordVersionRef[];
  readonly inputDigest: `sha256:${string}`;
  readonly selectionWatermark: string;
  readonly compiler: { readonly id: string; readonly version: string };
  readonly omissions: readonly WorkflowContextOmission[];
  readonly redactions: readonly WorkflowContextRedaction[];
  readonly inference: readonly WorkflowReadinessInference[];
  readonly renderedPromptDigest: `sha256:${string}`;
  readonly createdAt: string;
}

export interface CompileWorkflowContextRequest {
  readonly capability: WorkflowLeaseCapability;
}

export interface CompileWorkflowContextReceipt {
  readonly status: WorkflowContextCompilationStatus;
  readonly bundle?: WorkflowContextBundle;
  /** Transient redacted rendering; it is intentionally never persisted. */
  readonly rendered?: string;
  readonly omissions: readonly WorkflowContextOmission[];
  readonly redactions: readonly WorkflowContextRedaction[];
}

/** Core-internal store verifies active token-fenced lease state before and after compilation. */
export interface WorkflowContextBundleRepository {
  getActiveAttempt(capability: WorkflowLeaseCapability): Promise<WorkflowAttempt>;
  store(bundle: Omit<WorkflowContextBundle, 'bundleId' | 'createdAt'>, capability: WorkflowLeaseCapability): Promise<WorkflowContextBundle>;
  get(attemptId: string): Promise<WorkflowContextBundle | null>;
}

export type WorkflowCandidateState = 'candidate-complete' | 'executed-not-recorded' | 'repair-required';
export interface WorkflowObservedReceipt { readonly kind: 'candidate' | 'snapshot' | 'run' | 'result'; readonly logicalId: string; readonly recordId: string; }
export interface WorkflowCandidateReceipt { readonly attemptId: string; readonly candidateSequence: number; readonly state: WorkflowCandidateState; readonly receipts: readonly WorkflowObservedReceipt[]; readonly repairCount: number; readonly repairBudget: number; readonly feedback?: string; }
export interface RecordWorkflowCandidateRequest { readonly capability: WorkflowLeaseCapability; readonly sourceIdempotencyKey: string; readonly candidateSequence: number; readonly receipts: readonly WorkflowObservedReceipt[]; readonly repairBudget: number; readonly feedback?: string; }
export interface WorkflowCandidateRepository { record(request: RecordWorkflowCandidateRequest): Promise<WorkflowCandidateReceipt>; get(attemptId: string, candidateSequence: number): Promise<WorkflowCandidateReceipt | null>; }
/** Public generic candidate-observation façade; domain modules never receive its storage port. */
export interface WorkflowCandidateFacade { record(request: RecordWorkflowCandidateRequest): Promise<WorkflowCandidateReceipt>; get(attemptId: string, candidateSequence: number): Promise<WorkflowCandidateReceipt | null>; }
