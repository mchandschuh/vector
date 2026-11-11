import type { StorageProvider } from '../contracts/StorageProvider.js';
import type { WorkflowConditionNotificationReceipt, WorkflowConditionNotificationRepository, WorkflowConditionSatisfiedRequest } from './contracts.js';
import { WorkflowConditionNotificationConflictError } from './errors.js';

type Row = { provider_id: string; source_authority: string; source_idempotency_key: string; request_digest: `sha256:${string}`; target_namespace: string; target_logical_id: string; target_record_id: string; target_version: number; condition_id: string; condition_version: string; condition_digest: `sha256:${string}`; reason_code: string; affected_targets: unknown; recorded_at: string };

export class PostgresWorkflowConditionNotificationRepository implements WorkflowConditionNotificationRepository {
  constructor(private readonly storage: Pick<StorageProvider, 'query' | 'withTransaction'>) {}
  async record(request: WorkflowConditionSatisfiedRequest & { readonly requestDigest: `sha256:${string}`; readonly affectedTargets: readonly WorkflowConditionSatisfiedRequest['target'][] }): Promise<WorkflowConditionNotificationReceipt> {
    return this.storage.withTransaction(async (tx) => {
      await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`workflow-condition-notification:${request.providerId}:${request.sourceAuthority}:${request.sourceIdempotencyKey}`]);
      const existing = await tx.query<Row>('SELECT * FROM workflow_condition_notifications WHERE provider_id = $1 AND source_authority = $2 AND source_idempotency_key = $3', [request.providerId, request.sourceAuthority, request.sourceIdempotencyKey]);
      if (existing[0]) { if (existing[0].request_digest !== request.requestDigest) throw new WorkflowConditionNotificationConflictError('WORKFLOW_CONDITION_NOTIFICATION_SOURCE_CONFLICT'); return toReceipt(existing[0], 'unchanged'); }
      const rows = await tx.query<Row>(`INSERT INTO workflow_condition_notifications (provider_id,source_authority,source_idempotency_key,request_digest,target_namespace,target_logical_id,target_record_id,target_version,condition_id,condition_version,condition_digest,reason_code,changed_refs,affected_targets) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14::jsonb) RETURNING *`, [request.providerId, request.sourceAuthority, request.sourceIdempotencyKey, request.requestDigest, request.target.namespace, request.target.logicalId, request.target.recordId, request.target.version, request.condition.conditionId, request.condition.conditionVersion, request.condition.conditionDigest, request.reasonCode, JSON.stringify(request.changedRefs), JSON.stringify(request.affectedTargets)]);
      return toReceipt(rows[0], 'created');
    });
  }
}
function toReceipt(row: Row, status: 'created' | 'unchanged'): WorkflowConditionNotificationReceipt { return Object.freeze({ status, providerId: row.provider_id, target: Object.freeze({ namespace: row.target_namespace, logicalId: row.target_logical_id, recordId: row.target_record_id, version: row.target_version }), condition: Object.freeze({ conditionId: row.condition_id, conditionVersion: row.condition_version, conditionDigest: row.condition_digest }), affectedTargets: Object.freeze(row.affected_targets as WorkflowConditionSatisfiedRequest['target'][]), requestDigest: row.request_digest, recordedAt: new Date(row.recorded_at).toISOString() }); }