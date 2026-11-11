import type { StorageProvider } from '../contracts/StorageProvider.js';
import type { ClaimedDurableOperation, DurableOperationRecord, DurableOperationRepository, DurableOperationRequest } from './contracts.js';
import { DurableOperationConflictError } from './errors.js';

interface OperationRow {
  operation_id: string;
  source_authority: string;
  idempotency_key: string;
  kind: string;
  request_fingerprint: string;
  payload: unknown;
  status: DurableOperationRecord['status'];
  result: unknown | null;
  error: { code: string; message: string } | null;
  lease_owner: string | null;
  lease_expires_at: string | Date | null;
  created_at: string | Date;
  updated_at: string | Date;
}

function timestamp(value: string | Date | null): string | null { return value === null ? null : value instanceof Date ? value.toISOString() : new Date(value).toISOString(); }
function record(row: OperationRow): DurableOperationRecord { return { operationId: row.operation_id, sourceAuthority: row.source_authority, idempotencyKey: row.idempotency_key, kind: row.kind, requestFingerprint: row.request_fingerprint, payload: row.payload, status: row.status, result: row.result, error: row.error, leaseOwner: row.lease_owner, leaseExpiresAt: timestamp(row.lease_expires_at), createdAt: timestamp(row.created_at)!, updatedAt: timestamp(row.updated_at)! }; }

export class PostgresDurableOperationRepository implements DurableOperationRepository {
  constructor(private readonly storage: Pick<StorageProvider, 'withTransaction' | 'query' | 'execute'>) {}

  async submit(request: DurableOperationRequest & { readonly requestFingerprint: string; readonly operationId: string }): Promise<{ readonly operation: DurableOperationRecord; readonly replayed: boolean }> {
    return this.storage.withTransaction(async (tx) => {
      await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`vector-operation:${request.sourceAuthority}:${request.idempotencyKey}`]);
      const existing = await tx.query<OperationRow>('SELECT * FROM vector_operations WHERE source_authority = $1 AND idempotency_key = $2', [request.sourceAuthority, request.idempotencyKey]);
      if (existing[0]) {
        if (existing[0].request_fingerprint !== request.requestFingerprint) throw new DurableOperationConflictError();
        return { operation: record(existing[0]), replayed: true };
      }
      const rows = await tx.query<OperationRow>(
        `INSERT INTO vector_operations (operation_id, source_authority, idempotency_key, kind, request_fingerprint, payload, status)
         VALUES ($1,$2,$3,$4,$5,$6::jsonb,'queued') RETURNING *`,
        [request.operationId, request.sourceAuthority, request.idempotencyKey, request.kind, request.requestFingerprint, JSON.stringify(request.payload)],
      );
      return { operation: record(rows[0]!), replayed: false };
    });
  }

  async get(operationId: string): Promise<DurableOperationRecord | null> {
    const rows = await this.storage.query<OperationRow>('SELECT * FROM vector_operations WHERE operation_id = $1', [operationId]);
    return rows[0] ? record(rows[0]) : null;
  }

  async claim(workerId: string, leaseMs: number): Promise<ClaimedDurableOperation | null> {
    return this.storage.withTransaction(async (tx) => {
      const rows = await tx.query<OperationRow>(
        `WITH candidate AS (
           SELECT operation_id FROM vector_operations
           WHERE status = 'queued' OR (status = 'running' AND lease_expires_at <= NOW())
           ORDER BY created_at, operation_id FOR UPDATE SKIP LOCKED LIMIT 1
         )
         UPDATE vector_operations operation
         SET status = 'running', lease_owner = $1,
             lease_expires_at = NOW() + ($2 * INTERVAL '1 millisecond'), updated_at = NOW()
         FROM candidate WHERE operation.operation_id = candidate.operation_id
         RETURNING operation.*`,
        [workerId, leaseMs],
      );
      if (!rows[0]) return null;
      return record(rows[0]) as ClaimedDurableOperation;
    });
  }

  async renew(operationId: string, workerId: string, leaseMs: number): Promise<boolean> {
    return (await this.storage.execute('UPDATE vector_operations SET lease_expires_at = NOW() + ($1 * INTERVAL \'1 millisecond\'), updated_at = NOW() WHERE operation_id = $2 AND status = \'running\' AND lease_owner = $3', [leaseMs, operationId, workerId])) > 0;
  }

  async complete(operationId: string, workerId: string, resultValue: unknown): Promise<boolean> {
    return (await this.storage.execute('UPDATE vector_operations SET status = \'completed\', result = $1::jsonb, error = NULL, lease_owner = NULL, lease_expires_at = NULL, updated_at = NOW() WHERE operation_id = $2 AND status = \'running\' AND lease_owner = $3', [JSON.stringify(resultValue), operationId, workerId])) > 0;
  }

  async fail(operationId: string, workerId: string, error: { readonly code: string; readonly message: string }): Promise<boolean> {
    return (await this.storage.execute('UPDATE vector_operations SET status = \'failed\', result = NULL, error = $1::jsonb, lease_owner = NULL, lease_expires_at = NULL, updated_at = NOW() WHERE operation_id = $2 AND status = \'running\' AND lease_owner = $3', [JSON.stringify(error), operationId, workerId])) > 0;
  }

  async cancel(operationId: string): Promise<boolean> {
    return (await this.storage.execute('UPDATE vector_operations SET status = \'cancelled\', result = NULL, error = NULL, lease_owner = NULL, lease_expires_at = NULL, updated_at = NOW() WHERE operation_id = $1 AND status IN (\'queued\', \'running\')', [operationId])) > 0;
  }
}
