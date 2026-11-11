import { describe, expect, it, vi } from 'vitest';
import { AgentWorkBatchContractError, AgentWorkBatchCoordinator, AgentWorkDiscoveryPlanner } from '../../../src/core/agentWork/batchCoordinator.js';
import type { GraphChange } from '../../../src/core/journal/GraphChangeJournal.js';
import type { WorkflowReadinessDecision, WorkflowTarget } from '../../../src/core/workflow/contracts.js';
import { WorkflowReadinessProviderRegistry } from '../../../src/core/workflow/WorkflowReadinessProviderRegistry.js';
import { WorkflowTargetProviderRegistry } from '../../../src/core/workflow/WorkflowTargetProviderRegistry.js';

const digest = `sha256:${'a'.repeat(64)}` as `sha256:${string}`;
const ref = { namespace: 'work', logicalId: 'task', recordId: 'task-v1', version: 1 };
const target: WorkflowTarget = { providerId: 'synthetic.provider', providerVersion: '1.0.0', target: ref, versionDigest: digest, repositoryScope: { repository: ref, branch: 'main' } };
const descriptor = { definitionId: 'synthetic.definition', definitionVersion: '1.0.0', descriptorDigest: digest, moduleRelease: { moduleId: 'synthetic', moduleVersion: '1.0.0', sourceIntegrity: digest, releaseAvailability: 'resident-until-drained' } } as never;
const change: GraphChange = { sequence: 1n, namespace: 'work', transactionId: 'tx-1', committedAt: '2026-09-24T00:00:00.000Z', kind: 'record-created', recordRef: ref };
const decision: WorkflowReadinessDecision = { target, outcome: 'auto-dispatch', inputDigest: digest, policy: { id: 'policy', version: '1.0.0' }, evaluator: { id: 'evaluator', version: '1.0.0' }, reasons: [], schedulingHint: { priority: 1, tieBreaker: 'task' } };

function registry() {
  const provider = { providerId: target.providerId, version: target.providerVersion, resolveTarget: vi.fn(async () => target) };
  const readiness = { providerId: target.providerId, version: target.providerVersion, evaluateReadiness: vi.fn(async () => decision), findDirtyTargets: vi.fn(async () => [ref]) };
  const modules = { getAll: () => [{ module: { workflowTargetProviders: [provider], workflowReadinessProviders: [readiness] } }] } as never;
  return { target: new WorkflowTargetProviderRegistry(modules), readiness: new WorkflowReadinessProviderRegistry(modules), provider, readinessProvider: readiness };
}

describe('AgentWorkDiscoveryPlanner', () => {
  it('reads one bounded contiguous interval and produces a digest-bound plan', async () => {
    const journal = { readContiguous: vi.fn().mockResolvedValue({ namespace: 'work', afterSequence: 0n, throughSequence: 1n, rows: [change] }) };
    const planner = new AgentWorkDiscoveryPlanner(journal, { getExact: vi.fn() });
    const plan = await planner.plan({ namespace: 'work', definition: descriptor, activationGeneration: 1, expectedPriorHighWaterMark: 0n, limit: 10, discover: async (changes) => changes.map(() => ({ source: ref, target, changedRefs: [ref], sourceIdempotencyKey: 'batch:1' })) });
    expect(plan.throughSequence).toBe(1n);
    expect(plan.discoveryDigest).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(journal.readContiguous).toHaveBeenCalledWith({ namespace: 'work', afterSequence: 0n, limit: 10 });
  });

  it('rejects a non-contiguous discovery plan before persistence', async () => {
    const planner = new AgentWorkDiscoveryPlanner({ readContiguous: vi.fn().mockResolvedValue({ namespace: 'work', afterSequence: 0n, throughSequence: 2n, rows: [{ ...change, sequence: 2n }] }) }, { getExact: vi.fn() });
    await expect(planner.plan({ namespace: 'work', definition: descriptor, activationGeneration: 1, expectedPriorHighWaterMark: 0n, limit: 10, discover: async () => [] })).rejects.toBeInstanceOf(AgentWorkBatchContractError);
  });
});

describe('AgentWorkBatchCoordinator', () => {
  it('resolves exact provider versions and commits readiness through transaction-only seams', async () => {
    const providers = registry();
    const receiptRow = { namespace: 'work', definition_id: descriptor.definitionId, activation_generation: 1, after_sequence: '0', through_sequence: '1', discovery_digest: digest, target_count: 1, queued_count: 1, outcomes: [{ target: ref, outcome: 'auto-dispatch', queued: true }], committed_at: '2026-09-24T00:00:00.000Z' };
    const tx = { query: vi.fn().mockResolvedValue([]), execute: vi.fn() };
    tx.query.mockImplementation(async (sql: string) => {
      if (sql.includes('record_versions')) return [{ record_id: ref.recordId, logical_id: ref.logicalId, namespace: ref.namespace, logical_type: 'synthetic-task', title: 'Task', payload: {}, metadata: {} }];
      if (sql.includes('agent_work_discovery_batch_receipts') && sql.includes('INSERT')) return [receiptRow];
      return [];
    });
    const coordinator = new AgentWorkBatchCoordinator(
      { withTransaction: vi.fn(async (work) => work(tx)) },
      { readCursorInTransaction: vi.fn().mockResolvedValue({ state: 'active', committedHighWaterMark: 0n }), advanceCursorInTransaction: vi.fn().mockResolvedValue({ committedHighWaterMark: 1n }) } as never,
      providers.target,
      providers.readiness,
      { registerInTransaction: vi.fn().mockResolvedValue({ status: 'created' }) } as never,
      { reconcileInTransaction: vi.fn().mockResolvedValue({ projection: { projectionId: '1' }, queueEntry: {} }) } as never,
      () => '2026-09-24T00:00:00.000Z',
    );
    const receipt = await coordinator.commitBatch({ namespace: 'work', definition: descriptor, activationGeneration: 1, expectedPriorHighWaterMark: 0n, afterSequence: 0n, throughSequence: 1n, changes: [change], targets: [{ source: ref, target, changedRefs: [ref], sourceIdempotencyKey: 'batch:1' }], discoveryDigest: digest });
    expect(receipt.queuedCount).toBe(1);
    expect(providers.provider.resolveTarget).toHaveBeenCalled();
    expect(providers.readinessProvider.evaluateReadiness).toHaveBeenCalledWith(target, expect.objectContaining({ getExact: expect.any(Function) }));
  });
});