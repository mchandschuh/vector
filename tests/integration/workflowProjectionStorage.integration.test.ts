import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import type { VdbResolvedConfig } from '../../src/core/config/configTypes.js';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.js';
import type { WorkflowReadinessDecision, WorkflowTarget } from '../../src/core/workflow/contracts.js';
import { PostgresWorkflowProjectionRepository } from '../../src/core/workflow/PostgresWorkflowProjectionRepository.js';
import { PostgresWorkflowTargetRegistrationRepository } from '../../src/core/workflow/PostgresWorkflowTargetRegistrationRepository.js';
import { WorkflowReconciliationService } from '../../src/core/workflow/WorkflowReconciliationService.js';

const skip = process.env.SKIP_INTEGRATION_TESTS === '1';
const namespace = `workflow-projection-${Date.now()}_${process.pid}`;
const digest = `sha256:${'c'.repeat(64)}` as const;
const config: VdbResolvedConfig = { provider: 'postgresql', database: { host: process.env.VDB_DB_HOST || 'localhost', port: Number(process.env.VDB_DB_PORT || 5432), database: process.env.VDB_DB_NAME || 'vdb_test', user: process.env.VDB_DB_USER || 'postgres', password: process.env.VDB_DB_PASSWORD || '', ssl: process.env.VDB_DB_SSL === 'true' }, embedding: { provider: 'openrouter', model: 'test', apiKey: 'test', dimensions: 1536 }, logging: { level: 'info', format: 'text' }, resolvedAt: new Date() };

function target(name: string, repository = 'repository'): WorkflowTarget {
  return { providerId: 'test.workflow-projection', providerVersion: '1.0.0', target: { namespace, logicalId: name, recordId: `${name}-v1`, version: 1 }, versionDigest: digest, repositoryScope: { repository: { namespace, logicalId: repository, recordId: `${repository}-v1`, version: 1 }, branch: 'main' } };
}
function decision(value: WorkflowTarget, priority = 10, inputDigest = digest): WorkflowReadinessDecision {
  return { target: value, ...(value.executionRequirement ? { executionRequirement: value.executionRequirement } : {}), outcome: 'auto-dispatch', inputDigest, policy: { id: 'test-policy', version: '1' }, evaluator: { id: 'test-evaluator', version: '1' }, reasons: [], schedulingHint: { priority, tieBreaker: value.target.logicalId } };
}

const executionRequirement = {
  requirementVersion: '1',
  requirementDigest: digest,
  profileId: 'test.profile@1',
  profileDeclarationVersion: 1,
  requiredCapabilityIds: ['cap.test.execute'],
  providerId: 'test.workflow-projection',
  providerVersion: '1.0.0',
} as const;

(skip ? describe.skip : describe)('generic Workflow durable projection storage (P6-05 Commit 5A)', () => {
  let storage: PostgresStorageProvider;
  let repository: PostgresWorkflowProjectionRepository;

  async function register(value: WorkflowTarget): Promise<void> {
    await storage.execute(`INSERT INTO workflow_target_registrations (provider_id, provider_version, target_namespace, target_logical_id, target_record_id, target_version, version_digest, repository_namespace, repository_logical_id, repository_record_id, repository_version, repository_branch, execution_requirement, source_idempotency_key)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14)`, [value.providerId, value.providerVersion, value.target.namespace, value.target.logicalId, value.target.recordId, value.target.version, value.versionDigest, value.repositoryScope.repository.namespace, value.repositoryScope.repository.logicalId, value.repositoryScope.repository.recordId, value.repositoryScope.repository.version, value.repositoryScope.branch, value.executionRequirement ? JSON.stringify(value.executionRequirement) : null, `${value.target.logicalId}-source`]);
  }
  async function project(value: WorkflowTarget, priority = 10) { return repository.storeProjection(decision(value, priority)); }

  beforeAll(async () => {
    storage = new PostgresStorageProvider(config);
    await storage.migrate();
    await storage.execute('INSERT INTO namespaces (name) VALUES ($1)', [namespace]);
    repository = new PostgresWorkflowProjectionRepository(storage);
  });
  beforeEach(async () => {
    await storage.execute('DELETE FROM workflow_queue WHERE target_namespace = $1', [namespace]);
    await storage.execute('DELETE FROM workflow_dirty_targets WHERE target_namespace = $1', [namespace]);
    await storage.execute('DELETE FROM workflow_attempt_operations WHERE attempt_id IN (SELECT attempt_id FROM workflow_attempts WHERE target_namespace = $1)', [namespace]);
    await storage.execute('DELETE FROM workflow_leases WHERE attempt_id IN (SELECT attempt_id FROM workflow_attempts WHERE target_namespace = $1)', [namespace]);
    await storage.execute('DELETE FROM workflow_attempts WHERE target_namespace = $1', [namespace]);
    await storage.execute('DELETE FROM workflow_readiness_projections WHERE target_namespace = $1', [namespace]);
    await storage.execute('DELETE FROM workflow_target_registrations WHERE target_namespace = $1', [namespace]);
  });
  afterAll(async () => {
    if (!storage) return;
    await storage.execute('DELETE FROM workflow_queue WHERE target_namespace = $1', [namespace]);
    await storage.execute('DELETE FROM workflow_dirty_targets WHERE target_namespace = $1', [namespace]);
    await storage.execute('DELETE FROM workflow_attempt_operations WHERE attempt_id IN (SELECT attempt_id FROM workflow_attempts WHERE target_namespace = $1)', [namespace]);
    await storage.execute('DELETE FROM workflow_leases WHERE attempt_id IN (SELECT attempt_id FROM workflow_attempts WHERE target_namespace = $1)', [namespace]);
    await storage.execute('DELETE FROM workflow_attempts WHERE target_namespace = $1', [namespace]);
    await storage.execute('DELETE FROM workflow_readiness_projections WHERE target_namespace = $1', [namespace]);
    await storage.execute('DELETE FROM workflow_target_registrations WHERE target_namespace = $1', [namespace]);
    await storage.execute('DELETE FROM namespaces WHERE name = $1', [namespace]);
    await expect(storage.query('SELECT name FROM namespaces WHERE name = $1', [namespace])).resolves.toEqual([]);
    await storage.close();
  });

  it('persists an exact dirty signal and immutable readiness projection, then replays migration safely', async () => {
    const value = target('one'); await register(value);
    await expect(repository.markDirty(value, { reasonCode: 'INPUT_CHANGED', changedRefs: [value.target] })).resolves.toMatchObject({ target: value, reasonCode: 'INPUT_CHANGED' });
    const stored = await project(value);
    await expect(repository.storeProjection(decision(value))).resolves.toMatchObject({ status: 'unchanged', projection: { projectionId: stored.projection.projectionId, inputDigest: decision(value).inputDigest } });
    await expect(storage.query<{ count: string }>('SELECT count(*)::text AS count FROM workflow_dirty_targets WHERE target_namespace = $1', [namespace])).resolves.toEqual([{ count: '1' }]);
    await expect(storage.query<{ count: string }>('SELECT count(*)::text AS count FROM workflow_readiness_projections WHERE target_namespace = $1', [namespace])).resolves.toEqual([{ count: '1' }]);
    await expect(storage.migrate()).resolves.toBeUndefined();
  });

  it('orders active entries by persisted priority and tie breaker while excluding a duplicate repository write scope', async () => {
    const earlier = target('alpha', 'repository-a'); const later = target('beta', 'repository-b'); const conflict = target('gamma', 'repository-a');
    await Promise.all([earlier, later, conflict].map(register));
    const [first, second, blocked] = await Promise.all([project(earlier, 2), project(later, 2), project(conflict, 1)]);
    await repository.enqueue(second.projection); await repository.enqueue(first.projection);
    await expect(repository.listQueue()).resolves.toMatchObject([{ orderKey: [2, 'alpha'], projection: { target: { target: earlier.target } } }, { orderKey: [2, 'beta'], projection: { target: { target: later.target } } }]);
    await expect(repository.enqueue(blocked.projection)).rejects.toMatchObject({ code: 'WORKFLOW_PROJECTION_CONFLICT', reasonCode: 'WORKFLOW_QUEUE_WRITE_SCOPE_ACTIVE' });
    // Named read-after-rejection proof: the rejected target has no active queue state.
    await expect(storage.query<{ count: string }>('SELECT count(*)::text AS count FROM workflow_queue WHERE target_namespace = $1 AND target_logical_id = $2 AND active', [namespace, conflict.target.logicalId])).resolves.toEqual([{ count: '0' }]);
  });

  it('removes a derived queue entry without deleting its immutable readiness projection', async () => {
    const value = target('removable'); await register(value); const stored = await project(value);
    await repository.enqueue(stored.projection); await repository.removeQueueEntry(value);
    await expect(repository.listQueue()).resolves.toEqual([]);
    await expect(storage.query<{ count: string }>('SELECT count(*)::text AS count FROM workflow_readiness_projections WHERE projection_id = $1', [stored.projection.projectionId])).resolves.toEqual([{ count: '1' }]);
  });

  it('rejects a second active queue entry for the same exact target and retains only the first entry', async () => {
    const value = target('deduplicated'); await register(value);
    const first = await project(value);
    const successor = await repository.storeProjection(decision(value, 11, `sha256:${'d'.repeat(64)}`));
    await repository.enqueue(first.projection);
    await expect(repository.enqueue(successor.projection)).rejects.toMatchObject({ code: 'WORKFLOW_PROJECTION_CONFLICT', reasonCode: 'WORKFLOW_QUEUE_TARGET_ACTIVE' });
    // Named read-after-rejection proof: no second active exact-target queue row was persisted.
    await expect(storage.query<{ count: string }>('SELECT count(*)::text AS count FROM workflow_queue WHERE target_namespace = $1 AND target_logical_id = $2 AND active', [namespace, value.target.logicalId])).resolves.toEqual([{ count: '1' }]);
  });

  it('reconciles registered targets into the queue, removes stale entries, and recovers queue state after restart', async () => {
    const ready = target('ready', 'repository-ready'); const stale = target('stale', 'repository-stale'); const held = target('held', 'repository-ready');
    await Promise.all([ready, stale, held].map(register));
    const decisions = new Map([[ready.target.logicalId, decision(ready, 2)], [stale.target.logicalId, { ...decision(stale, 3), outcome: 'stale' as const }], [held.target.logicalId, { ...decision(held, 1), outcome: 'blocked' as const }]]);
    const readiness = { evaluate: async (value: WorkflowTarget) => decisions.get(value.target.logicalId)!, findDirtyTargets: async () => [] };
    const reconciler = new WorkflowReconciliationService(new PostgresWorkflowTargetRegistrationRepository(storage), readiness, repository);
    await repository.markDirty(ready, { reasonCode: 'INPUT_CHANGED', changedRefs: [ready.target] });
    await repository.markDirty(stale, { reasonCode: 'INPUT_CHANGED', changedRefs: [stale.target] });
    await expect(reconciler.reconcileRegisteredTargets()).resolves.toEqual(expect.arrayContaining([{ target: `test.workflow-projection:${namespace}:ready:ready-v1:1`, queued: true }, { target: `test.workflow-projection:${namespace}:stale:stale-v1:1`, queued: false }, { target: `test.workflow-projection:${namespace}:held:held-v1:1`, queued: false }]));
    await expect(repository.listQueue()).resolves.toMatchObject([{ projection: { target: { target: ready.target } }, orderKey: [2, 'ready'] }]);
    await expect(storage.query<{ count: string }>('SELECT count(*)::text AS count FROM workflow_dirty_targets WHERE target_namespace = $1', [namespace])).resolves.toEqual([{ count: '0' }]);
    decisions.set(ready.target.logicalId, { ...decision(ready, 2, `sha256:${'e'.repeat(64)}`), outcome: 'stale' });
    await expect(reconciler.reconcileRegisteredTargets()).resolves.toEqual(expect.arrayContaining([{ target: `test.workflow-projection:${namespace}:ready:ready-v1:1`, queued: false }]));
    await expect(repository.listQueue()).resolves.toEqual([]);
    decisions.set(ready.target.logicalId, decision(ready, 2));
    const restarted = new WorkflowReconciliationService(new PostgresWorkflowTargetRegistrationRepository(storage), readiness, new PostgresWorkflowProjectionRepository(storage));
    await restarted.reconcileRegisteredTargets();
    await expect(repository.listQueue()).resolves.toMatchObject([{ projection: { target: { target: ready.target } } }]);
  });

  it('persists execution requirements through reconciliation for capability-aware claims', async () => {
    const value = { ...target('capability-required'), executionRequirement };
    await register(value);
    const readiness = { evaluate: async () => decision(value), findDirtyTargets: async () => [] };
    const reconciler = new WorkflowReconciliationService(new PostgresWorkflowTargetRegistrationRepository(storage), readiness, repository);

    await expect(reconciler.reconcileRegisteredTargets()).resolves.toEqual(expect.arrayContaining([{ target: `test.workflow-projection:${namespace}:capability-required:capability-required-v1:1`, queued: true }]));
    await expect(storage.query<{ execution_requirement: typeof executionRequirement }>('SELECT execution_requirement FROM workflow_readiness_projections WHERE target_namespace = $1 AND target_logical_id = $2', [namespace, value.target.logicalId])).resolves.toEqual([{ execution_requirement: executionRequirement }]);
    await expect(repository.listQueue()).resolves.toMatchObject([{ projection: { target: { executionRequirement } } }]);
  });

  it('does not re-enqueue an exact target after a terminal completed attempt', async () => {
    const value = target('terminal-completed'); await register(value);
    const stored = await project(value);
    await repository.enqueue(stored.projection);
    await storage.execute(`INSERT INTO workflow_attempts (attempt_id, projection_id, provider_id, target_namespace, target_logical_id, target_record_id, target_version, repository_namespace, repository_logical_id, repository_record_id, repository_version, repository_branch, worker_instance, source_idempotency_key, state, finished_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'completed',NOW())`, [`${namespace}-completed-attempt`, stored.projection.projectionId, value.providerId, value.target.namespace, value.target.logicalId, value.target.recordId, value.target.version, value.repositoryScope.repository.namespace, value.repositoryScope.repository.logicalId, value.repositoryScope.repository.recordId, value.repositoryScope.repository.version, value.repositoryScope.branch, 'terminal-worker', `${namespace}:terminal-completed`]);

    await expect(repository.reconcile(decision(value))).resolves.toMatchObject({ projection: { target: { target: value.target } } });
    await expect(repository.listQueue()).resolves.toEqual([]);
  });
});