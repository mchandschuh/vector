import { createHash } from 'node:crypto';
import type { StorageProvider, StorageProviderTx } from '../contracts/StorageProvider.js';
import type { QualifiedRecordVersionRef } from '../relationships/references.js';
import type { GraphChange, GraphChangeJournalReader } from '../journal/GraphChangeJournal.js';
import type { AgentWorkDefinitionDescriptor } from './contracts.js';
import type { AgentWorkActivationRepository, AgentWorkCursor, AdvanceAgentWorkCursorRequest } from './activation.js';
import type { WorkflowReadinessProvider, WorkflowReadinessDecision, WorkflowTarget, WorkflowTargetProvider, WorkflowTargetRecord, WorkflowTargetRecordReader } from '../workflow/contracts.js';
import type { WorkflowTargetProviderRegistry } from '../workflow/WorkflowTargetProviderRegistry.js';
import type { WorkflowReadinessProviderRegistry } from '../workflow/WorkflowReadinessProviderRegistry.js';
import type { WorkflowTargetRegistrationRepository } from '../workflow/contracts.js';
import type { WorkflowProjectionRepository } from '../workflow/contracts.js';
import { WorkflowCapabilityUnavailableError, WorkflowTargetContractError } from '../workflow/errors.js';

export interface AgentWorkDiscoveryTargetIntent {
  readonly source: QualifiedRecordVersionRef;
  readonly target: WorkflowTarget;
  readonly changedRefs: readonly QualifiedRecordVersionRef[];
  readonly sourceIdempotencyKey: string;
}

export interface AgentWorkDiscoveryBatchPlan {
  readonly namespace: string;
  readonly definition: AgentWorkDefinitionDescriptor;
  readonly activationGeneration: number;
  readonly expectedPriorHighWaterMark: bigint;
  readonly afterSequence: bigint;
  readonly throughSequence: bigint;
  readonly changes: readonly GraphChange[];
  readonly targets: readonly AgentWorkDiscoveryTargetIntent[];
  readonly discoveryDigest: `sha256:${string}`;
}

export interface AgentWorkDiscoveryBatchReceipt {
  readonly namespace: string;
  readonly definitionId: string;
  readonly activationGeneration: number;
  readonly afterSequence: bigint;
  readonly throughSequence: bigint;
  readonly discoveryDigest: `sha256:${string}`;
  readonly targetCount: number;
  readonly queuedCount: number;
  readonly outcomes: readonly { readonly target: QualifiedRecordVersionRef; readonly outcome: WorkflowReadinessDecision['outcome']; readonly queued: boolean }[];
  readonly committedAt: string;
}

export interface AgentWorkDiscoveryPlannerInput {
  readonly namespace: string;
  readonly definition: AgentWorkDefinitionDescriptor;
  readonly activationGeneration: number;
  readonly expectedPriorHighWaterMark: bigint;
  readonly limit: number;
  readonly discover: (changes: readonly GraphChange[], records: WorkflowTargetRecordReader) => Promise<readonly AgentWorkDiscoveryTargetIntent[]>;
}

export class PostgresAgentWorkTransactionRecordReader implements WorkflowTargetRecordReader {
  constructor(private readonly tx: StorageProviderTx) {}

  async getExact(ref: QualifiedRecordVersionRef): Promise<WorkflowTargetRecord | null> {
    const rows = await this.tx.query<RecordRow>(`SELECT record_id, logical_id, namespace, logical_type, title, payload, metadata FROM record_versions WHERE namespace = $1 AND logical_id = $2 AND record_id = $3 AND version = $4 FOR SHARE`, [ref.namespace, ref.logicalId, ref.recordId, ref.version]);
    const row = rows[0];
    return row ? Object.freeze({ ref: Object.freeze({ ...ref }), logicalType: row.logical_type, ...(row.title ? { title: row.title } : {}), ...(row.payload ? { payload: Object.freeze(row.payload) } : {}), metadata: Object.freeze(row.metadata ?? {}) }) : null;
  }

  async listIncoming(ref: QualifiedRecordVersionRef): Promise<readonly { readonly predicate: string; readonly ref: QualifiedRecordVersionRef }[]> {
    const rows = await this.tx.query<RelationshipRow>(`SELECT r.relationship_type, rv.namespace, rv.logical_id, rv.record_id, rv.version FROM relationships r JOIN record_versions rv ON rv.record_id = r.from_ref_id WHERE r.namespace = $1 AND r.to_ref_id = $2 ORDER BY r.relationship_type, rv.logical_id, rv.record_id, rv.version FOR SHARE`, [ref.namespace, ref.recordId]);
    return Object.freeze(rows.map((row) => Object.freeze({ predicate: row.relationship_type, ref: Object.freeze({ namespace: row.namespace, logicalId: row.logical_id, recordId: row.record_id, version: row.version }) })));
  }
}

export class AgentWorkDiscoveryPlanner {
  constructor(private readonly journal: GraphChangeJournalReader, private readonly records: WorkflowTargetRecordReader) {}

  async plan(input: AgentWorkDiscoveryPlannerInput): Promise<AgentWorkDiscoveryBatchPlan> {
    if (!Number.isInteger(input.limit) || input.limit < 1 || input.limit > 1000) throw new AgentWorkBatchContractError('AGENT_WORK_DISCOVERY_LIMIT_INVALID');
    const result = await this.journal.readContiguous({ namespace: input.namespace, afterSequence: input.expectedPriorHighWaterMark, limit: input.limit });
    const targets = await input.discover(result.rows, this.records);
    validatePlan({ ...input, afterSequence: result.afterSequence, throughSequence: result.throughSequence, changes: result.rows, targets, discoveryDigest: digest({ changes: result.rows, targets }) });
    return Object.freeze({ ...input, afterSequence: result.afterSequence, throughSequence: result.throughSequence, changes: Object.freeze([...result.rows]), targets: Object.freeze([...targets]), discoveryDigest: digest({ changes: result.rows, targets }) });
  }
}

export class AgentWorkBatchContractError extends Error {
  readonly code = 'AGENT_WORK_BATCH_CONTRACT_INVALID';
  constructor(readonly reasonCode: string) { super(reasonCode); this.name = 'AgentWorkBatchContractError'; }
}

export class AgentWorkBatchCoordinator {
  constructor(
    private readonly storage: Pick<StorageProvider, 'withTransaction'>,
    private readonly activations: AgentWorkActivationRepository & { readCursorInTransaction(tx: StorageProviderTx, namespace: string, definitionId: string, generation: number): Promise<AgentWorkCursor | null>; advanceCursorInTransaction(tx: StorageProviderTx, request: AdvanceAgentWorkCursorRequest): Promise<AgentWorkCursor> },
    private readonly targetProviders: WorkflowTargetProviderRegistry,
    private readonly readinessProviders: WorkflowReadinessProviderRegistry,
    private readonly registrations: WorkflowTargetRegistrationRepository & { registerInTransaction(tx: StorageProviderTx, target: WorkflowTarget, sourceIdempotencyKey: string): Promise<unknown> },
    private readonly projections: WorkflowProjectionRepository & { reconcileInTransaction(tx: StorageProviderTx, decision: WorkflowReadinessDecision): Promise<{ readonly projection: { readonly projectionId: string }; readonly queueEntry?: unknown }> },
    private readonly now: () => string = () => new Date().toISOString(),
  ) {}

  async commitBatch(plan: AgentWorkDiscoveryBatchPlan): Promise<AgentWorkDiscoveryBatchReceipt> {
    validatePlan(plan);
    return this.storage.withTransaction(async (tx) => {
      const existing = await tx.query<ReceiptRow>('SELECT * FROM agent_work_discovery_batch_receipts WHERE namespace = $1 AND definition_id = $2 AND activation_generation = $3 AND after_sequence = $4 AND through_sequence = $5 AND discovery_digest = $6', [plan.namespace, plan.definition.definitionId, plan.activationGeneration, plan.afterSequence.toString(), plan.throughSequence.toString(), plan.discoveryDigest]);
      if (existing[0]) return toReceipt(existing[0]);
      const cursor = await this.activations.readCursorInTransaction(tx, plan.namespace, plan.definition.definitionId, plan.activationGeneration);
      if (!cursor || cursor.state !== 'active' || cursor.committedHighWaterMark !== plan.expectedPriorHighWaterMark) throw new AgentWorkBatchContractError('AGENT_WORK_CURSOR_PRECONDITION_FAILED');
      const records = new PostgresAgentWorkTransactionRecordReader(tx);
      const outcomes: { target: QualifiedRecordVersionRef; outcome: WorkflowReadinessDecision['outcome']; queued: boolean }[] = [];
      for (const intent of plan.targets) {
        const provider = resolveTargetProvider(this.targetProviders, intent.target.providerId, intent.target.providerVersion);
        if (provider.providerId !== intent.target.providerId || provider.version !== intent.target.providerVersion) throw new WorkflowCapabilityUnavailableError('WORKFLOW_TARGET_PROVIDER_VERSION_UNAVAILABLE');
        const source = await records.getExact(intent.source);
        if (!source) throw new WorkflowCapabilityUnavailableError('WORKFLOW_TARGET_UNRESOLVABLE');
        const checkedTarget = await provider.resolveTarget(source);
        if (!checkedTarget || !sameTarget(checkedTarget, intent.target)) throw new WorkflowTargetContractError('WORKFLOW_TARGET_IDENTITY_MISMATCH', 'Discovery target changed before the atomic commit.');
        await this.registrations.registerInTransaction(tx, intent.target, intent.sourceIdempotencyKey);
        const readiness = resolveReadinessProvider(this.readinessProviders, intent.target.providerId, intent.target.providerVersion);
        const decision = await readiness.evaluateReadiness(intent.target, records);
        if (!sameTarget(decision.target, intent.target)) throw new WorkflowTargetContractError('WORKFLOW_READINESS_TARGET_IDENTITY_MISMATCH', 'Readiness changed the exact target identity.');
        const committed = await this.projections.reconcileInTransaction(tx, decision);
        outcomes.push(Object.freeze({ target: Object.freeze({ ...intent.target.target }), outcome: decision.outcome, queued: committed.queueEntry !== undefined }));
      }
      const advanced = await this.activations.advanceCursorInTransaction(tx, { namespace: plan.namespace, definitionId: plan.definition.definitionId, activationGeneration: plan.activationGeneration, expectedCommittedHighWaterMark: plan.expectedPriorHighWaterMark, throughSequence: plan.throughSequence, now: this.now() });
      const receiptRows = await tx.query<ReceiptRow>(`INSERT INTO agent_work_discovery_batch_receipts (namespace, definition_id, activation_generation, after_sequence, through_sequence, discovery_digest, target_count, queued_count, outcomes, committed_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10) RETURNING *`, [plan.namespace, plan.definition.definitionId, plan.activationGeneration, plan.afterSequence.toString(), advanced.committedHighWaterMark.toString(), plan.discoveryDigest, outcomes.length, outcomes.filter((item) => item.queued).length, JSON.stringify(outcomes), this.now()]);
      return toReceipt(receiptRows[0]);
    });
  }
}

interface RecordRow { record_id: string; logical_id: string; namespace: string; logical_type: string; title: string | null; payload: Record<string, unknown> | null; metadata: Record<string, unknown> | null }
interface RelationshipRow { relationship_type: string; namespace: string; logical_id: string; record_id: string; version: number }
interface ReceiptRow { namespace: string; definition_id: string; activation_generation: number; after_sequence: string; through_sequence: string; discovery_digest: `sha256:${string}`; target_count: number; queued_count: number; outcomes: AgentWorkDiscoveryBatchReceipt['outcomes']; committed_at: string }
function resolveTargetProvider(registry: WorkflowTargetProviderRegistry, id: string, version: string): WorkflowTargetProvider { return registry.resolve(id, version); }
function resolveReadinessProvider(registry: WorkflowReadinessProviderRegistry, id: string, version: string): WorkflowReadinessProvider { return registry.resolve(id, version); }
function sameRef(left: QualifiedRecordVersionRef, right: QualifiedRecordVersionRef): boolean { return left.namespace === right.namespace && left.logicalId === right.logicalId && left.recordId === right.recordId && left.version === right.version; }
function sameTarget(left: WorkflowTarget, right: WorkflowTarget): boolean { return left.providerId === right.providerId && left.providerVersion === right.providerVersion && left.versionDigest === right.versionDigest && sameRef(left.target, right.target) && left.repositoryScope.branch === right.repositoryScope.branch && sameRef(left.repositoryScope.repository, right.repositoryScope.repository); }
function validatePlan(plan: AgentWorkDiscoveryBatchPlan): void { if (!plan.namespace.trim() || !plan.definition.definitionId.trim() || !Number.isSafeInteger(plan.activationGeneration) || plan.activationGeneration < 1 || plan.afterSequence < 0n || plan.throughSequence < plan.afterSequence || plan.changes.length > 1000 || plan.targets.length > 1000 || !/^sha256:[0-9a-f]{64}$/.test(plan.discoveryDigest)) throw new AgentWorkBatchContractError('AGENT_WORK_DISCOVERY_PLAN_INVALID'); if (plan.changes.length && (plan.changes[0].sequence !== plan.afterSequence + 1n || plan.changes.at(-1)?.sequence !== plan.throughSequence)) throw new AgentWorkBatchContractError('AGENT_WORK_DISCOVERY_INTERVAL_NOT_CONTIGUOUS'); if (plan.targets.some((intent) => !intent.sourceIdempotencyKey.trim() || !intent.target.providerId.trim() || !intent.target.providerVersion.trim() || !intent.changedRefs.length)) throw new AgentWorkBatchContractError('AGENT_WORK_DISCOVERY_TARGET_INVALID'); }
function digest(value: unknown): `sha256:${string}` { return `sha256:${createHash('sha256').update(canonical(value)).digest('hex')}`; }
function canonical(value: unknown): string { if (value === null || typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value); if (typeof value === 'bigint') return JSON.stringify(`${value}n`); if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`; if (typeof value === 'object') return `{${Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => `${JSON.stringify(key)}:${canonical(child)}`).join(',')}}`; return JSON.stringify(value); }
function toReceipt(row: ReceiptRow): AgentWorkDiscoveryBatchReceipt { return Object.freeze({ namespace: row.namespace, definitionId: row.definition_id, activationGeneration: row.activation_generation, afterSequence: BigInt(row.after_sequence), throughSequence: BigInt(row.through_sequence), discoveryDigest: row.discovery_digest, targetCount: row.target_count, queuedCount: row.queued_count, outcomes: Object.freeze(row.outcomes), committedAt: new Date(row.committed_at).toISOString() }); }