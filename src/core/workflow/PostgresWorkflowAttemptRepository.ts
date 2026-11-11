import { randomUUID } from 'node:crypto';

import type { StorageProvider } from '../contracts/StorageProvider.js';
import type { WorkflowAttempt, WorkflowAttemptOperationRequest, WorkflowAttemptRepository, WorkflowClaimReceipt, WorkflowClaimRequest, WorkflowLegacyClaimRequest, WorkflowLeaseCapability, WorkflowQueueEntry } from './contracts.js';
import { WorkflowClaimConflictError, WorkflowLeaseInvalidError, WorkflowTargetContractError } from './errors.js';

type QueueRow = { projection_id: string; provider_id: string; provider_version: string; target_namespace: string; target_logical_id: string; target_record_id: string; target_version: number; target_version_digest: `sha256:${string}`; input_digest: `sha256:${string}`; outcome: 'auto-dispatch'; policy_id: string; policy_version: string; evaluator_id: string; evaluator_version: string; reasons: unknown; inference: unknown; execution_requirement: WorkflowQueueEntry['projection']['executionRequirement']; scheduling_priority: number; scheduling_tie_breaker: string; projected_at: string; priority: number; tie_breaker: string; queued_at: string; repository_namespace: string; repository_logical_id: string; repository_record_id: string; repository_version: number; repository_branch: string; };
type AttemptRow = QueueRow & { attempt_id: string; worker_instance: string; registration_generation: number | null; profile_id: string | null; profile_declaration_version: number | null; grant_digest: string | null; registration_digest: string | null; source_idempotency_key: string; state: WorkflowAttempt['state']; claimed_at: string; finished_at: string | null; lease_id: string; claim_token: string; heartbeat_at: string; expires_at: string; lease_active: boolean; };
type Tx = { query<T = unknown>(sql: string, params?: unknown[]): Promise<T[]> };

/** Generic PostgreSQL operational store for atomic queue claims and token-fenced leases. */
export class PostgresWorkflowAttemptRepository implements WorkflowAttemptRepository {
  constructor(private readonly storage: Pick<StorageProvider, 'withTransaction' | 'query'>) {}

  async claimNext(request: WorkflowClaimRequest, revalidate: (entry: WorkflowQueueEntry) => Promise<boolean>): Promise<WorkflowClaimReceipt | null> {
    validateClaim(request);
    return this.claimNextInternal(request, revalidate, true);
  }

  async claimNextLegacy(request: WorkflowLegacyClaimRequest, revalidate: (entry: WorkflowQueueEntry) => Promise<boolean>): Promise<WorkflowClaimReceipt | null> {
    validateLegacyClaim(request);
    return this.claimNextInternal(request, revalidate, false);
  }

  private async claimNextInternal(request: WorkflowClaimRequest | WorkflowLegacyClaimRequest, revalidate: (entry: WorkflowQueueEntry) => Promise<boolean>, capabilityAware: boolean): Promise<WorkflowClaimReceipt | null> {
    const registrationGeneration = capabilityAware ? (request as WorkflowClaimRequest).registrationGeneration : null;
    return this.storage.withTransaction(async (tx) => {
      const existing = await tx.query<AttemptRow>(`${attemptSelect} WHERE a.source_idempotency_key = $1`, [request.sourceIdempotencyKey]);
      if (existing[0]) {
        if (existing[0].worker_instance !== request.workerInstance) throw new WorkflowClaimConflictError('WORKFLOW_CLAIM_IDEMPOTENCY_CONFLICT');
        return receipt(existing[0], 'unchanged');
      }
      const capabilityFilter = capabilityAware ? ` AND p.execution_requirement IS NOT NULL AND EXISTS (SELECT 1 FROM workflow_worker_registrations wr JOIN workflow_profile_declarations profile ON profile.profile_id = p.execution_requirement->>'profileId' AND profile.declaration_version = (p.execution_requirement->>'profileDeclarationVersion')::int AND profile.lifecycle = 'enabled' WHERE wr.worker_instance = $1 AND wr.registration_generation = $2 AND wr.lifecycle = 'active' AND wr.expires_at > NOW() AND (wr.granted_capability_ids @> (p.execution_requirement->'requiredCapabilityIds')) AND (profile.capability_ids @> (p.execution_requirement->'requiredCapabilityIds')) AND EXISTS (SELECT 1 FROM jsonb_array_elements(wr.profile_references) profile_ref WHERE profile_ref->>'profileId' = profile.profile_id AND (profile_ref->>'declarationVersion')::int = profile.declaration_version))` : '';
      const queue = await tx.query<QueueRow>(`${queueSelect} WHERE q.active${capabilityFilter} AND NOT EXISTS (SELECT 1 FROM workflow_attempts a WHERE a.state = 'leased' AND ((a.provider_id, a.target_namespace, a.target_logical_id, a.target_record_id, a.target_version) = (q.provider_id, q.target_namespace, q.target_logical_id, q.target_record_id, q.target_version) OR (a.repository_namespace, a.repository_logical_id, a.repository_record_id, a.repository_version, a.repository_branch) = (q.repository_namespace, q.repository_logical_id, q.repository_record_id, q.repository_version, q.repository_branch))) ORDER BY q.priority, q.tie_breaker, q.provider_id, q.target_namespace, q.target_logical_id, q.target_record_id, q.target_version FOR UPDATE OF q SKIP LOCKED LIMIT 1`, capabilityAware ? [request.workerInstance, registrationGeneration] : []);
      if (!queue[0]) return null;
      const entry = toQueue(queue[0]);
      await lock(tx, [targetKey(entry), scopeKey(entry)].sort());
      const admission = capabilityAware ? (await tx.query<{ registration_digest: string; grant_digest: string; profile_id: string; profile_declaration_version: number }>("SELECT wr.registration_digest, wr.grant_digest, er->>'profileId' AS profile_id, (er->>'profileDeclarationVersion')::int AS profile_declaration_version FROM workflow_worker_registrations wr CROSS JOIN LATERAL jsonb_array_elements(wr.profile_references) er WHERE wr.worker_instance = $1 AND wr.registration_generation = $2 AND wr.lifecycle = 'active' AND wr.expires_at > NOW() AND er->>'profileId' = $3 AND (er->>'declarationVersion')::int = $4", [request.workerInstance, registrationGeneration, entry.projection.executionRequirement?.profileId, entry.projection.executionRequirement?.profileDeclarationVersion]))[0] : null;
      if (capabilityAware && (!entry.projection.executionRequirement || !admission)) throw new WorkflowClaimConflictError('WORKFLOW_CLAIM_CAPABILITY_UNAVAILABLE');
      if (!await revalidate(entry)) throw new WorkflowClaimConflictError('WORKFLOW_CLAIM_REVALIDATION_REJECTED');
      const attemptId = randomUUID(); const leaseId = randomUUID(); const claimToken = randomUUID();
      const created = await tx.query<{ attempt_id: string }>(`WITH created_attempt AS (
          INSERT INTO workflow_attempts (attempt_id, projection_id, provider_id, target_namespace, target_logical_id, target_record_id, target_version, repository_namespace, repository_logical_id, repository_record_id, repository_version, repository_branch, worker_instance, registration_generation, profile_id, profile_declaration_version, grant_digest, registration_digest, source_idempotency_key, state)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,'leased') RETURNING *
        ), created_lease AS (
          INSERT INTO workflow_leases (lease_id, attempt_id, worker_instance, claim_token, expires_at)
          SELECT $20, attempt_id, worker_instance, $21, NOW() + ($22 * INTERVAL '1 millisecond') FROM created_attempt RETURNING *
        ), deactivated AS (
          UPDATE workflow_queue SET active = FALSE WHERE projection_id = $2 AND active RETURNING projection_id
        )
        SELECT a.attempt_id
          FROM created_attempt a JOIN created_lease l ON l.attempt_id = a.attempt_id
          JOIN workflow_queue q ON q.projection_id = a.projection_id
        JOIN deactivated d ON d.projection_id = q.projection_id`, [attemptId, queue[0].projection_id, queue[0].provider_id, queue[0].target_namespace, queue[0].target_logical_id, queue[0].target_record_id, queue[0].target_version, queue[0].repository_namespace, queue[0].repository_logical_id, queue[0].repository_record_id, queue[0].repository_version, queue[0].repository_branch, request.workerInstance, registrationGeneration, admission?.profile_id ?? null, admission?.profile_declaration_version ?? null, admission?.grant_digest ?? null, admission?.registration_digest ?? null, request.sourceIdempotencyKey, leaseId, claimToken, request.leaseDurationMs]);
      if (!created[0]) throw new WorkflowClaimConflictError('WORKFLOW_CLAIM_REVALIDATION_REJECTED');
      const claimed = await tx.query<AttemptRow>(`${attemptSelect} WHERE a.attempt_id = $1`, [created[0].attempt_id]);
      return receipt(claimed[0], 'created');
    });
  }

  async heartbeat(request: WorkflowAttemptOperationRequest & { readonly leaseDurationMs: number }): Promise<WorkflowLeaseCapability> {
    validateOperation(request); validateDuration(request.leaseDurationMs);
    return this.storage.withTransaction(async (tx) => {
      const rows = await tx.query<AttemptRow>(`${attemptSelect} WHERE a.attempt_id = $1 FOR UPDATE OF a, l`, [request.capability.attemptId]);
      const row = requireActive(rows[0], request.capability);
      const updated = await tx.query<{ expires_at: string }>(`UPDATE workflow_leases SET heartbeat_at = NOW(), expires_at = NOW() + ($1 * INTERVAL '1 millisecond') WHERE lease_id = $2 AND active AND claim_token = $3 AND expires_at > NOW() RETURNING expires_at`, [request.leaseDurationMs, row.lease_id, request.capability.claimToken]);
      if (!updated[0]) throw new WorkflowLeaseInvalidError('WORKFLOW_LEASE_NOT_ACTIVE');
      return capability(row, new Date(updated[0].expires_at).toISOString());
    });
  }

  async complete(request: WorkflowAttemptOperationRequest): Promise<WorkflowAttempt> { return this.finish(request, 'complete', 'completed', false); }
  async fail(request: WorkflowAttemptOperationRequest): Promise<WorkflowAttempt> { return this.finish(request, 'fail', 'failed', false); }
  async release(request: WorkflowAttemptOperationRequest): Promise<WorkflowAttempt> { return this.finish(request, 'release', 'released', true); }
  async markExecutedNotRecorded(request: WorkflowAttemptOperationRequest): Promise<WorkflowAttempt> { return this.finish(request, 'executed-not-recorded', 'executed-not-recorded', false); }

  async reapExpired(): Promise<readonly string[]> {
    return this.storage.withTransaction(async (tx) => {
      const expired = await tx.query<AttemptRow>(`${attemptSelect} WHERE a.state = 'leased' AND l.active AND l.expires_at <= NOW() ORDER BY l.expires_at, a.attempt_id FOR UPDATE OF a, l SKIP LOCKED`);
      const reclaimed: string[] = [];
      for (const row of expired) {
        const entry = toQueue(row); await lock(tx, [targetKey(entry), scopeKey(entry)].sort());
        await tx.query(`UPDATE workflow_leases SET active = FALSE, released_at = NOW() WHERE lease_id = $1 AND active`, [row.lease_id]);
        await tx.query(`UPDATE workflow_attempts SET state = 'expired', finished_at = NOW() WHERE attempt_id = $1 AND state = 'leased'`, [row.attempt_id]);
        const active = await tx.query('SELECT 1 FROM workflow_queue WHERE active AND (provider_id, target_namespace, target_logical_id, target_record_id, target_version) = ($1,$2,$3,$4,$5)', [row.provider_id, row.target_namespace, row.target_logical_id, row.target_record_id, row.target_version]);
        if (!active[0]) { await tx.query('UPDATE workflow_queue SET active = TRUE WHERE projection_id = $1 AND NOT active', [row.projection_id]); reclaimed.push(row.attempt_id); }
      }
      return Object.freeze(reclaimed);
    });
  }

  async getAttempt(attemptId: string): Promise<WorkflowAttempt | null> {
    const rows = await this.storage.query<AttemptRow>(`${attemptSelect} WHERE a.attempt_id = $1`, [attemptId]);
    return rows[0] ? attempt(rows[0]) : null;
  }

  private async finish(request: WorkflowAttemptOperationRequest, operation: 'complete' | 'fail' | 'release' | 'executed-not-recorded', state: WorkflowAttempt['state'], requeue: boolean): Promise<WorkflowAttempt> {
    validateOperation(request);
    return this.storage.withTransaction(async (tx) => {
      const rows = await tx.query<AttemptRow>(`${attemptSelect} WHERE a.attempt_id = $1 FOR UPDATE OF a, l`, [request.capability.attemptId]);
      const row = requireCapability(rows[0], request.capability);
      const prior = await tx.query<{ operation: string }>('SELECT operation FROM workflow_attempt_operations WHERE attempt_id = $1 AND source_idempotency_key = $2', [row.attempt_id, request.sourceIdempotencyKey]);
      if (prior[0]) {
        if (prior[0].operation !== operation) throw new WorkflowLeaseInvalidError('WORKFLOW_LEASE_OPERATION_CONFLICT');
        return attempt(row);
      }
      requireActive(row, request.capability);
      const released = await tx.query<{ lease_id: string }>(`UPDATE workflow_leases SET active = FALSE, released_at = NOW() WHERE lease_id = $1 AND active AND claim_token = $2 AND expires_at > NOW() RETURNING lease_id`, [row.lease_id, request.capability.claimToken]);
      if (!released[0]) throw new WorkflowLeaseInvalidError('WORKFLOW_LEASE_NOT_ACTIVE');
      await tx.query('INSERT INTO workflow_attempt_operations (attempt_id, source_idempotency_key, operation) VALUES ($1,$2,$3)', [row.attempt_id, request.sourceIdempotencyKey, operation]);
      await tx.query(`UPDATE workflow_attempts SET state = $1, finished_at = NOW() WHERE attempt_id = $2 AND state = 'leased'`, [state, row.attempt_id]);
      if (requeue) await tx.query('UPDATE workflow_queue SET active = TRUE WHERE projection_id = $1 AND NOT active', [row.projection_id]);
      const current = await tx.query<AttemptRow>(`${attemptSelect} WHERE a.attempt_id = $1`, [row.attempt_id]);
      return attempt(current[0]);
    });
  }
}

const queueSelect = `SELECT q.projection_id, q.provider_id, p.provider_version, q.target_namespace, q.target_logical_id, q.target_record_id, q.target_version, p.target_version_digest, p.input_digest, p.outcome, p.policy_id, p.policy_version, p.evaluator_id, p.evaluator_version, p.reasons, p.inference, p.execution_requirement, p.scheduling_priority, p.scheduling_tie_breaker, p.projected_at, q.priority, q.tie_breaker, q.queued_at, q.repository_namespace, q.repository_logical_id, q.repository_record_id, q.repository_version, q.repository_branch FROM workflow_queue q JOIN workflow_readiness_projections p ON p.projection_id = q.projection_id`;
const attemptSelect = `SELECT q.*, a.attempt_id, a.worker_instance, a.registration_generation, a.profile_id, a.profile_declaration_version, a.grant_digest, a.registration_digest, a.source_idempotency_key, a.state, a.claimed_at, a.finished_at, l.lease_id, l.claim_token, l.heartbeat_at, l.expires_at, l.active AS lease_active FROM workflow_attempts a JOIN workflow_leases l ON l.attempt_id = a.attempt_id JOIN (${queueSelect}) q ON q.projection_id = a.projection_id`;
function validateClaim(value: WorkflowClaimRequest): void { if (!value.workerInstance.trim() || !value.sourceIdempotencyKey.trim() || !Number.isInteger(value.registrationGeneration) || value.registrationGeneration < 1) throw new WorkflowTargetContractError('WORKFLOW_CLAIM_INVALID', 'Capability-aware claims require worker, source idempotency, and positive registration identities.'); validateDuration(value.leaseDurationMs); }
function validateLegacyClaim(value: WorkflowLegacyClaimRequest): void { if (!value.workerInstance.trim() || !value.sourceIdempotencyKey.trim()) throw new WorkflowTargetContractError('WORKFLOW_CLAIM_INVALID', 'Legacy claims require worker and source idempotency identities.'); validateDuration(value.leaseDurationMs); }
function validateDuration(value: number): void { if (!Number.isInteger(value) || value <= 0 || value > 86_400_000) throw new WorkflowTargetContractError('WORKFLOW_LEASE_DURATION_INVALID', 'Workflow lease duration must be a positive bounded millisecond integer.'); }
function validateOperation(value: WorkflowAttemptOperationRequest): void { if (!value.sourceIdempotencyKey.trim() || !value.capability.attemptId.trim() || !value.capability.leaseId.trim() || !value.capability.claimToken.trim() || !value.capability.workerInstance.trim()) throw new WorkflowTargetContractError('WORKFLOW_LEASE_OPERATION_INVALID', 'Workflow lease operations require a complete capability and idempotency identity.'); }
function requireCapability(row: AttemptRow | undefined, value: WorkflowLeaseCapability): AttemptRow { if (!row) throw new WorkflowLeaseInvalidError('WORKFLOW_LEASE_NOT_ACTIVE'); if (row.lease_id !== value.leaseId || row.claim_token !== value.claimToken || row.worker_instance !== value.workerInstance) throw new WorkflowLeaseInvalidError('WORKFLOW_LEASE_TOKEN_STALE'); return row; }
function requireActive(row: AttemptRow | undefined, value: WorkflowLeaseCapability): AttemptRow { const current = requireCapability(row, value); if (!current.lease_active || current.state !== 'leased' || new Date(current.expires_at).getTime() <= Date.now()) throw new WorkflowLeaseInvalidError('WORKFLOW_LEASE_NOT_ACTIVE'); return current; }
function capability(row: AttemptRow, expiresAt = new Date(row.expires_at).toISOString()): WorkflowLeaseCapability { return Object.freeze({ attemptId: row.attempt_id, leaseId: row.lease_id, claimToken: row.claim_token, workerInstance: row.worker_instance, expiresAt }); }
function receipt(row: AttemptRow, status: 'created' | 'unchanged'): WorkflowClaimReceipt { return Object.freeze({ status, attempt: attempt(row), capability: capability(row) }); }
function attempt(row: AttemptRow): WorkflowAttempt { return Object.freeze({ attemptId: row.attempt_id, queueEntry: toQueue(row), workerInstance: row.worker_instance, sourceIdempotencyKey: row.source_idempotency_key, state: row.state, claimedAt: new Date(row.claimed_at).toISOString(), finishedAt: row.finished_at ? new Date(row.finished_at).toISOString() : undefined }); }
function toQueue(row: QueueRow): WorkflowQueueEntry { const target = Object.freeze({ providerId: row.provider_id, providerVersion: row.provider_version, target: Object.freeze({ namespace: row.target_namespace, logicalId: row.target_logical_id, recordId: row.target_record_id, version: row.target_version }), versionDigest: row.target_version_digest, repositoryScope: Object.freeze({ repository: Object.freeze({ namespace: row.repository_namespace, logicalId: row.repository_logical_id, recordId: row.repository_record_id, version: row.repository_version }), branch: row.repository_branch }), ...(row.execution_requirement ? { executionRequirement: row.execution_requirement } : {}) }); const projection = Object.freeze({ projectionId: String(row.projection_id), target, outcome: row.outcome, inputDigest: row.input_digest, policy: Object.freeze({ id: row.policy_id, version: row.policy_version }), evaluator: Object.freeze({ id: row.evaluator_id, version: row.evaluator_version }), reasons: row.reasons as [], inference: (row.inference ?? undefined) as undefined, ...(row.execution_requirement ? { executionRequirement: row.execution_requirement } : {}), schedulingHint: Object.freeze({ priority: row.scheduling_priority, tieBreaker: row.scheduling_tie_breaker }), projectedAt: new Date(row.projected_at).toISOString() }); return Object.freeze({ projection, orderKey: Object.freeze([row.priority, row.tie_breaker] as const), queuedAt: new Date(row.queued_at).toISOString() }); }
function targetKey(entry: WorkflowQueueEntry): string { const target = entry.projection.target; return `workflow-projection:target:${target.providerId}:${target.target.namespace}:${target.target.logicalId}:${target.target.recordId}:${target.target.version}`; }
function scopeKey(entry: WorkflowQueueEntry): string { const scope = entry.projection.target.repositoryScope; return `workflow-projection:scope:${scope.repository.namespace}:${scope.repository.logicalId}:${scope.repository.recordId}:${scope.repository.version}:${scope.branch}`; }
async function lock(tx: Tx, keys: readonly string[]): Promise<void> { for (const key of keys) await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [key]); }
