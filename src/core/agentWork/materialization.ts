import type { QualifiedRecordVersionRef } from '../relationships/references.js';
import type { MutationPlan, MutationPlanReceipt } from '../mutations/contracts.js';
import type { WorkflowWait, WorkflowLeaseCapability, WorkflowConditionReference } from '../workflow/contracts.js';
import type { GraphChange, GraphChangeJournalEmitter } from '../journal/GraphChangeJournal.js';
import type { AgentWorkDefinitionDescriptor } from './contracts.js';
import type { AgentSessionFinalOutput } from './finalOutput.js';
import type { StorageProvider } from '../contracts/StorageProvider.js';

export interface AgentWorkValidatedOutput {
  readonly status: 'accepted' | 'rejected';
  readonly reasonCode?: string;
}

export interface AgentWorkOutputValidator {
  validate(request: {
    readonly definition: AgentWorkDefinitionDescriptor;
    readonly target: QualifiedRecordVersionRef;
    readonly output: AgentSessionFinalOutput;
  }): Promise<AgentWorkValidatedOutput> | AgentWorkValidatedOutput;
}

export interface AgentWorkMaterializationFacade {
  execute(plan: MutationPlan): Promise<MutationPlanReceipt>;
}

export interface AgentWorkMaterializer {
  materialize(request: {
    readonly definition: AgentWorkDefinitionDescriptor;
    readonly target: QualifiedRecordVersionRef;
    readonly output: AgentSessionFinalOutput;
    readonly mutations: AgentWorkMaterializationFacade;
    readonly sourceIdempotencyKey: string;
  }): Promise<{ readonly receipt: MutationPlanReceipt; readonly changedRefs: readonly QualifiedRecordVersionRef[] }>;
}

export interface AgentWorkQuestionRoute {
  readonly routeId: string;
  readonly materializerId: string;
  readonly outputSchema: Readonly<Record<string, unknown>>;
  readonly resumePolicy: 'journal-reevaluate';
  readonly requiresHumanAuthority: true;
}

export interface AgentWorkQuestionRouter {
  enterWait(request: {
    readonly capability: WorkflowLeaseCapability;
    readonly condition: WorkflowConditionReference;
    readonly reasonCode: string;
    readonly correlationId: string;
    readonly sourceAuthority: string;
    readonly sourceIdempotencyKey: string;
  }): Promise<{ readonly status: 'created' | 'unchanged'; readonly wait: WorkflowWait }>;
}

export interface AgentWorkMaterializationReceipt {
  readonly status: 'materialized' | 'question-routed' | 'rejected' | 'unchanged';
  readonly sourceIdempotencyKey: string;
  readonly definitionId: string;
  readonly definitionVersion: string;
  readonly descriptorDigest: `sha256:${string}`;
  readonly outputContractId: string;
  readonly target: QualifiedRecordVersionRef;
  readonly changedRefs: readonly QualifiedRecordVersionRef[];
  readonly mutationReceipt?: MutationPlanReceipt;
  readonly wait?: WorkflowWait;
  readonly reasonCode?: string;
  readonly feedback?: GraphChange;
}

export interface AgentWorkReceiptStore {
  get(sourceIdempotencyKey: string): Promise<AgentWorkMaterializationReceipt | null>;
  save(receipt: AgentWorkMaterializationReceipt): Promise<void>;
}

export class PostgresAgentWorkMaterializationReceiptStore implements AgentWorkReceiptStore {
  constructor(private readonly storage: Pick<StorageProvider, 'query' | 'withTransaction'>) {}
  async get(sourceIdempotencyKey: string): Promise<AgentWorkMaterializationReceipt | null> { const rows = await this.storage.query<MaterializationRow>('SELECT * FROM agent_work_materialization_receipts WHERE source_idempotency_key = $1', [sourceIdempotencyKey]); return rows[0] ? toMaterializationReceipt(rows[0]) : null; }
  async save(receipt: AgentWorkMaterializationReceipt): Promise<void> { await this.storage.withTransaction(async (tx) => { const existing = await tx.query<MaterializationRow>('SELECT * FROM agent_work_materialization_receipts WHERE source_idempotency_key = $1 FOR UPDATE', [receipt.sourceIdempotencyKey]); if (existing[0]) return; await tx.execute(`INSERT INTO agent_work_materialization_receipts (source_idempotency_key, definition_id, definition_version, descriptor_digest, output_contract_id, target, changed_refs, status, mutation_receipt, wait, reason_code, feedback, created_at) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8,$9::jsonb,$10::jsonb,$11,$12::jsonb,$13)`, [receipt.sourceIdempotencyKey, receipt.definitionId, receipt.definitionVersion, receipt.descriptorDigest, receipt.outputContractId, safeJson(receipt.target), safeJson(receipt.changedRefs), receipt.status, receipt.mutationReceipt ? safeJson(receipt.mutationReceipt) : null, receipt.wait ? safeJson(receipt.wait) : null, receipt.reasonCode ?? null, receipt.feedback ? safeJson(receipt.feedback) : null, new Date().toISOString()]); }); }
}

interface MaterializationRow { receipt_id: string; source_idempotency_key: string; definition_id: string; definition_version: string; descriptor_digest: `sha256:${string}`; output_contract_id: string; target: QualifiedRecordVersionRef; changed_refs: readonly QualifiedRecordVersionRef[]; status: AgentWorkMaterializationReceipt['status']; mutation_receipt: MutationPlanReceipt | null; wait: WorkflowWait | null; reason_code: string | null; feedback: GraphChange | null; created_at: string }
function toMaterializationReceipt(row: MaterializationRow): AgentWorkMaterializationReceipt { return Object.freeze({ receiptId: row.receipt_id, sourceIdempotencyKey: row.source_idempotency_key, definitionId: row.definition_id, definitionVersion: row.definition_version, descriptorDigest: row.descriptor_digest, outputContractId: row.output_contract_id, target: Object.freeze(row.target), changedRefs: Object.freeze(row.changed_refs), status: row.status, ...(row.mutation_receipt ? { mutationReceipt: row.mutation_receipt } : {}), ...(row.wait ? { wait: row.wait } : {}), ...(row.reason_code ? { reasonCode: row.reason_code } : {}), ...(row.feedback ? { feedback: row.feedback } : {}) }); }
function safeJson(value: unknown): string { return JSON.stringify(value, (_key, child) => typeof child === 'bigint' ? `${child}n` : child); }

export interface AgentWorkMaterializationRequest {
  readonly definition: AgentWorkDefinitionDescriptor;
  readonly target: QualifiedRecordVersionRef;
  readonly output: AgentSessionFinalOutput;
  readonly sourceIdempotencyKey: string;
  readonly mutations: AgentWorkMaterializationFacade;
  readonly validator: AgentWorkOutputValidator;
  readonly materializer: AgentWorkMaterializer;
  readonly materializerId?: string;
  readonly questionRoute?: AgentWorkQuestionRoute;
  readonly questionRouter?: AgentWorkQuestionRouter;
  readonly capability?: WorkflowLeaseCapability;
  /** Returns the latest token-fenced capability when a lease heartbeat renews it. */
  readonly getCapability?: () => WorkflowLeaseCapability;
  /** Revalidates the active lease immediately before trusted validation/materialization. */
  readonly assertLease?: () => Promise<void>;
  readonly question?: { readonly condition: WorkflowConditionReference; readonly reasonCode: string; readonly correlationId: string };
  readonly feedback?: Pick<GraphChangeJournalEmitter, 'appendInTransaction'>;
  readonly feedbackTransaction?: Parameters<GraphChangeJournalEmitter['appendInTransaction']>[0];
  readonly now?: string;
}

export class AgentWorkMaterializationError extends Error {
  readonly code = 'AGENT_WORK_MATERIALIZATION_INVALID';
  constructor(readonly reasonCode: string, message = reasonCode) { super(message); this.name = 'AgentWorkMaterializationError'; }
}

export class AgentWorkFinalOutputService {
  constructor(private readonly receipts: AgentWorkReceiptStore) {}

  async process(request: AgentWorkMaterializationRequest): Promise<AgentWorkMaterializationReceipt> {
    validateRequest(request);
    const existing = await this.receipts.get(request.sourceIdempotencyKey);
    if (existing) return Object.freeze({ ...existing, status: 'unchanged' });
    await request.assertLease?.();
    if (request.output.transportStatus !== 'completed' || !request.output.structuredOutput) {
      return this.save(Object.freeze(baseReceipt(request, 'rejected', [], undefined, undefined, 'AGENT_WORK_OUTPUT_NOT_COMPLETED')));
    }
    const validation = await request.validator.validate({ definition: request.definition, target: request.target, output: request.output });
    if (validation.status !== 'accepted') return this.save(Object.freeze(baseReceipt(request, 'rejected', [], undefined, undefined, validation.reasonCode ?? 'AGENT_WORK_OUTPUT_REJECTED')));
    await request.assertLease?.();
    const outcome = request.output.structuredOutput.outcomeKind;
    if (outcome === 'question') return this.routeQuestion(request);
    if (!['proposal', 'finding', 'recommendation', 'blocked', 'no-op'].includes(String(outcome))) return this.save(Object.freeze(baseReceipt(request, 'rejected', [], undefined, undefined, 'AGENT_WORK_OUTCOME_UNSUPPORTED')));
    const materialized = await request.materializer.materialize({ definition: request.definition, target: request.target, output: request.output, mutations: request.mutations, sourceIdempotencyKey: request.sourceIdempotencyKey });
    const feedback = request.feedback && request.feedbackTransaction ? await request.feedback.appendInTransaction(request.feedbackTransaction, { namespace: request.target.namespace, transactionId: `agent-materialization:${request.sourceIdempotencyKey}`, kind: 'record-version-created', recordRef: materialized.changedRefs[0], causation: { kind: 'agent-materialization', definitionId: request.definition.definitionId, materializationReceiptId: request.sourceIdempotencyKey } }) : undefined;
    return this.save(Object.freeze(baseReceipt(request, 'materialized', materialized.changedRefs, materialized.receipt, undefined, undefined, feedback)));
  }

  private async routeQuestion(request: AgentWorkMaterializationRequest): Promise<AgentWorkMaterializationReceipt> {
    if (!request.questionRoute || request.questionRoute.requiresHumanAuthority !== true || request.questionRoute.resumePolicy !== 'journal-reevaluate' || !request.questionRouter || !request.capability || !request.question || request.materializerId !== request.questionRoute.materializerId) throw new AgentWorkMaterializationError('AGENT_WORK_QUESTION_ROUTE_UNAVAILABLE');
    const capability = request.getCapability?.() ?? request.capability;
    if (!capability) throw new AgentWorkMaterializationError('AGENT_WORK_QUESTION_CAPABILITY_UNAVAILABLE');
    const wait = await request.questionRouter.enterWait({ capability, condition: request.question.condition, reasonCode: request.question.reasonCode, correlationId: request.question.correlationId, sourceAuthority: `agent-work:${request.definition.definitionId}`, sourceIdempotencyKey: request.sourceIdempotencyKey });
    return this.save(Object.freeze(baseReceipt(request, 'question-routed', [], undefined, wait.wait, undefined)));
  }

  private async save(receipt: AgentWorkMaterializationReceipt): Promise<AgentWorkMaterializationReceipt> { await this.receipts.save(receipt); return receipt; }
}

function validateRequest(request: AgentWorkMaterializationRequest): void {
  if (!request.definition.definitionId.trim() || !request.definition.definitionVersion.trim() || !/^sha256:[0-9a-f]{64}$/.test(request.definition.descriptorDigest)) throw new AgentWorkMaterializationError('AGENT_WORK_DEFINITION_PROVENANCE_INVALID');
  if (!request.sourceIdempotencyKey.trim() || !request.target.namespace.trim() || !request.target.logicalId.trim() || !request.target.recordId.trim() || !Number.isInteger(request.target.version) || request.target.version < 1) throw new AgentWorkMaterializationError('AGENT_WORK_TARGET_OR_IDEMPOTENCY_INVALID');
  if (request.definition.output.materializationMode !== 'final-output-only') throw new AgentWorkMaterializationError('AGENT_WORK_MATERIALIZATION_MODE_UNSUPPORTED');
}
function baseReceipt(request: AgentWorkMaterializationRequest, status: AgentWorkMaterializationReceipt['status'], changedRefs: readonly QualifiedRecordVersionRef[], mutationReceipt?: MutationPlanReceipt, wait?: WorkflowWait, reasonCode?: string, feedback?: GraphChange): AgentWorkMaterializationReceipt { return { status, sourceIdempotencyKey: request.sourceIdempotencyKey, definitionId: request.definition.definitionId, definitionVersion: request.definition.definitionVersion, descriptorDigest: request.definition.descriptorDigest, outputContractId: request.definition.output.outputContractId, target: request.target, changedRefs, ...(mutationReceipt ? { mutationReceipt } : {}), ...(wait ? { wait } : {}), ...(reasonCode ? { reasonCode } : {}), ...(feedback ? { feedback } : {}) }; }