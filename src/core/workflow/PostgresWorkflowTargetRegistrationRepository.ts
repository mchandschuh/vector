import type { StorageProvider } from '../contracts/StorageProvider.js';
import type { QualifiedRecordVersionRef } from '../relationships/references.js';
import type { WorkflowTarget, WorkflowTargetRegistration, WorkflowTargetRegistrationReceipt, WorkflowTargetRegistrationRepository } from './contracts.js';
import { WorkflowTargetRegistrationConflictError } from './errors.js';

type RegistrationRow = {
  provider_id: string; provider_version: string; target_namespace: string; target_logical_id: string; target_record_id: string; target_version: number;
  version_digest: `sha256:${string}`; repository_namespace: string; repository_logical_id: string; repository_record_id: string; repository_version: number; repository_branch: string;
  execution_requirement: WorkflowTarget['executionRequirement']; source_idempotency_key: string; registered_at: string;
};

/** Core PostgreSQL storage for generic durable Workflow target registrations. */
export class PostgresWorkflowTargetRegistrationRepository implements WorkflowTargetRegistrationRepository {
  constructor(private readonly storage: Pick<StorageProvider, 'query' | 'withTransaction'>) {}

  async register(target: WorkflowTarget, sourceIdempotencyKey: string): Promise<WorkflowTargetRegistrationReceipt> {
    return this.storage.withTransaction(async (tx) => {
      return this.registerInTransaction(tx, target, sourceIdempotencyKey);
    });
  }

  async registerInTransaction(tx: { query<T = unknown>(sql: string, params?: unknown[]): Promise<T[]> }, target: WorkflowTarget, sourceIdempotencyKey: string): Promise<WorkflowTargetRegistrationReceipt> {
    await lockRegistrationIdentities(tx, target, sourceIdempotencyKey);
    const existingByKey = await tx.query<RegistrationRow>('SELECT * FROM workflow_target_registrations WHERE provider_id = $1 AND source_idempotency_key = $2', [target.providerId, sourceIdempotencyKey]);
    if (existingByKey[0]) { const existing = toRegistration(existingByKey[0]); if (sameTarget(existing, target)) return Object.freeze({ status: 'unchanged', registration: existing }); throw new WorkflowTargetRegistrationConflictError(); }
    const existingByTarget = await tx.query<RegistrationRow>('SELECT * FROM workflow_target_registrations WHERE provider_id = $1 AND target_namespace = $2 AND target_logical_id = $3 AND target_record_id = $4 AND target_version = $5', [target.providerId, target.target.namespace, target.target.logicalId, target.target.recordId, target.target.version]);
    if (existingByTarget[0]) { const existing = toRegistration(existingByTarget[0]); if (sameTarget(existing, target)) return Object.freeze({ status: 'unchanged', registration: existing }); throw new WorkflowTargetRegistrationConflictError(); }
    const rows = await tx.query<RegistrationRow>(`INSERT INTO workflow_target_registrations (provider_id, provider_version, target_namespace, target_logical_id, target_record_id, target_version, version_digest, repository_namespace, repository_logical_id, repository_record_id, repository_version, repository_branch, execution_requirement, source_idempotency_key) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14) RETURNING *`, [target.providerId, target.providerVersion, target.target.namespace, target.target.logicalId, target.target.recordId, target.target.version, target.versionDigest, target.repositoryScope.repository.namespace, target.repositoryScope.repository.logicalId, target.repositoryScope.repository.recordId, target.repositoryScope.repository.version, target.repositoryScope.branch, target.executionRequirement ? JSON.stringify(target.executionRequirement) : null, sourceIdempotencyKey]);
    return Object.freeze({ status: 'created', registration: toRegistration(rows[0]) });
  }

  async get(providerId: string, target: QualifiedRecordVersionRef): Promise<WorkflowTargetRegistration | null> {
    const rows = await this.storage.query<RegistrationRow>('SELECT * FROM workflow_target_registrations WHERE provider_id = $1 AND target_namespace = $2 AND target_logical_id = $3 AND target_record_id = $4 AND target_version = $5', [providerId, target.namespace, target.logicalId, target.recordId, target.version]);
    return rows[0] ? toRegistration(rows[0]) : null;
  }

  async list(): Promise<readonly WorkflowTargetRegistration[]> {
    const rows = await this.storage.query<RegistrationRow>('SELECT * FROM workflow_target_registrations ORDER BY provider_id, target_namespace, target_logical_id, target_record_id, target_version');
    return rows.map(toRegistration);
  }
}

async function lockRegistrationIdentities(tx: { query<T = unknown>(sql: string, params?: unknown[]): Promise<T[]> }, target: WorkflowTarget, sourceIdempotencyKey: string): Promise<void> {
  const identities = [
    `workflow-target:source:${target.providerId}:${sourceIdempotencyKey}`,
    `workflow-target:exact:${target.providerId}:${target.target.namespace}:${target.target.logicalId}:${target.target.recordId}:${target.target.version}`,
  ].sort();
  for (const identity of identities) await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [identity]);
}

function sameTarget(existing: WorkflowTargetRegistration, target: WorkflowTarget): boolean {
  return existing.providerVersion === target.providerVersion && existing.versionDigest === target.versionDigest
    && sameRef(existing.target, target.target) && existing.repositoryScope.branch === target.repositoryScope.branch
    && sameRef(existing.repositoryScope.repository, target.repositoryScope.repository);
}
function sameRef(left: QualifiedRecordVersionRef, right: QualifiedRecordVersionRef): boolean { return left.namespace === right.namespace && left.logicalId === right.logicalId && left.recordId === right.recordId && left.version === right.version; }
function toRegistration(row: RegistrationRow): WorkflowTargetRegistration {
  return Object.freeze({ providerId: row.provider_id, providerVersion: row.provider_version, target: Object.freeze({ namespace: row.target_namespace, logicalId: row.target_logical_id, recordId: row.target_record_id, version: row.target_version }), versionDigest: row.version_digest, repositoryScope: Object.freeze({ repository: Object.freeze({ namespace: row.repository_namespace, logicalId: row.repository_logical_id, recordId: row.repository_record_id, version: row.repository_version }), branch: row.repository_branch }), ...(row.execution_requirement ? { executionRequirement: row.execution_requirement } : {}), sourceIdempotencyKey: row.source_idempotency_key, registeredAt: new Date(row.registered_at).toISOString() });
}