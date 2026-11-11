import { createHash } from 'node:crypto';
import type { QualifiedRecordVersionRef } from '../relationships/references.js';
import type { AgentWorkDefinitionDescriptor } from './contracts.js';
import { SchemaValidator } from '../schemas/SchemaValidator.js';
import type { StorageProvider, StorageProviderTx } from '../contracts/StorageProvider.js';

export type AgentSessionRawFinalContent =
  | { readonly kind: 'native-json'; readonly value: Readonly<Record<string, unknown>>; readonly schemaBindingDigest: `sha256:${string}` }
  | { readonly kind: 'text'; readonly text: string };

export interface AgentSessionRawCompletion {
  readonly status: 'completed' | 'provider-failed' | 'cancelled';
  readonly sessionId: string;
  readonly finishReason?: string;
  readonly finalContent?: AgentSessionRawFinalContent;
}

export type AgentSessionTransportStatus = 'completed' | 'invalid-output' | 'provider-failed' | 'cancelled';

export interface AgentSessionFinalOutput {
  readonly transportStatus: AgentSessionTransportStatus;
  readonly rawOutputDigest?: `sha256:${string}`;
  readonly structuredOutput?: Readonly<Record<string, unknown>>;
  readonly parser?: { readonly format: 'json-schema'; readonly transport: 'native-schema' | 'strict-json-text'; readonly schemaDigest: `sha256:${string}` };
  readonly selectedModel: { readonly provider: string; readonly model: string; readonly profileModelIndex: 0 };
}

export interface NormalizeAgentSessionOutputRequest {
  readonly raw: AgentSessionRawCompletion;
  readonly definition: AgentWorkDefinitionDescriptor;
  readonly target: { readonly target: QualifiedRecordVersionRef; readonly versionDigest: `sha256:${string}` };
  readonly inputRefs: readonly QualifiedRecordVersionRef[];
  readonly inputDigest: `sha256:${string}`;
  readonly selectedModel: { readonly provider: string; readonly model: string };
}

export class AgentWorkFinalOutputError extends Error {
  readonly code = 'AGENT_WORK_FINAL_OUTPUT_INVALID';
  constructor(readonly reasonCode: string, message = reasonCode) { super(message); this.name = 'AgentWorkFinalOutputError'; }
}

export class AgentWorkFinalOutputNormalizer {
  constructor(private readonly schemas = new SchemaValidator(), private readonly maxRawBytes = 128_000) {}

  normalize(request: NormalizeAgentSessionOutputRequest): AgentSessionFinalOutput {
    const selectedModel = Object.freeze({ provider: request.selectedModel.provider, model: request.selectedModel.model, profileModelIndex: 0 as const });
    if (request.raw.status !== 'completed') return Object.freeze({ transportStatus: request.raw.status, selectedModel });
    const content = request.raw.finalContent;
    if (!content) return Object.freeze({ transportStatus: 'invalid-output', selectedModel });
    if (content.kind === 'native-json') {
      const rawDigest = digest(content.value);
      const schemaDigest = digest(request.definition.output.resultSchema);
      if (content.schemaBindingDigest !== schemaDigest) return Object.freeze({ transportStatus: 'invalid-output', rawOutputDigest: rawDigest, selectedModel });
      return this.normalizeStructured(content.value, request, rawDigest, 'native-schema', schemaDigest, selectedModel);
    }
    if (Buffer.byteLength(content.text, 'utf8') > this.maxRawBytes) return Object.freeze({ transportStatus: 'invalid-output', rawOutputDigest: digestText(content.text), selectedModel });
    const rawDigest = digestText(content.text);
    let parsed: unknown;
    try {
      if (!content.text.trim() || content.text.trim().startsWith('```')) throw new Error('STRICT_JSON_TEXT_NOT_SINGLE_DOCUMENT');
      parsed = JSON.parse(content.text);
    } catch {
      return Object.freeze({ transportStatus: 'invalid-output', rawOutputDigest: rawDigest, selectedModel });
    }
    return this.normalizeStructured(parsed, request, rawDigest, 'strict-json-text', digest(request.definition.output.resultSchema), selectedModel);
  }

  private normalizeStructured(value: unknown, request: NormalizeAgentSessionOutputRequest, rawOutputDigest: `sha256:${string}`, transport: 'native-schema' | 'strict-json-text', schemaDigest: `sha256:${string}`, selectedModel: AgentSessionFinalOutput['selectedModel']): AgentSessionFinalOutput {
    if (!isRecord(value) || Object.keys(value).some((key) => !['outputContractId', 'definitionId', 'definitionVersion', 'descriptorDigest', 'inputRefs', 'inputDigest', 'outcomeKind', 'result'].includes(key)) || value.outputContractId !== request.definition.output.outputContractId || value.definitionId !== request.definition.definitionId || value.definitionVersion !== request.definition.definitionVersion || value.descriptorDigest !== request.definition.descriptorDigest || value.inputDigest !== request.inputDigest || !request.definition.output.allowedOutcomeKinds.includes(value.outcomeKind as never) || !sameRefs(value.inputRefs, request.inputRefs)) return Object.freeze({ transportStatus: 'invalid-output', rawOutputDigest, selectedModel });
    const validation = this.schemas.validate(request.definition.output.resultSchema, value.result);
    if (!validation.valid) return Object.freeze({ transportStatus: 'invalid-output', rawOutputDigest, selectedModel });
    return Object.freeze({ transportStatus: 'completed', rawOutputDigest, structuredOutput: Object.freeze(structuredClone(value)), parser: Object.freeze({ format: 'json-schema', transport, schemaDigest }), selectedModel });
  }
}

export interface AgentWorkFinalOutputReceipt extends AgentSessionFinalOutput {
  readonly receiptId: string;
  readonly sessionId: string;
  readonly definitionId: string;
  readonly definitionVersion: string;
  readonly descriptorDigest: `sha256:${string}`;
  readonly inputDigest: `sha256:${string}`;
  readonly createdAt: string;
}

export interface AgentWorkFinalOutputReceiptRepository {
  storeInTransaction(tx: StorageProviderTx, receipt: Omit<AgentWorkFinalOutputReceipt, 'receiptId' | 'createdAt'>, createdAt: string): Promise<AgentWorkFinalOutputReceipt>;
  get(sessionId: string): Promise<AgentWorkFinalOutputReceipt | null>;
}

export class PostgresAgentWorkFinalOutputReceiptRepository implements AgentWorkFinalOutputReceiptRepository {
  constructor(private readonly storage: Pick<StorageProvider, 'query'>) {}
  async storeInTransaction(tx: StorageProviderTx, receipt: Omit<AgentWorkFinalOutputReceipt, 'receiptId' | 'createdAt'>, createdAt: string): Promise<AgentWorkFinalOutputReceipt> {
    const existing = await tx.query<ReceiptRow>('SELECT * FROM agent_work_final_output_receipts WHERE session_id = $1', [receipt.sessionId]);
    if (existing[0]) return toReceipt(existing[0]);
    const rows = await tx.query<ReceiptRow>(`INSERT INTO agent_work_final_output_receipts (session_id, definition_id, definition_version, descriptor_digest, input_digest, transport_status, raw_output_digest, structured_output, parser, selected_model, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10::jsonb,$11) RETURNING *`, [receipt.sessionId, receipt.definitionId, receipt.definitionVersion, receipt.descriptorDigest, receipt.inputDigest, receipt.transportStatus, receipt.rawOutputDigest ?? null, receipt.structuredOutput ? JSON.stringify(receipt.structuredOutput) : null, receipt.parser ? JSON.stringify(receipt.parser) : null, JSON.stringify(receipt.selectedModel), createdAt]);
    return toReceipt(rows[0]);
  }
  async get(sessionId: string): Promise<AgentWorkFinalOutputReceipt | null> { const rows = await this.storage.query<ReceiptRow>('SELECT * FROM agent_work_final_output_receipts WHERE session_id = $1', [sessionId]); return rows[0] ? toReceipt(rows[0]) : null; }
}

interface ReceiptRow { receipt_id: string; session_id: string; definition_id: string; definition_version: string; descriptor_digest: `sha256:${string}`; input_digest: `sha256:${string}`; transport_status: AgentSessionTransportStatus; raw_output_digest: `sha256:${string}` | null; structured_output: Record<string, unknown> | null; parser: AgentSessionFinalOutput['parser'] | null; selected_model: AgentSessionFinalOutput['selectedModel']; created_at: string }
function toReceipt(row: ReceiptRow): AgentWorkFinalOutputReceipt { return Object.freeze({ receiptId: row.receipt_id, sessionId: row.session_id, definitionId: row.definition_id, definitionVersion: row.definition_version, descriptorDigest: row.descriptor_digest, inputDigest: row.input_digest, transportStatus: row.transport_status, ...(row.raw_output_digest ? { rawOutputDigest: row.raw_output_digest } : {}), ...(row.structured_output ? { structuredOutput: Object.freeze(row.structured_output) } : {}), ...(row.parser ? { parser: Object.freeze(row.parser) } : {}), selectedModel: Object.freeze(row.selected_model), createdAt: new Date(row.created_at).toISOString() }); }
function isRecord(value: unknown): value is Record<string, unknown> { return Boolean(value && typeof value === 'object' && !Array.isArray(value)); }
function sameRefs(value: unknown, expected: readonly QualifiedRecordVersionRef[]): boolean { return Array.isArray(value) && value.length === expected.length && value.every((item, index) => isRecord(item) && item.namespace === expected[index].namespace && item.logicalId === expected[index].logicalId && item.recordId === expected[index].recordId && item.version === expected[index].version); }
function digestText(value: string): `sha256:${string}` { return `sha256:${createHash('sha256').update(value, 'utf8').digest('hex')}`; }
function digest(value: unknown): `sha256:${string}` { return digestText(canonical(value)); }
function canonical(value: unknown): string { if (value === null || typeof value === 'string' || typeof value === 'boolean' || typeof value === 'number') return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`; if (typeof value === 'object') return `{${Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => `${JSON.stringify(key)}:${canonical(child)}`).join(',')}}`; return JSON.stringify(String(value)); }