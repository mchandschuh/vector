import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import type { VdbResolvedConfig } from '../../src/core/config/configTypes.js';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.js';
import type { WorkflowReadinessDecision, WorkflowTarget } from '../../src/core/workflow/contracts.js';
import { PostgresWorkflowAttemptRepository } from '../../src/core/workflow/PostgresWorkflowAttemptRepository.js';
import { PostgresWorkflowProjectionRepository } from '../../src/core/workflow/PostgresWorkflowProjectionRepository.js';

const skip = process.env.SKIP_INTEGRATION_TESTS === '1';
const namespace = `workflow-lease-${Date.now()}_${process.pid}`;
const digest = `sha256:${'f'.repeat(64)}` as const;
const config: VdbResolvedConfig = { provider: 'postgresql', database: { host: process.env.VDB_DB_HOST || 'localhost', port: Number(process.env.VDB_DB_PORT || 5432), database: process.env.VDB_DB_NAME || 'vdb_test', user: process.env.VDB_DB_USER || 'postgres', password: process.env.VDB_DB_PASSWORD || '', ssl: process.env.VDB_DB_SSL === 'true' }, embedding: { provider: 'openrouter', model: 'test', apiKey: 'test', dimensions: 1536 }, logging: { level: 'info', format: 'text' }, resolvedAt: new Date() };

function target(name: string): WorkflowTarget { return { providerId: 'test.workflow-lease', providerVersion: '1', target: { namespace, logicalId: name, recordId: `${name}-v1`, version: 1 }, versionDigest: digest }; }
function decision(value: WorkflowTarget, priority = 1): WorkflowReadinessDecision { return { target: value, outcome: 'auto-dispatch', inputDigest: digest, policy: { id: 'policy', version: '1' }, evaluator: { id: 'evaluator', version: '1' }, reasons: [], schedulingHint: { priority, tieBreaker: value.target.logicalId } }; }

(skip ? describe.skip : describe)('generic Workflow durable attempt and lease storage (P6-06 Commit 6A)', () => {
  let storage: PostgresStorageProvider; let projections: PostgresWorkflowProjectionRepository; let attempts: PostgresWorkflowAttemptRepository;
  async function seed(value: WorkflowTarget, priority = 1): Promise<void> {
    await storage.execute(`INSERT INTO workflow_target_registrations (provider_id, provider_version, target_namespace, target_logical_id, target_record_id, target_version, version_digest, source_idempotency_key) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, [value.providerId, value.providerVersion, value.target.namespace, value.target.logicalId, value.target.recordId, value.target.version, value.versionDigest, `source-${value.target.logicalId}`]);
    await projections.enqueue((await projections.storeProjection(decision(value, priority))).projection);
  }
  async function claim(worker: string, source: string) { return attempts.claimNextLegacy({ workerInstance: worker, sourceIdempotencyKey: source, leaseDurationMs: 60_000 }, async () => true); }

  beforeAll(async () => { storage = new PostgresStorageProvider(config); await storage.migrate(); await storage.execute('INSERT INTO namespaces (name) VALUES ($1)', [namespace]); projections = new PostgresWorkflowProjectionRepository(storage); attempts = new PostgresWorkflowAttemptRepository(storage); });
  beforeEach(async () => { await storage.execute('DELETE FROM workflow_attempt_operations WHERE attempt_id IN (SELECT attempt_id FROM workflow_attempts WHERE target_namespace = $1)', [namespace]); await storage.execute('DELETE FROM workflow_leases WHERE attempt_id IN (SELECT attempt_id FROM workflow_attempts WHERE target_namespace = $1)', [namespace]); await storage.execute('DELETE FROM workflow_attempts WHERE target_namespace = $1', [namespace]); await storage.execute('DELETE FROM workflow_queue WHERE target_namespace = $1', [namespace]); await storage.execute('DELETE FROM workflow_readiness_projections WHERE target_namespace = $1', [namespace]); await storage.execute('DELETE FROM workflow_target_registrations WHERE target_namespace = $1', [namespace]); });
  afterAll(async () => { if (storage) { await storage.execute('DELETE FROM workflow_attempt_operations WHERE attempt_id IN (SELECT attempt_id FROM workflow_attempts WHERE target_namespace = $1)', [namespace]); await storage.execute('DELETE FROM workflow_leases WHERE attempt_id IN (SELECT attempt_id FROM workflow_attempts WHERE target_namespace = $1)', [namespace]); await storage.execute('DELETE FROM workflow_attempts WHERE target_namespace = $1', [namespace]); await storage.execute('DELETE FROM workflow_queue WHERE target_namespace = $1', [namespace]); await storage.execute('DELETE FROM workflow_dirty_targets WHERE target_namespace = $1', [namespace]); await storage.execute('DELETE FROM workflow_readiness_projections WHERE target_namespace = $1', [namespace]); await storage.execute('DELETE FROM workflow_target_registrations WHERE target_namespace = $1', [namespace]); await storage.execute('DELETE FROM namespaces WHERE name = $1', [namespace]); await storage.close(); } });

  it('claims one deterministic queue entry atomically, preserves the source retry receipt, and removes only its active queue entry', async () => {
    await seed(target('later'), 2); await seed(target('first'), 1);
    const first = await claim('worker-a', 'claim-a'); const repeat = await claim('worker-a', 'claim-a');
    expect(first).toMatchObject({ status: 'created', attempt: { state: 'leased', workerInstance: 'worker-a', queueEntry: { projection: { target: { target: { logicalId: 'first' } } } } } });
    expect(repeat).toMatchObject({ status: 'unchanged', attempt: { attemptId: first?.attempt.attemptId }, capability: { claimToken: first?.capability.claimToken } });
    await expect(projections.listQueue()).resolves.toMatchObject([{ projection: { target: { target: { logicalId: 'later' } } } }]);
  });

  it('leases two distinct targets at the same time and keeps one active attempt per target', async () => {
    await seed(target('parallel-a'), 1); await seed(target('parallel-b'), 2);
    const first = await claim('worker-a', 'claim-a'); const second = await claim('worker-b', 'claim-b');
    expect(first).toMatchObject({ status: 'created', attempt: { state: 'leased', queueEntry: { projection: { target: { target: { logicalId: 'parallel-a' } } } } } });
    expect(second).toMatchObject({ status: 'created', attempt: { state: 'leased', queueEntry: { projection: { target: { target: { logicalId: 'parallel-b' } } } } } });
    await expect(storage.query<{ count: string }>('SELECT count(*)::text AS count FROM workflow_attempts WHERE target_namespace = $1 AND state = $2', [namespace, 'leased'])).resolves.toEqual([{ count: '2' }]);
    await expect(claim('worker-c', 'claim-c')).resolves.toBeNull();
    await expect(storage.execute(`INSERT INTO workflow_attempts (attempt_id, projection_id, provider_id, target_namespace, target_logical_id, target_record_id, target_version, worker_instance, source_idempotency_key, state)
      SELECT 'duplicate-active', projection_id, provider_id, target_namespace, target_logical_id, target_record_id, target_version, 'worker-c', 'duplicate-active', 'leased' FROM workflow_attempts WHERE attempt_id = $1`, [first!.attempt.attemptId])).rejects.toMatchObject({ code: '23505', constraint: 'uq_workflow_attempt_active_target' });
  });

  it('allows one competing claimant for one queue entry and leaves no duplicate durable lease or attempt', async () => {
    await seed(target('contended'));
    const results = await Promise.all([claim('worker-a', 'claim-a'), claim('worker-b', 'claim-b')]);
    expect(results.filter(Boolean)).toHaveLength(1);
    await expect(storage.query<{ count: string }>('SELECT count(*)::text AS count FROM workflow_attempts WHERE target_namespace = $1 AND state = $2', [namespace, 'leased'])).resolves.toEqual([{ count: '1' }]);
    await expect(storage.query<{ count: string }>('SELECT count(*)::text AS count FROM workflow_leases l JOIN workflow_attempts a ON a.attempt_id = l.attempt_id WHERE a.target_namespace = $1 AND l.active', [namespace])).resolves.toEqual([{ count: '1' }]);
  });

  it('rejects a stale token without changing the leased attempt, then persists an idempotent completion', async () => {
    await seed(target('fenced')); const receipt = (await claim('worker-a', 'claim-a'))!;
    await expect(attempts.heartbeat({ capability: { ...receipt.capability, claimToken: 'stale-token' }, sourceIdempotencyKey: 'heartbeat-stale', leaseDurationMs: 60_000 })).rejects.toMatchObject({ code: 'WORKFLOW_LEASE_INVALID', reasonCode: 'WORKFLOW_LEASE_TOKEN_STALE' });
    // Named read-after-rejection proof: the original lease is still active and leased.
    await expect(attempts.getAttempt(receipt.attempt.attemptId)).resolves.toMatchObject({ state: 'leased' });
    await expect(attempts.complete({ capability: receipt.capability, sourceIdempotencyKey: 'complete-a' })).resolves.toMatchObject({ state: 'completed' });
    await expect(attempts.complete({ capability: receipt.capability, sourceIdempotencyKey: 'complete-a' })).resolves.toMatchObject({ state: 'completed' });
  });

  it('revalidates before claim without persisting an attempt and reclaims a crash-expired lease without replaying executed-not-recorded state', async () => {
    await seed(target('blocked-at-claim'));
    await expect(attempts.claimNextLegacy({ workerInstance: 'worker-a', sourceIdempotencyKey: 'reject', leaseDurationMs: 60_000 }, async () => false)).rejects.toMatchObject({ code: 'WORKFLOW_CLAIM_CONFLICT', reasonCode: 'WORKFLOW_CLAIM_REVALIDATION_REJECTED' });
    await expect(storage.query<{ count: string }>('SELECT count(*)::text AS count FROM workflow_attempts WHERE target_namespace = $1', [namespace])).resolves.toEqual([{ count: '0' }]);
    const original = (await claim('worker-a', 'claim-a'))!; await storage.execute("UPDATE workflow_leases SET expires_at = NOW() - INTERVAL '1 second' WHERE lease_id = $1", [original.capability.leaseId]);
    await expect(attempts.reapExpired()).resolves.toEqual([original.attempt.attemptId]);
    await expect(claim('worker-b', 'claim-b')).resolves.toMatchObject({ status: 'created', attempt: { workerInstance: 'worker-b', state: 'leased' } });
  });
});