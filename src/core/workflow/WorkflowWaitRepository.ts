import type { StorageProvider } from '../contracts/StorageProvider.js';
import type { CancelWorkflowWaitRequest, EnterWorkflowWaitRequest, SatisfyWorkflowWaitRequest, WorkflowWait, WorkflowWaitState } from './contracts.js';
import { WorkflowLeaseInvalidError, WorkflowWaitConflictError, WorkflowWaitUnavailableError } from './errors.js';

export interface WorkflowWaitRepository {
  enter(request: EnterWorkflowWaitRequest & { readonly requestDigest: `sha256:${string}`; readonly waitId: string }): Promise<{ readonly status: 'created' | 'unchanged'; readonly wait: WorkflowWait }>;
  satisfy(request: SatisfyWorkflowWaitRequest): Promise<WorkflowWait>;
  cancel(request: CancelWorkflowWaitRequest): Promise<WorkflowWait>;
  get(waitId: string): Promise<WorkflowWait | null>;
  reapExpired(): Promise<readonly string[]>;
}

type Row = { wait_id: string; attempt_id: string; condition_id: string; condition_version: string; condition_digest: `sha256:${string}`; reason_code: string; correlation_id: string; source_authority: string; source_idempotency_key: string; request_digest: `sha256:${string}`; state: WorkflowWaitState; requested_at: string; entered_at: string; expires_at: string | null; resolved_at: string | null; cancelled_at: string | null };

/** Core-owned durable wait lifecycle; no domain condition semantics are interpreted. */
export class PostgresWorkflowWaitRepository implements WorkflowWaitRepository {
  constructor(private readonly storage: Pick<StorageProvider, 'query' | 'withTransaction'>) {}

  async enter(request: EnterWorkflowWaitRequest & { readonly requestDigest: `sha256:${string}`; readonly waitId: string }) {
    return this.storage.withTransaction(async (tx) => {
      await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`workflow-wait:attempt:${request.capability.attemptId}`]);
      const existingSource = await tx.query<Row>('SELECT * FROM workflow_waits WHERE source_authority = $1 AND source_idempotency_key = $2', [request.sourceAuthority, request.sourceIdempotencyKey]);
      if (existingSource[0]) {
        if (existingSource[0].request_digest !== request.requestDigest) throw new WorkflowWaitConflictError('WORKFLOW_WAIT_SOURCE_CONFLICT');
        return { status: 'unchanged' as const, wait: toWait(existingSource[0]) };
      }
      const current = await tx.query<{ attempt_id: string; state: string; worker_instance: string; lease_id: string; claim_token: string; lease_active: boolean; expires_at: string }>('SELECT a.attempt_id, a.state, a.worker_instance, l.lease_id, l.claim_token, l.active AS lease_active, l.expires_at FROM workflow_attempts a JOIN workflow_leases l ON l.attempt_id = a.attempt_id WHERE a.attempt_id = $1 FOR UPDATE OF a, l', [request.capability.attemptId]);
      const row = current[0];
      if (!row || row.worker_instance !== request.capability.workerInstance || row.lease_id !== request.capability.leaseId || row.claim_token !== request.capability.claimToken) throw new WorkflowLeaseInvalidError('WORKFLOW_LEASE_TOKEN_STALE');
      if (!row.lease_active || row.state !== 'leased' || new Date(row.expires_at).getTime() <= Date.now()) throw new WorkflowLeaseInvalidError('WORKFLOW_LEASE_NOT_ACTIVE');
      const existingAttempt = await tx.query<Row>('SELECT * FROM workflow_waits WHERE attempt_id = $1', [request.capability.attemptId]);
      if (existingAttempt[0]) throw new WorkflowWaitConflictError('WORKFLOW_WAIT_ATTEMPT_ALREADY_LINKED');
      const rows = await tx.query<Row>(`INSERT INTO workflow_waits (wait_id, attempt_id, condition_id, condition_version, condition_digest, reason_code, correlation_id, source_authority, source_idempotency_key, request_digest, state, expires_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'waiting',CASE WHEN $11::bigint IS NULL THEN NULL ELSE NOW() + ($11::bigint * INTERVAL '1 millisecond') END) RETURNING *`, [request.waitId, request.capability.attemptId, request.condition.conditionId, request.condition.conditionVersion, request.condition.conditionDigest, request.reasonCode, request.correlationId, request.sourceAuthority, request.sourceIdempotencyKey, request.requestDigest, request.expiresInMs ?? null]);
      await tx.query("UPDATE workflow_leases SET active = FALSE, released_at = NOW() WHERE lease_id = $1 AND active AND claim_token = $2", [row.lease_id, request.capability.claimToken]);
      await tx.query("INSERT INTO workflow_attempt_operations (attempt_id, source_idempotency_key, operation) VALUES ($1,$2,'wait')", [row.attempt_id, request.sourceIdempotencyKey]);
      await tx.query("UPDATE workflow_attempts SET state = 'waiting-for-condition', finished_at = NULL WHERE attempt_id = $1 AND state = 'leased'", [row.attempt_id]);
      return { status: 'created' as const, wait: toWait(rows[0]) };
    });
  }

  async satisfy(request: SatisfyWorkflowWaitRequest): Promise<WorkflowWait> {
    return this.storage.withTransaction(async (tx) => {
      const rows = await tx.query<Row>('SELECT * FROM workflow_waits WHERE wait_id = $1 AND attempt_id = $2 FOR UPDATE', [request.waitId, request.attemptId]);
      const row = rows[0]; if (!row) throw new WorkflowWaitUnavailableError('WORKFLOW_WAIT_NOT_FOUND');
      validateCondition(row, request.condition);
      if (row.state === 'satisfied') return toWait(row);
      if (row.state !== 'waiting') throw new WorkflowWaitConflictError('WORKFLOW_WAIT_NOT_ACTIVE');
      const updated = await tx.query<Row>("UPDATE workflow_waits SET state = 'satisfied', resolved_at = NOW(), resolution_source_authority = $3, resolution_source_idempotency_key = $4 WHERE wait_id = $1 AND attempt_id = $2 AND state = 'waiting' RETURNING *", [request.waitId, request.attemptId, request.sourceAuthority, request.sourceIdempotencyKey]);
      await tx.query("UPDATE workflow_attempts SET state = 'released', finished_at = NOW() WHERE attempt_id = $1 AND state = 'waiting-for-condition'", [request.attemptId]);
      if (request.resumeAttempt !== false) await tx.query('UPDATE workflow_queue SET active = TRUE WHERE projection_id = (SELECT projection_id FROM workflow_attempts WHERE attempt_id = $1) AND NOT active', [request.attemptId]);
      return toWait(updated[0]);
    });
  }

  async cancel(request: CancelWorkflowWaitRequest): Promise<WorkflowWait> {
    return this.storage.withTransaction(async (tx) => {
      const rows = await tx.query<Row>('SELECT * FROM workflow_waits WHERE wait_id = $1 AND attempt_id = $2 FOR UPDATE', [request.waitId, request.attemptId]);
      const row = rows[0]; if (!row) throw new WorkflowWaitUnavailableError('WORKFLOW_WAIT_NOT_FOUND');
      if (row.state === 'cancelled') return toWait(row);
      if (row.state !== 'waiting') throw new WorkflowWaitConflictError('WORKFLOW_WAIT_NOT_ACTIVE');
      const updated = await tx.query<Row>("UPDATE workflow_waits SET state = 'cancelled', cancelled_at = NOW(), resolution_source_authority = $3, resolution_source_idempotency_key = $4 WHERE wait_id = $1 AND attempt_id = $2 AND state = 'waiting' RETURNING *", [request.waitId, request.attemptId, request.sourceAuthority, request.sourceIdempotencyKey]);
      await tx.query("UPDATE workflow_attempts SET state = 'cancelled', finished_at = NOW() WHERE attempt_id = $1 AND state = 'waiting-for-condition'", [request.attemptId]);
      return toWait(updated[0]);
    });
  }

  async get(waitId: string): Promise<WorkflowWait | null> { const rows = await this.storage.query<Row>('SELECT * FROM workflow_waits WHERE wait_id = $1', [waitId]); return rows[0] ? toWait(rows[0]) : null; }
  async reapExpired(): Promise<readonly string[]> { const rows = await this.storage.query<{ wait_id: string }>("UPDATE workflow_waits SET state = 'expired', cancelled_at = NOW() WHERE state = 'waiting' AND expires_at IS NOT NULL AND expires_at <= NOW() RETURNING wait_id"); return rows.map((row) => row.wait_id); }
}

function validateCondition(row: Row, condition: SatisfyWorkflowWaitRequest['condition']): void { if (row.condition_id !== condition.conditionId || row.condition_version !== condition.conditionVersion || row.condition_digest !== condition.conditionDigest) throw new WorkflowWaitConflictError('WORKFLOW_WAIT_CONDITION_MISMATCH'); }
function toWait(row: Row): WorkflowWait { return Object.freeze({ waitId: row.wait_id, attemptId: row.attempt_id, condition: Object.freeze({ conditionId: row.condition_id, conditionVersion: row.condition_version, conditionDigest: row.condition_digest }), reasonCode: row.reason_code, correlationId: row.correlation_id, sourceAuthority: row.source_authority, sourceIdempotencyKey: row.source_idempotency_key, requestDigest: row.request_digest, state: row.state, requestedAt: new Date(row.requested_at).toISOString(), enteredAt: new Date(row.entered_at).toISOString(), ...(row.expires_at ? { expiresAt: new Date(row.expires_at).toISOString() } : {}), ...(row.resolved_at ? { resolvedAt: new Date(row.resolved_at).toISOString() } : {}), ...(row.cancelled_at ? { cancelledAt: new Date(row.cancelled_at).toISOString() } : {}) }); }
