import type { StorageProvider } from '../contracts/StorageProvider.js';
import type { QualifiedRecordVersionRef } from '../relationships/references.js';
import type { WorkflowDirtyTarget, WorkflowDirtyTargetNotification, WorkflowProjectionRepository, WorkflowQueueEntry, WorkflowReadinessDecision, WorkflowReadinessProjection, WorkflowTarget } from './contracts.js';
import { WorkflowProjectionConflictError, WorkflowTargetContractError } from './errors.js';

type ProjectionRow = { projection_id: string; provider_id: string; provider_version: string; target_namespace: string; target_logical_id: string; target_record_id: string; target_version: number; target_version_digest: `sha256:${string}`; input_digest: `sha256:${string}`; outcome: WorkflowReadinessDecision['outcome']; policy_id: string; policy_version: string; evaluator_id: string; evaluator_version: string; reasons: unknown; inference: unknown; execution_requirement: WorkflowReadinessDecision['executionRequirement']; scheduling_priority: number | null; scheduling_tie_breaker: string | null; projected_at: string; };
type QueueRow = ProjectionRow & { priority: number; tie_breaker: string; queued_at: string; repository_namespace: string; repository_logical_id: string; repository_record_id: string; repository_version: number; repository_branch: string; };

/** Core PostgreSQL repository for durable dirty, readiness, and dispatch-frontier projections. */
export class PostgresWorkflowProjectionRepository implements WorkflowProjectionRepository {
  constructor(private readonly storage: Pick<StorageProvider, 'query' | 'withTransaction'>) {}

  async markDirty(target: WorkflowTarget, notification: WorkflowDirtyTargetNotification): Promise<WorkflowDirtyTarget> {
    validateTarget(target); validateNotification(notification);
    return this.storage.withTransaction(async (tx) => {
      await lock(tx, [targetKey(target)]);
      const rows = await tx.query<{ marked_at: string }>(`INSERT INTO workflow_dirty_targets (provider_id, target_namespace, target_logical_id, target_record_id, target_version, reason_code, changed_refs)
        VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb)
        ON CONFLICT (provider_id, target_namespace, target_logical_id, target_record_id, target_version)
        DO UPDATE SET reason_code = EXCLUDED.reason_code, changed_refs = EXCLUDED.changed_refs, marked_at = NOW() RETURNING marked_at`, [...targetParams(target), notification.reasonCode, JSON.stringify(notification.changedRefs)]);
      return Object.freeze({ target, reasonCode: notification.reasonCode, changedRefs: notification.changedRefs, markedAt: new Date(rows[0].marked_at).toISOString() });
    });
  }

  async clearDirty(target: WorkflowTarget): Promise<void> {
    validateTarget(target);
    await this.storage.withTransaction(async (tx) => { await lock(tx, [targetKey(target)]); await tx.query('DELETE FROM workflow_dirty_targets WHERE provider_id = $1 AND target_namespace = $2 AND target_logical_id = $3 AND target_record_id = $4 AND target_version = $5', targetParams(target)); });
  }

  async storeProjection(decision: WorkflowReadinessDecision): Promise<{ readonly status: 'created' | 'unchanged'; readonly projection: WorkflowReadinessProjection }> {
    validateDecision(decision);
    return this.storage.withTransaction(async (tx) => {
      await lock(tx, [targetKey(decision.target)]);
      const existing = await tx.query<ProjectionRow>('SELECT * FROM workflow_readiness_projections WHERE provider_id = $1 AND target_namespace = $2 AND target_logical_id = $3 AND target_record_id = $4 AND target_version = $5 AND input_digest = $6', [...targetParams(decision.target), decision.inputDigest]);
      if (existing[0]) return Object.freeze({ status: 'unchanged' as const, projection: toProjection(existing[0], decision.target.repositoryScope) });
      const hint = decision.schedulingHint;
      const rows = await tx.query<ProjectionRow>(`INSERT INTO workflow_readiness_projections (provider_id, provider_version, target_namespace, target_logical_id, target_record_id, target_version, target_version_digest, input_digest, outcome, policy_id, policy_version, evaluator_id, evaluator_version, reasons, inference, execution_requirement, scheduling_priority, scheduling_tie_breaker)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb,$15::jsonb,$16::jsonb,$17,$18) RETURNING *`, [decision.target.providerId, decision.target.providerVersion, ...targetParams(decision.target).slice(1), decision.target.versionDigest, decision.inputDigest, decision.outcome, decision.policy.id, decision.policy.version, decision.evaluator.id, decision.evaluator.version, JSON.stringify(decision.reasons), decision.inference ? JSON.stringify(decision.inference) : null, decision.executionRequirement ? JSON.stringify(decision.executionRequirement) : null, hint?.priority ?? null, hint?.tieBreaker ?? null]);
      return Object.freeze({ status: 'created' as const, projection: toProjection(rows[0], decision.target.repositoryScope) });
    });
  }

  async enqueue(projection: WorkflowReadinessProjection): Promise<WorkflowQueueEntry> {
    validateProjection(projection);
    if (projection.outcome !== 'auto-dispatch') throw new WorkflowTargetContractError('WORKFLOW_QUEUE_OUTCOME_INVALID', 'Only an exact auto-dispatch readiness projection can enter the Workflow queue.');
    const hint = projection.schedulingHint!;
    return this.storage.withTransaction(async (tx) => {
      await lock(tx, [targetKey(projection.target), scopeKey(projection.target)].sort());
      const sameTarget = await tx.query('SELECT 1 FROM workflow_queue WHERE active AND provider_id = $1 AND target_namespace = $2 AND target_logical_id = $3 AND target_record_id = $4 AND target_version = $5', targetParams(projection.target));
      if (sameTarget[0]) throw new WorkflowProjectionConflictError('WORKFLOW_QUEUE_TARGET_ACTIVE');
      const repository = projection.target.repositoryScope.repository;
      const sameScope = await tx.query('SELECT 1 FROM workflow_queue WHERE active AND repository_namespace = $1 AND repository_logical_id = $2 AND repository_record_id = $3 AND repository_version = $4 AND repository_branch = $5', [repository.namespace, repository.logicalId, repository.recordId, repository.version, projection.target.repositoryScope.branch]);
      if (sameScope[0]) throw new WorkflowProjectionConflictError('WORKFLOW_QUEUE_WRITE_SCOPE_ACTIVE');
      await tx.query(`INSERT INTO workflow_queue (projection_id, provider_id, target_namespace, target_logical_id, target_record_id, target_version, repository_namespace, repository_logical_id, repository_record_id, repository_version, repository_branch, priority, tie_breaker)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`, [projection.projectionId, ...targetParams(projection.target), repository.namespace, repository.logicalId, repository.recordId, repository.version, projection.target.repositoryScope.branch, hint.priority, hint.tieBreaker]);
      const rows = await tx.query<QueueRow>(`SELECT p.*, q.priority, q.tie_breaker, q.queued_at, q.repository_namespace, q.repository_logical_id, q.repository_record_id, q.repository_version, q.repository_branch
        FROM workflow_queue q JOIN workflow_readiness_projections p ON p.projection_id = q.projection_id WHERE q.projection_id = $1`, [projection.projectionId]);
      return toQueue(rows[0]);
    });
  }

  async removeQueueEntry(target: WorkflowTarget): Promise<void> {
    validateTarget(target);
    await this.storage.withTransaction(async (tx) => { await lock(tx, [targetKey(target), scopeKey(target)].sort()); await tx.query('DELETE FROM workflow_queue WHERE provider_id = $1 AND target_namespace = $2 AND target_logical_id = $3 AND target_record_id = $4 AND target_version = $5', targetParams(target)); });
  }

  async listQueue(): Promise<readonly WorkflowQueueEntry[]> {
    const rows = await this.storage.query<QueueRow>(`SELECT p.*, q.priority, q.tie_breaker, q.queued_at, q.repository_namespace, q.repository_logical_id, q.repository_record_id, q.repository_version, q.repository_branch
      FROM workflow_queue q JOIN workflow_readiness_projections p ON p.projection_id = q.projection_id WHERE q.active
      ORDER BY q.priority, q.tie_breaker, q.provider_id, q.target_namespace, q.target_logical_id, q.target_record_id, q.target_version`);
    return rows.map(toQueue);
  }

  async reconcile(decision: WorkflowReadinessDecision): Promise<{ readonly projection: WorkflowReadinessProjection; readonly queueEntry?: WorkflowQueueEntry }> {
    validateDecision(decision);
    return this.storage.withTransaction((tx) => this.reconcileInTransaction(tx, decision));
  }

  async reconcileInTransaction(tx: { query<T = unknown>(sql: string, params?: unknown[]): Promise<T[]> }, decision: WorkflowReadinessDecision): Promise<{ readonly projection: WorkflowReadinessProjection; readonly queueEntry?: WorkflowQueueEntry }> {
    validateDecision(decision); await lock(tx, [targetKey(decision.target), scopeKey(decision.target)].sort());
    await tx.query('DELETE FROM workflow_queue WHERE provider_id = $1 AND target_namespace = $2 AND target_logical_id = $3 AND target_record_id = $4 AND target_version = $5', targetParams(decision.target));
    const projection = await storeProjectionInTransaction(tx, decision);
    await tx.query('DELETE FROM workflow_dirty_targets WHERE provider_id = $1 AND target_namespace = $2 AND target_logical_id = $3 AND target_record_id = $4 AND target_version = $5', targetParams(decision.target));
    if (decision.outcome !== 'auto-dispatch') return Object.freeze({ projection });
    const terminalAttempt = await tx.query('SELECT 1 FROM workflow_attempts WHERE provider_id = $1 AND target_namespace = $2 AND target_logical_id = $3 AND target_record_id = $4 AND target_version = $5 AND state IN (\'completed\', \'failed\') LIMIT 1', [decision.target.providerId, decision.target.target.namespace, decision.target.target.logicalId, decision.target.target.recordId, decision.target.target.version]);
    if (terminalAttempt[0]) return Object.freeze({ projection });
    const hint = decision.schedulingHint!; const repository = decision.target.repositoryScope.repository;
    const activeScope = await tx.query('SELECT 1 FROM workflow_queue WHERE active AND repository_namespace = $1 AND repository_logical_id = $2 AND repository_record_id = $3 AND repository_version = $4 AND repository_branch = $5', [repository.namespace, repository.logicalId, repository.recordId, repository.version, decision.target.repositoryScope.branch]);
    if (activeScope[0]) return Object.freeze({ projection });
    await tx.query(`INSERT INTO workflow_queue (projection_id, provider_id, target_namespace, target_logical_id, target_record_id, target_version, repository_namespace, repository_logical_id, repository_record_id, repository_version, repository_branch, priority, tie_breaker) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`, [projection.projectionId, ...targetParams(decision.target), repository.namespace, repository.logicalId, repository.recordId, repository.version, decision.target.repositoryScope.branch, hint.priority, hint.tieBreaker]);
    const rows = await tx.query<QueueRow>(`SELECT p.*, q.priority, q.tie_breaker, q.queued_at, q.repository_namespace, q.repository_logical_id, q.repository_record_id, q.repository_version, q.repository_branch FROM workflow_queue q JOIN workflow_readiness_projections p ON p.projection_id = q.projection_id WHERE q.projection_id = $1`, [projection.projectionId]);
    return Object.freeze({ projection, queueEntry: toQueue(rows[0]) });
  }
}

async function storeProjectionInTransaction(tx: { query<T = unknown>(sql: string, params?: unknown[]): Promise<T[]> }, decision: WorkflowReadinessDecision): Promise<WorkflowReadinessProjection> {
  const existing = await tx.query<ProjectionRow>('SELECT * FROM workflow_readiness_projections WHERE provider_id = $1 AND target_namespace = $2 AND target_logical_id = $3 AND target_record_id = $4 AND target_version = $5 AND input_digest = $6', [...targetParams(decision.target), decision.inputDigest]);
  if (existing[0]) return toProjection(existing[0], decision.target.repositoryScope);
  const hint = decision.schedulingHint;
  const rows = await tx.query<ProjectionRow>(`INSERT INTO workflow_readiness_projections (provider_id, provider_version, target_namespace, target_logical_id, target_record_id, target_version, target_version_digest, input_digest, outcome, policy_id, policy_version, evaluator_id, evaluator_version, reasons, inference, execution_requirement, scheduling_priority, scheduling_tie_breaker)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb,$15::jsonb,$16::jsonb,$17,$18) RETURNING *`, [decision.target.providerId, decision.target.providerVersion, ...targetParams(decision.target).slice(1), decision.target.versionDigest, decision.inputDigest, decision.outcome, decision.policy.id, decision.policy.version, decision.evaluator.id, decision.evaluator.version, JSON.stringify(decision.reasons), decision.inference ? JSON.stringify(decision.inference) : null, decision.target.executionRequirement ? JSON.stringify(decision.target.executionRequirement) : null, hint?.priority ?? null, hint?.tieBreaker ?? null]);
  return toProjection(rows[0], decision.target.repositoryScope);
}

function validateTarget(target: WorkflowTarget): void { if (!target.providerId.trim() || !target.providerVersion.trim() || !validRef(target.target) || !validRef(target.repositoryScope.repository) || !target.repositoryScope.branch.trim() || !validDigest(target.versionDigest)) throw new WorkflowTargetContractError('WORKFLOW_TARGET_INVALID', 'Workflow projection storage requires a complete exact target and repository scope.'); }
function validateNotification(notification: WorkflowDirtyTargetNotification): void { if (!notification.reasonCode.trim() || notification.changedRefs.length === 0 || notification.changedRefs.some((ref) => !validRef(ref))) throw new WorkflowTargetContractError('WORKFLOW_DIRTY_NOTIFICATION_INVALID', 'Workflow dirty storage requires a reason and exact changed references.'); }
function validateDecision(decision: WorkflowReadinessDecision): void { validateTarget(decision.target); if (!validDigest(decision.inputDigest) || !decision.policy.id.trim() || !decision.policy.version.trim() || !decision.evaluator.id.trim() || !decision.evaluator.version.trim() || decision.reasons.some((reason) => !reason.code.trim() || reason.refs.some((ref) => !validRef(ref)))) throw new WorkflowTargetContractError('WORKFLOW_READINESS_PROJECTION_INVALID', 'Workflow readiness projection requires complete exact decision provenance.'); if (decision.outcome === 'auto-dispatch' && !decision.schedulingHint) throw new WorkflowTargetContractError('WORKFLOW_SCHEDULING_HINT_INVALID', 'Workflow auto-dispatch requires a finite priority and stable tie breaker.'); if (decision.schedulingHint && (!Number.isFinite(decision.schedulingHint.priority) || !decision.schedulingHint.tieBreaker.trim())) throw new WorkflowTargetContractError('WORKFLOW_SCHEDULING_HINT_INVALID', 'Workflow scheduling hints require a finite priority and stable tie breaker.'); }
function validateProjection(projection: WorkflowReadinessProjection): void { validateDecision(projection); if (!projection.projectionId.trim() || !projection.projectedAt || (projection.outcome === 'auto-dispatch' && !projection.schedulingHint)) throw new WorkflowTargetContractError('WORKFLOW_READINESS_PROJECTION_INVALID', 'Workflow queueing requires a persisted auto-dispatch projection with a scheduling hint.'); }
function validRef(ref: QualifiedRecordVersionRef): boolean { return Boolean(ref.namespace?.trim() && ref.logicalId?.trim() && ref.recordId?.trim() && Number.isInteger(ref.version) && ref.version > 0); }
function validDigest(value: string): boolean { return /^sha256:[0-9a-f]{64}$/.test(value); }
function targetParams(target: WorkflowTarget): unknown[] { return [target.providerId, target.target.namespace, target.target.logicalId, target.target.recordId, target.target.version]; }
function targetKey(target: WorkflowTarget): string { return `workflow-projection:target:${targetParams(target).join(':')}`; }
function scopeKey(target: WorkflowTarget): string { const repository = target.repositoryScope.repository; return `workflow-projection:scope:${repository.namespace}:${repository.logicalId}:${repository.recordId}:${repository.version}:${target.repositoryScope.branch}`; }
async function lock(tx: { query<T = unknown>(sql: string, params?: unknown[]): Promise<T[]> }, keys: readonly string[]): Promise<void> { for (const key of keys) await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [key]); }
function toProjection(row: ProjectionRow, repositoryScope: WorkflowTarget['repositoryScope']): WorkflowReadinessProjection { const target: WorkflowTarget = Object.freeze({ providerId: row.provider_id, providerVersion: row.provider_version, target: Object.freeze({ namespace: row.target_namespace, logicalId: row.target_logical_id, recordId: row.target_record_id, version: row.target_version }), versionDigest: row.target_version_digest, repositoryScope, ...(row.execution_requirement ? { executionRequirement: row.execution_requirement } : {}) }); return Object.freeze({ projectionId: String(row.projection_id), target, outcome: row.outcome, inputDigest: row.input_digest, policy: Object.freeze({ id: row.policy_id, version: row.policy_version }), evaluator: Object.freeze({ id: row.evaluator_id, version: row.evaluator_version }), reasons: row.reasons as WorkflowReadinessDecision['reasons'], inference: (row.inference ?? undefined) as WorkflowReadinessDecision['inference'], ...(row.execution_requirement ? { executionRequirement: row.execution_requirement } : {}), schedulingHint: row.scheduling_priority === null ? undefined : Object.freeze({ priority: row.scheduling_priority, tieBreaker: row.scheduling_tie_breaker! }), projectedAt: new Date(row.projected_at).toISOString() }); }
function toQueue(row: QueueRow): WorkflowQueueEntry { const scope = Object.freeze({ repository: Object.freeze({ namespace: row.repository_namespace, logicalId: row.repository_logical_id, recordId: row.repository_record_id, version: row.repository_version }), branch: row.repository_branch }); const projection = toProjection(row, scope); return Object.freeze({ projection, orderKey: Object.freeze([row.priority, row.tie_breaker] as const), queuedAt: new Date(row.queued_at).toISOString() }); }
