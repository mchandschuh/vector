import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import type { VdbResolvedConfig } from '../../src/core/config/configTypes.js';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.js';
import type { WorkflowClaimReceipt, WorkflowClaimRequest, WorkflowReadinessDecision, WorkflowReadinessFacade, WorkflowTarget } from '../../src/core/workflow/contracts.js';
import { PostgresWorkflowAttemptRepository } from '../../src/core/workflow/PostgresWorkflowAttemptRepository.js';
import { PostgresWorkflowProjectionRepository } from '../../src/core/workflow/PostgresWorkflowProjectionRepository.js';
import { PostgresWorkflowTargetRegistrationRepository } from '../../src/core/workflow/PostgresWorkflowTargetRegistrationRepository.js';
import { WorkflowLeaseService } from '../../src/core/workflow/WorkflowLeaseService.js';
import { WorkflowReconciliationService } from '../../src/core/workflow/WorkflowReconciliationService.js';
import { WorkflowRunnerControlService, type WorkflowRunnerClaimReceipt } from '../../src/core/workflow/WorkflowRunnerControlService.js';

const skip = process.env.SKIP_INTEGRATION_TESTS === '1';
const namespace = `workflow-claim-integrity-${Date.now()}_${process.pid}`;
const providerId = 'test.workflow-claim-integrity';
const versionDigest = `sha256:${'a'.repeat(64)}` as const;
const readyDigest = `sha256:${'b'.repeat(64)}` as const;
const staleDigest = `sha256:${'c'.repeat(64)}` as const;
const config: VdbResolvedConfig = { provider: 'postgresql', database: { host: process.env.VDB_DB_HOST || '127.0.0.1', port: Number(process.env.VDB_DB_PORT || 5432), database: process.env.VDB_DB_NAME || 'vdb_test', user: process.env.VDB_DB_USER || 'vdb', password: process.env.VDB_DB_PASSWORD || '', ssl: process.env.VDB_DB_SSL === 'true' }, embedding: { provider: 'openrouter', model: 'test', apiKey: 'test', dimensions: 1536 }, logging: { level: 'error', format: 'text' }, resolvedAt: new Date(), cwd: process.cwd() } as VdbResolvedConfig;

/** The claim of the request omits the worker-capability filter, and the control service has no legacy path: its claim goes to claimNextLegacy. */
class LegacyClaimLeaseService extends WorkflowLeaseService {
  override claimNext(request: WorkflowClaimRequest): Promise<WorkflowClaimReceipt | null> { return this.claimNextLegacy(request); }
}

type Stub = { outcome: string; inputDigest: `sha256:${string}`; priority: number };

(skip ? describe.skip : describe)('Workflow claim queue integrity: stale entries and finished work', () => {
  let storage: PostgresStorageProvider; let projections: PostgresWorkflowProjectionRepository; let attempts: PostgresWorkflowAttemptRepository; let control: WorkflowRunnerControlService;
  const stubs = new Map<string, Stub>(); const registered: string[] = []; let counter = 0;

  const target = (name: string): WorkflowTarget => ({ providerId, providerVersion: '1', target: { namespace, logicalId: name, recordId: `${name}-v1`, version: 1 }, versionDigest });
  const refs = (names: readonly string[] = registered) => names.map((name) => target(name).target);
  const readiness: WorkflowReadinessFacade = {
    evaluate: async (value) => {
      const stub = stubs.get(value.target.logicalId)!;
      const base = { target: value, outcome: stub.outcome, inputDigest: stub.inputDigest, policy: { id: 'policy', version: '1' }, evaluator: { id: 'evaluator', version: '1' }, reasons: [] };
      return (stub.outcome === 'auto-dispatch' ? { ...base, schedulingHint: { priority: stub.priority, tieBreaker: value.target.logicalId } } : base) as WorkflowReadinessDecision;
    },
    findDirtyTargets: async () => [],
  };

  async function deleteNamespaceRows(): Promise<void> {
    await storage.execute('DELETE FROM workflow_attempt_operations WHERE attempt_id IN (SELECT attempt_id FROM workflow_attempts WHERE target_namespace = $1)', [namespace]);
    await storage.execute('DELETE FROM workflow_leases WHERE attempt_id IN (SELECT attempt_id FROM workflow_attempts WHERE target_namespace = $1)', [namespace]);
    for (const table of ['workflow_attempts', 'workflow_queue', 'workflow_dirty_targets', 'workflow_readiness_projections', 'workflow_target_registrations']) await storage.execute(`DELETE FROM ${table} WHERE target_namespace = $1`, [namespace]);
  }
  /** Registers a target by SQL. Queue priorities are negative so that these targets queue ahead of rows other suites may have left behind. */
  async function register(name: string, priority: number): Promise<void> {
    const value = target(name);
    await storage.execute('INSERT INTO workflow_target_registrations (provider_id, provider_version, target_namespace, target_logical_id, target_record_id, target_version, version_digest, source_idempotency_key) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)', [value.providerId, value.providerVersion, namespace, name, value.target.recordId, value.target.version, versionDigest, `source-${name}`]);
    stubs.set(name, { outcome: 'auto-dispatch', inputDigest: readyDigest, priority }); registered.push(name);
  }
  async function reconcile(names: readonly string[]): Promise<void> { await control.reconcileOnce({ maxTargets: 1000, batchKey: `reconcile-${counter += 1}`, targetRefs: refs(names) }); }
  async function setUp(entries: Record<string, number>): Promise<void> { for (const [name, priority] of Object.entries(entries)) await register(name, priority); await reconcile(Object.keys(entries)); }
  /** One runner claim; the pre-claim reconciliation reaches the registrations given by `names`, in registration sort order, one per claim. */
  async function claim(worker: string, names: readonly string[] = registered): Promise<WorkflowRunnerClaimReceipt | null> { return control.claimOne({ workerInstance: worker, registrationGeneration: 1, sourceIdempotencyKey: `claim-${counter += 1}`, leaseDurationMs: 60_000, targetRefs: refs(names) }); }
  const claimed = (receipt: WorkflowRunnerClaimReceipt | null): string | null => receipt?.attempt.target?.target.logicalId ?? null;
  const key = () => `op-${counter += 1}`;
  async function activeQueue(): Promise<string[]> { return (await projections.listQueue()).filter((entry) => entry.projection.target.target.namespace === namespace).map((entry) => entry.projection.target.target.logicalId); }
  async function attemptStates(name: string): Promise<string[]> { return (await storage.query<{ state: string }>('SELECT state FROM workflow_attempts WHERE target_namespace = $1 AND target_logical_id = $2 ORDER BY claimed_at, attempt_id', [namespace, name])).map((row) => row.state); }
  async function attemptCount(): Promise<number> { return Number((await storage.query<{ count: string }>('SELECT count(*)::text AS count FROM workflow_attempts WHERE target_namespace = $1', [namespace]))[0].count); }

  /** Claims T, reconciles it while it is leased as the pre-claim reconciliation of the next claim does, and finishes it; then adds a target that sorts and queues ahead of T. */
  async function finishedTargetThenNewTarget(finish: 'complete' | 'fail'): Promise<{ claimedAfter: (string | null)[] }> {
    await setUp({ bb: -30, cc: -20, dd: -10 });
    const first = (await claim('worker-a'))!; expect(claimed(first)).toBe('bb');
    const second = (await claim('worker-b'))!; expect(claimed(second)).toBe('cc');
    await control[finish]({ capability: first.capability, sourceIdempotencyKey: key() });
    await control.complete({ capability: second.capability, sourceIdempotencyKey: key() });
    await register('aa', -40); await reconcile(['aa']);
    const claimedAfter: (string | null)[] = [];
    for (let index = 0; index < 6; index += 1) {
      const receipt = await claim(`worker-${index}`); claimedAfter.push(claimed(receipt));
      if (!receipt) break;
      await control.complete({ capability: receipt.capability, sourceIdempotencyKey: key() });
    }
    return { claimedAfter };
  }

  beforeAll(async () => {
    storage = new PostgresStorageProvider(config); await storage.migrate(); await storage.execute('INSERT INTO namespaces (name) VALUES ($1) ON CONFLICT DO NOTHING', [namespace]);
    projections = new PostgresWorkflowProjectionRepository(storage); attempts = new PostgresWorkflowAttemptRepository(storage);
    const reconciliation = new WorkflowReconciliationService(new PostgresWorkflowTargetRegistrationRepository(storage), readiness, projections);
    control = new WorkflowRunnerControlService(reconciliation, new LegacyClaimLeaseService(attempts, readiness), {} as never, {} as never, {} as never);
  });
  beforeEach(async () => { await deleteNamespaceRows(); stubs.clear(); registered.length = 0; });
  afterAll(async () => { if (storage) { await deleteNamespaceRows(); await storage.execute('DELETE FROM namespaces WHERE name = $1', [namespace]); await storage.close(); } });

  // SDLC-TEST-CASE: WI-0002-10000000_TC-STALE-HEAD-SKIPPED
  it('WI-0002-10000000_TC-STALE-HEAD-SKIPPED a stale entry at the head of the queue no longer blocks the claim', async () => {
    await setUp({ cc: -30, aa: -20, bb: -10 });
    stubs.set('cc', { outcome: 'blocked', inputDigest: staleDigest, priority: -30 });
    const first = await claim('worker-a');
    expect(claimed(first)).toBe('aa');
    await expect(activeQueue()).resolves.toEqual(['bb']);
    await expect(storage.query('SELECT outcome, input_digest FROM workflow_readiness_projections WHERE target_namespace = $1 AND target_logical_id = $2 ORDER BY projection_id DESC LIMIT 1', [namespace, 'cc'])).resolves.toEqual([{ outcome: 'blocked', input_digest: staleDigest }]);
    expect(claimed(await claim('worker-b'))).toBe('bb');
    await expect(claim('worker-c')).resolves.toBeNull();
  });

  // SDLC-TEST-CASE: WI-0002-10000000_TC-ALL-STALE-NULL
  it('WI-0002-10000000_TC-ALL-STALE-NULL a queue of only stale entries gives null and an empty active queue', async () => {
    await setUp({ aa: -30, bb: -20, cc: -10 });
    for (const name of registered) stubs.set(name, { outcome: 'blocked', inputDigest: staleDigest, priority: 0 });
    await expect(claim('worker-a')).resolves.toBeNull();
    await expect(activeQueue()).resolves.toEqual([]);
    await expect(attemptCount()).resolves.toBe(0);
  });

  // SDLC-TEST-CASE: WI-0002-10000000_TC-LEASED-NOT-REQUEUED
  it('WI-0002-10000000_TC-LEASED-NOT-REQUEUED reconciling a leased target does not requeue it', async () => {
    await setUp({ aa: -20, bb: -10 });
    const leased = (await claim('worker-a'))!; expect(claimed(leased)).toBe('aa');
    await control.reconcileOnce({ maxTargets: 1, batchKey: 'reconcile-leased', targetRefs: refs() });
    await expect(activeQueue()).resolves.toEqual(['bb']);
    expect(claimed(await claim('worker-b'))).toBe('bb');
    await expect(claim('worker-c')).resolves.toBeNull();
    await expect(activeQueue()).resolves.toEqual([]);
    await expect(control.heartbeat({ capability: leased.capability, sourceIdempotencyKey: key(), leaseDurationMs: 60_000 })).resolves.toMatchObject({ attemptId: leased.capability.attemptId });
    await expect(control.complete({ capability: leased.capability, sourceIdempotencyKey: key() })).resolves.toMatchObject({ state: 'completed' });
    await expect(attemptStates('aa')).resolves.toEqual(['completed']);
  });

  // SDLC-TEST-CASE: WI-0002-10000000_TC-REQUEUE-ON-RELEASE-EXPIRY
  it('WI-0002-10000000_TC-REQUEUE-ON-RELEASE-EXPIRY a released or expired lease still requeues its target after reconciliation', async () => {
    await setUp({ aa: -20, bb: -10 });
    const released = (await claim('worker-a'))!; const expired = (await claim('worker-b'))!;
    expect([claimed(released), claimed(expired)]).toEqual(['aa', 'bb']);
    await control.reconcileOnce({ maxTargets: 1000, batchKey: 'reconcile-both-leased', targetRefs: refs() });
    await expect(activeQueue()).resolves.toEqual([]);
    await control.release({ capability: released.capability, sourceIdempotencyKey: key() });
    await storage.execute("UPDATE workflow_leases SET expires_at = NOW() - INTERVAL '1 second' WHERE lease_id = $1", [expired.capability.leaseId]);
    await expect(control.reapExpired()).resolves.toEqual([expired.capability.attemptId]);
    await expect(activeQueue()).resolves.toEqual(['aa', 'bb']);
    const again = [claimed(await claim('worker-c')), claimed(await claim('worker-d'))];
    expect([...again].sort()).toEqual(['aa', 'bb']);
    await expect(attemptStates('aa')).resolves.toEqual(['released', 'leased']);
    await expect(attemptStates('bb')).resolves.toEqual(['expired', 'leased']);
  });

  // SDLC-TEST-CASE: WI-0002-10000000_TC-COMPLETED-NOT-RECLAIMED
  it('WI-0002-10000000_TC-COMPLETED-NOT-RECLAIMED a completed target is not claimed a second time', async () => {
    const { claimedAfter } = await finishedTargetThenNewTarget('complete');
    expect(claimedAfter).toEqual(['aa', 'dd', null]);
    await expect(attemptStates('bb')).resolves.toEqual(['completed']);
    for (const name of ['aa', 'cc', 'dd']) await expect(attemptStates(name)).resolves.toEqual(['completed']);
  });

  // SDLC-TEST-CASE: WI-0002-10000000_TC-FAILED-NOT-RECLAIMED
  it('WI-0002-10000000_TC-FAILED-NOT-RECLAIMED a failed target is not claimed a second time', async () => {
    const { claimedAfter } = await finishedTargetThenNewTarget('fail');
    expect(claimedAfter).toEqual(['aa', 'dd', null]);
    await expect(attemptStates('bb')).resolves.toEqual(['failed']);
    for (const name of ['aa', 'cc', 'dd']) await expect(attemptStates(name)).resolves.toEqual(['completed']);
  });

  // SDLC-TEST-CASE: WI-0002-10000000_TC-FINISHED-ENTRY-SKIPPED
  it('WI-0002-10000000_TC-FINISHED-ENTRY-SKIPPED a claim skips an active entry of a target version that has a finished attempt', async () => {
    await setUp({ aa: -30, bb: -20, cc: -10 });
    const done = (await claim('worker-a', ['aa']))!; const broken = (await claim('worker-b', ['bb']))!;
    expect([claimed(done), claimed(broken)]).toEqual(['aa', 'bb']);
    await control.complete({ capability: done.capability, sourceIdempotencyKey: key() });
    await control.fail({ capability: broken.capability, sourceIdempotencyKey: key() });
    await storage.execute("UPDATE workflow_queue SET active = TRUE WHERE target_namespace = $1 AND target_logical_id IN ('aa', 'bb')", [namespace]);
    await expect(activeQueue()).resolves.toEqual(['aa', 'bb', 'cc']);
    expect(claimed(await claim('worker-c', ['cc']))).toBe('cc');
    await expect(claim('worker-d', ['cc'])).resolves.toBeNull();
    for (const [name, state] of [['aa', 'completed'], ['bb', 'failed'], ['cc', 'leased']] as const) await expect(attemptStates(name)).resolves.toEqual([state]);
  });
});
