import { describe, expect, it, vi } from 'vitest';
import type { WorkflowAttemptRepository, WorkflowQueueEntry, WorkflowReadinessFacade, WorkflowTarget } from '../../../src/core/workflow/contracts.js';
import { WorkflowLeaseService } from '../../../src/core/workflow/WorkflowLeaseService.js';

const digest = `sha256:${'a'.repeat(64)}` as const;
const target: WorkflowTarget = { providerId: 'generic', providerVersion: '1', target: { namespace: 'n', logicalId: 't', recordId: 't1', version: 1 }, versionDigest: digest, repositoryScope: { repository: { namespace: 'n', logicalId: 'r', recordId: 'r1', version: 1 }, branch: 'main' } };
const entry = { projection: { projectionId: '1', target, outcome: 'auto-dispatch', inputDigest: digest, policy: { id: 'p', version: '1' }, evaluator: { id: 'e', version: '1' }, reasons: [], schedulingHint: { priority: 1, tieBreaker: 't' }, projectedAt: '2026-09-15T00:00:00.000Z' }, orderKey: [1, 't'], queuedAt: '2026-09-15T00:00:00.000Z' } satisfies WorkflowQueueEntry;
describe('WorkflowLeaseService', () => {
  it('only delegates a claim after a fresh matching auto-dispatch decision', async () => {
    const claimNext = vi.fn(async (_request, verify) => await verify(entry) ? null : null); const attempts = { claimNext } as unknown as WorkflowAttemptRepository;
    const readiness = { evaluate: async () => ({ ...entry.projection, target, outcome: 'auto-dispatch' as const }), findDirtyTargets: async () => [] } as WorkflowReadinessFacade;
    await expect(new WorkflowLeaseService(attempts, readiness).claimNext({ workerInstance: 'w', registrationGeneration: 1, sourceIdempotencyKey: 's', leaseDurationMs: 1 })).resolves.toBeNull(); expect(claimNext).toHaveBeenCalledOnce();
  });
  it('fails closed before persistence when current readiness is stale or digest-mismatched', async () => {
    const claimNext = vi.fn(async (_request, verify) => await verify(entry)); const attempts = { claimNext } as unknown as WorkflowAttemptRepository;
    const readiness = { evaluate: async () => ({ ...entry.projection, target, outcome: 'stale' as const }), findDirtyTargets: async () => [] } as WorkflowReadinessFacade;
    await expect(new WorkflowLeaseService(attempts, readiness).claimNext({ workerInstance: 'w', registrationGeneration: 1, sourceIdempotencyKey: 's', leaseDurationMs: 1 })).rejects.toMatchObject({ code: 'WORKFLOW_CLAIM_CONFLICT', reasonCode: 'WORKFLOW_CLAIM_REVALIDATION_REJECTED' });
  });
});