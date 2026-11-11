import { describe, expect, it, vi } from 'vitest';

import type { WorkflowAttempt, WorkflowContextBundleRepository, WorkflowContextCompilation, WorkflowContextProvider, WorkflowLeaseCapability, WorkflowTarget } from '../../../src/core/workflow/contracts.js';
import { WorkflowContextCompilationError } from '../../../src/core/workflow/errors.js';
import { WorkflowContextProviderRegistry } from '../../../src/core/workflow/WorkflowContextProviderRegistry.js';
import { WorkflowContextService } from '../../../src/core/workflow/WorkflowContextService.js';

const digest = `sha256:${'a'.repeat(64)}` as const;
const capability = { attemptId: 'attempt', leaseId: 'lease', claimToken: 'token', workerInstance: 'runner', expiresAt: '2026-09-15T01:00:00.000Z' } satisfies WorkflowLeaseCapability;
const target = { providerId: 'example.context', providerVersion: '1', target: { namespace: 'work', logicalId: 'target', recordId: 'target-v1', version: 1 }, versionDigest: digest, repositoryScope: { repository: { namespace: 'work', logicalId: 'repository', recordId: 'repository-v1', version: 1 }, branch: 'main' } } satisfies WorkflowTarget;
const attempt = { attemptId: capability.attemptId, workerInstance: capability.workerInstance, sourceIdempotencyKey: 'source', state: 'leased', claimedAt: '2026-09-15T00:00:00.000Z', queueEntry: { projection: { projectionId: '1', target, outcome: 'auto-dispatch', inputDigest: digest, policy: { id: 'policy', version: '1' }, evaluator: { id: 'evaluator', version: '1' }, reasons: [], projectedAt: '2026-09-15T00:00:00.000Z' }, orderKey: [0, 'target'], queuedAt: '2026-09-15T00:00:00.000Z' } } satisfies WorkflowAttempt;
const compilation = (overrides: Partial<WorkflowContextCompilation> = {}): WorkflowContextCompilation => ({ status: 'compiled', target, packageRef: { namespace: 'work', logicalId: 'package', recordId: 'package-v1', version: 1 }, policyRef: { namespace: 'work', logicalId: 'policy', recordId: 'policy-v1', version: 1 }, inputRefs: [target.target], inputDigest: digest, selectionWatermark: 'watermark-v1', compiler: { id: 'example.compiler', version: '1' }, sections: [{ sectionId: 'task', order: 2, required: true, content: 'api_key=top-secret implement exact task', sourceRefs: [target.target] }, { sectionId: 'stop', order: 1, required: true, content: 'stop on stale input', sourceRefs: [target.target] }], omissions: [], inference: [{ producer: 'planner', profileVersion: '1', inputDigest: digest, uncertainty: 'low', disposition: 'informational' }], ...overrides });
const provider = (value = compilation()): WorkflowContextProvider => ({ providerId: target.providerId, version: '1', compileContext: vi.fn(async () => value) });
const modules = (value: WorkflowContextProvider) => ({ get: () => undefined, getAll: () => [{ module: { workflowContextProviders: [value] } }], register: () => undefined }) as any;
function bundles(): WorkflowContextBundleRepository & { stored: any[] } { const stored: any[] = []; return { stored, getActiveAttempt: vi.fn(async () => attempt), store: vi.fn(async (value) => { const bundle = { bundleId: 'bundle', createdAt: '2026-09-15T00:00:01.000Z', ...value }; stored.push(bundle); return bundle; }), get: vi.fn(async () => null) }; }

describe('WorkflowContextService', () => {
  it('renders deterministic canonical sections, redacts secrets before digesting, and persists only safe metadata', async () => {
    const store = bundles(); const service = new WorkflowContextService(new WorkflowContextProviderRegistry(modules(provider())), { getExact: async () => null }, store);
    const receipt = await service.compile({ capability });
    expect(receipt).toMatchObject({ status: 'compiled', rendered: '## stop\nstop on stale input\n\n## task\n[REDACTED] implement exact task', redactions: [{ sectionId: 'task', reasonCode: 'SECRET_REDACTED' }], bundle: { attemptId: 'attempt', leaseId: 'lease', renderedPromptDigest: expect.stringMatching(/^sha256:/), inference: [{ producer: 'planner' }] } });
    expect(receipt.rendered).not.toContain('top-secret'); expect(store.stored[0]).not.toHaveProperty('rendered'); expect(store.getActiveAttempt).toHaveBeenCalledTimes(2);
  });

  it('fails closed before durable storage when a required section exceeds the bounded render budget', async () => {
    const store = bundles(); const service = new WorkflowContextService(new WorkflowContextProviderRegistry(modules(provider())), { getExact: async () => null }, store, 8);
    await expect(service.compile({ capability })).rejects.toBeInstanceOf(WorkflowContextCompilationError);
    expect(store.stored).toHaveLength(0);
  });

  it('rejects a lease/context race without persisting a bundle', async () => {
    const store = bundles(); (store.getActiveAttempt as ReturnType<typeof vi.fn>).mockResolvedValueOnce(attempt).mockResolvedValueOnce({ ...attempt, queueEntry: { ...attempt.queueEntry, projection: { ...attempt.queueEntry.projection, target: { ...target, target: { ...target.target, recordId: 'target-v2', version: 2 } } } } });
    const service = new WorkflowContextService(new WorkflowContextProviderRegistry(modules(provider())), { getExact: async () => null }, store);
    await expect(service.compile({ capability })).rejects.toMatchObject({ code: 'WORKFLOW_CONTEXT_COMPILATION_INVALID', reasonCode: 'WORKFLOW_CONTEXT_LEASE_INVALID' });
    expect(store.stored).toHaveLength(0);
  });
});