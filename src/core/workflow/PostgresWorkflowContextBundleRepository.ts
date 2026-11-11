import { randomUUID } from 'node:crypto';

import type { StorageProvider } from '../contracts/StorageProvider.js';
import type { WorkflowAttempt, WorkflowContextBundle, WorkflowContextBundleRepository, WorkflowLeaseCapability } from './contracts.js';
import { WorkflowContextCompilationError } from './errors.js';

type Row = { bundle_id: string; attempt_id: string; lease_id: string; provider_id: string; provider_version: string; target_namespace: string; target_logical_id: string; target_record_id: string; target_version: number; target_version_digest: `sha256:${string}`; repository_namespace: string; repository_logical_id: string; repository_record_id: string; repository_version: number; repository_branch: string; package_ref: unknown; policy_ref: unknown; input_refs: unknown; input_digest: `sha256:${string}`; selection_watermark: string; compiler_id: string; compiler_version: string; omissions: unknown; redactions: unknown; inference: unknown; rendered_prompt_digest: `sha256:${string}`; created_at: string; };
type AttemptRow = { attempt_id: string; lease_id: string; claim_token: string; worker_instance: string; expires_at: string; state: WorkflowAttempt['state']; };

/** Generic PostgreSQL store for safe immutable bundle receipts and token-fenced lease reads. */
export class PostgresWorkflowContextBundleRepository implements WorkflowContextBundleRepository {
  constructor(private readonly storage: Pick<StorageProvider, 'query' | 'withTransaction'>, private readonly attempts: Pick<{ getAttempt(attemptId: string): Promise<WorkflowAttempt | null> }, 'getAttempt'>) {}

  async getActiveAttempt(capability: WorkflowLeaseCapability): Promise<WorkflowAttempt> {
    const rows = await this.storage.query<AttemptRow>(`SELECT a.attempt_id, l.lease_id, l.claim_token, l.worker_instance, l.expires_at, a.state
      FROM workflow_attempts a JOIN workflow_leases l ON l.attempt_id = a.attempt_id
      WHERE a.attempt_id = $1`, [capability.attemptId]);
    const row = rows[0];
    if (!row || row.lease_id !== capability.leaseId || row.claim_token !== capability.claimToken || row.worker_instance !== capability.workerInstance || row.state !== 'leased' || new Date(row.expires_at).getTime() <= Date.now()) throw new WorkflowContextCompilationError('WORKFLOW_CONTEXT_LEASE_INVALID', 'Workflow context compilation requires the current active lease capability.');
    const attempt = await this.attempts.getAttempt(capability.attemptId);
    if (!attempt) throw new WorkflowContextCompilationError('WORKFLOW_CONTEXT_LEASE_INVALID', 'Workflow context compilation could not resolve the leased attempt.');
    return attempt;
  }

  async store(bundle: Omit<WorkflowContextBundle, 'bundleId' | 'createdAt'>, capability: WorkflowLeaseCapability): Promise<WorkflowContextBundle> {
    return this.storage.withTransaction(async (tx) => {
      const active = await tx.query<AttemptRow>(`SELECT a.attempt_id, l.lease_id, l.claim_token, l.worker_instance, l.expires_at, a.state
        FROM workflow_attempts a JOIN workflow_leases l ON l.attempt_id = a.attempt_id
        WHERE a.attempt_id = $1 FOR UPDATE OF a, l`, [capability.attemptId]);
      const lease = active[0];
      if (!lease || lease.lease_id !== capability.leaseId || lease.claim_token !== capability.claimToken || lease.worker_instance !== capability.workerInstance || lease.state !== 'leased' || new Date(lease.expires_at).getTime() <= Date.now()) throw new WorkflowContextCompilationError('WORKFLOW_CONTEXT_LEASE_INVALID', 'Workflow context bundle storage requires the current active lease capability.');
      const existing = await tx.query<Row>('SELECT * FROM workflow_context_bundles WHERE attempt_id = $1', [bundle.attemptId]);
      if (existing[0]) return toBundle(existing[0]);
      const target = bundle.target.target;
      const repository = bundle.target.repositoryScope.repository;
      const rows = await tx.query<Row>(`INSERT INTO workflow_context_bundles (bundle_id, attempt_id, lease_id, provider_id, provider_version, target_namespace, target_logical_id, target_record_id, target_version, target_version_digest, repository_namespace, repository_logical_id, repository_record_id, repository_version, repository_branch, package_ref, policy_ref, input_refs, input_digest, selection_watermark, compiler_id, compiler_version, omissions, redactions, inference, rendered_prompt_digest)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16::jsonb,$17::jsonb,$18::jsonb,$19,$20,$21,$22,$23::jsonb,$24::jsonb,$25::jsonb,$26) RETURNING *`, [randomUUID(), bundle.attemptId, bundle.leaseId, bundle.target.providerId, bundle.target.providerVersion, target.namespace, target.logicalId, target.recordId, target.version, bundle.target.versionDigest, repository.namespace, repository.logicalId, repository.recordId, repository.version, bundle.target.repositoryScope.branch, JSON.stringify(bundle.packageRef), JSON.stringify(bundle.policyRef), JSON.stringify(bundle.inputRefs), bundle.inputDigest, bundle.selectionWatermark, bundle.compiler.id, bundle.compiler.version, JSON.stringify(bundle.omissions), JSON.stringify(bundle.redactions), JSON.stringify(bundle.inference), bundle.renderedPromptDigest]);
      return toBundle(rows[0]);
    });
  }

  async get(attemptId: string): Promise<WorkflowContextBundle | null> { const rows = await this.storage.query<Row>('SELECT * FROM workflow_context_bundles WHERE attempt_id = $1', [attemptId]); return rows[0] ? toBundle(rows[0]) : null; }
}

function toBundle(row: Row): WorkflowContextBundle { return Object.freeze({ bundleId: row.bundle_id, attemptId: row.attempt_id, leaseId: row.lease_id, target: Object.freeze({ providerId: row.provider_id, providerVersion: row.provider_version, target: Object.freeze({ namespace: row.target_namespace, logicalId: row.target_logical_id, recordId: row.target_record_id, version: row.target_version }), versionDigest: row.target_version_digest, repositoryScope: Object.freeze({ repository: Object.freeze({ namespace: row.repository_namespace, logicalId: row.repository_logical_id, recordId: row.repository_record_id, version: row.repository_version }), branch: row.repository_branch }) }), packageRef: row.package_ref as WorkflowContextBundle['packageRef'], policyRef: row.policy_ref as WorkflowContextBundle['policyRef'], inputRefs: Object.freeze(row.input_refs as WorkflowContextBundle['inputRefs']), inputDigest: row.input_digest, selectionWatermark: row.selection_watermark, compiler: Object.freeze({ id: row.compiler_id, version: row.compiler_version }), omissions: Object.freeze(row.omissions as WorkflowContextBundle['omissions']), redactions: Object.freeze(row.redactions as WorkflowContextBundle['redactions']), inference: Object.freeze(row.inference as WorkflowContextBundle['inference']), renderedPromptDigest: row.rendered_prompt_digest, createdAt: new Date(row.created_at).toISOString() }); }