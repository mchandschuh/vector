import { createHash, randomUUID } from 'node:crypto';
import type { ClaimedDurableOperation, DurableOperationRecord, DurableOperationRequest, DurableOperationRepository, DurableOperationServiceOptions } from './contracts.js';
import { DurableOperationValidationError } from './errors.js';

export const DEFAULT_OPERATION_PAYLOAD_BYTES = 256 * 1024;
export const DEFAULT_OPERATION_OUTCOME_BYTES = 64 * 1024;

function canonicalJson(value: unknown): string {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new DurableOperationValidationError('Operation payload must contain finite JSON numbers.');
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (typeof value === 'object') {
    return `{${Object.entries(value as Record<string, unknown>)
      .filter(([, child]) => child !== undefined)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, child]) => `${JSON.stringify(key)}:${canonicalJson(child)}`).join(',')}}`;
  }
  throw new DurableOperationValidationError('Operation payload must contain JSON-compatible values only.');
}

function boundedJson(value: unknown, maximumBytes: number, label: string): unknown {
  let serialized: string;
  try { serialized = canonicalJson(value); } catch (error) {
    if (error instanceof DurableOperationValidationError) throw error;
    throw new DurableOperationValidationError(`${label} is not valid JSON.`);
  }
  if (Buffer.byteLength(serialized) > maximumBytes) throw new DurableOperationValidationError(`${label} exceeds the configured size limit.`);
  return JSON.parse(serialized) as unknown;
}

function safeError(error: unknown): { readonly code: string; readonly message: string } {
  const candidate = error && typeof error === 'object' ? error as { code?: unknown; message?: unknown } : {};
  const code = typeof candidate.code === 'string' && /^[A-Z0-9_:-]{1,80}$/.test(candidate.code) ? candidate.code : 'OPERATION_FAILED';
  return { code, message: 'The asynchronous operation failed.' };
}

function validateText(value: string, label: string): string {
  const normalized = value.trim();
  if (!normalized) throw new DurableOperationValidationError(`${label} is required.`);
  if (normalized.length > 500) throw new DurableOperationValidationError(`${label} is too long.`);
  return normalized;
}

function positive(value: number, fallback: number): number {
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

export function operationFingerprint(request: Pick<DurableOperationRequest, 'sourceAuthority' | 'idempotencyKey' | 'kind' | 'payload'>): string {
  return createHash('sha256').update(canonicalJson({ sourceAuthority: request.sourceAuthority, idempotencyKey: request.idempotencyKey, kind: request.kind, payload: request.payload })).digest('hex');
}

export class DurableOperationService {
  private readonly repository: DurableOperationRepository;
  private readonly execute: DurableOperationServiceOptions['execute'];
  private readonly workerId: string;
  private readonly pollMs: number;
  private readonly leaseMs: number;
  private readonly maxPayloadBytes: number;
  private readonly maxOutcomeBytes: number;
  private timer: NodeJS.Timeout | undefined;
  private stopping = false;
  private readonly activeRuns = new Set<Promise<void>>();

  constructor(options: DurableOperationServiceOptions) {
    this.repository = options.repository;
    this.execute = options.execute;
    this.workerId = validateText(options.workerId ?? `vector-operation-worker-${randomUUID()}`, 'workerId');
    this.pollMs = positive(options.pollMs ?? 250, 250);
    this.leaseMs = positive(options.leaseMs ?? 60_000, 60_000);
    this.maxPayloadBytes = positive(options.maxPayloadBytes ?? DEFAULT_OPERATION_PAYLOAD_BYTES, DEFAULT_OPERATION_PAYLOAD_BYTES);
    this.maxOutcomeBytes = positive(options.maxOutcomeBytes ?? DEFAULT_OPERATION_OUTCOME_BYTES, DEFAULT_OPERATION_OUTCOME_BYTES);
  }

  async submit(request: DurableOperationRequest): Promise<{ readonly operation: DurableOperationRecord; readonly replayed: boolean }> {
    const normalized = {
      sourceAuthority: validateText(request.sourceAuthority, 'sourceAuthority'),
      idempotencyKey: validateText(request.idempotencyKey, 'idempotencyKey'),
      kind: validateText(request.kind, 'kind'),
      payload: boundedJson(request.payload, this.maxPayloadBytes, 'Operation payload'),
    };
    const requestFingerprint = operationFingerprint(normalized);
    return this.repository.submit({ ...normalized, requestFingerprint, operationId: `op_${randomUUID()}` });
  }

  async get(operationId: string): Promise<DurableOperationRecord | null> {
    return this.repository.get(validateText(operationId, 'operationId'));
  }

  async cancel(operationId: string): Promise<boolean> {
    return this.repository.cancel(validateText(operationId, 'operationId'));
  }

  start(): void {
    if (this.timer || this.stopping) return;
    this.stopping = false;
    void this.pump();
    this.timer = setInterval(() => { void this.pump(); }, this.pollMs);
  }

  async stop(): Promise<void> {
    this.stopping = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    await Promise.all([...this.activeRuns]);
  }

  private async pump(): Promise<void> {
    if (this.stopping) return;
    const claimed = await this.repository.claim(this.workerId, this.leaseMs).catch(() => null);
    if (!claimed) return;
    const run = this.runClaimed(claimed);
    this.activeRuns.add(run);
    void run.finally(() => this.activeRuns.delete(run));
  }

  private async runClaimed(operation: ClaimedDurableOperation): Promise<void> {
    const heartbeatMs = Math.max(100, Math.floor(this.leaseMs / 3));
    const heartbeat = setInterval(() => { void this.repository.renew(operation.operationId, this.workerId, this.leaseMs); }, heartbeatMs);
    try {
      const result = boundedJson(await this.execute(operation), this.maxOutcomeBytes, 'Operation result');
      await this.repository.complete(operation.operationId, this.workerId, result);
    } catch (error) {
      const safe = safeError(error);
      try { boundedJson(safe, this.maxOutcomeBytes, 'Operation error'); await this.repository.fail(operation.operationId, this.workerId, safe); }
      catch { await this.repository.fail(operation.operationId, this.workerId, { code: 'OPERATION_FAILED', message: 'The asynchronous operation failed.' }); }
    } finally { clearInterval(heartbeat); }
  }
}