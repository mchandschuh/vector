import type { StorageProvider } from '../contracts/StorageProvider.js';

export type DurableOperationStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';

export interface DurableOperationRequest {
  readonly sourceAuthority: string;
  readonly idempotencyKey: string;
  readonly kind: string;
  readonly payload: unknown;
}

export interface DurableOperationRecord {
  readonly operationId: string;
  readonly sourceAuthority: string;
  readonly idempotencyKey: string;
  readonly kind: string;
  readonly requestFingerprint: string;
  readonly payload: unknown;
  readonly status: DurableOperationStatus;
  readonly result: unknown | null;
  readonly error: { readonly code: string; readonly message: string } | null;
  readonly leaseOwner: string | null;
  readonly leaseExpiresAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ClaimedDurableOperation extends DurableOperationRecord {
  readonly status: 'running';
  readonly leaseOwner: string;
  readonly leaseExpiresAt: string;
}

export interface DurableOperationRepository {
  submit(request: DurableOperationRequest & { readonly requestFingerprint: string; readonly operationId: string }): Promise<{ readonly operation: DurableOperationRecord; readonly replayed: boolean }>;
  get(operationId: string): Promise<DurableOperationRecord | null>;
  claim(workerId: string, leaseMs: number): Promise<ClaimedDurableOperation | null>;
  renew(operationId: string, workerId: string, leaseMs: number): Promise<boolean>;
  complete(operationId: string, workerId: string, result: unknown): Promise<boolean>;
  fail(operationId: string, workerId: string, error: { readonly code: string; readonly message: string }): Promise<boolean>;
  cancel(operationId: string): Promise<boolean>;
}

export interface DurableOperationExecutor {
  (operation: ClaimedDurableOperation): Promise<unknown>;
}

export interface DurableOperationServiceOptions {
  readonly repository: DurableOperationRepository;
  readonly execute: DurableOperationExecutor;
  readonly workerId?: string;
  readonly pollMs?: number;
  readonly leaseMs?: number;
  readonly maxPayloadBytes?: number;
  readonly maxOutcomeBytes?: number;
}

export type DurableOperationStorage = Pick<StorageProvider, 'withTransaction' | 'query' | 'execute'>;