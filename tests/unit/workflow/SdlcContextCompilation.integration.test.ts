import { describe, expect, it, vi } from 'vitest';

import { sdlcPlannedCommitContextProvider } from '../../../modules/sdlc/src/SdlcPlannedCommitContextProvider.mjs';
import { WorkflowContextProviderRegistry } from '../../../src/core/workflow/WorkflowContextProviderRegistry.js';
import { WorkflowContextService } from '../../../src/core/workflow/WorkflowContextService.js';

const digest = `sha256:${'a'.repeat(64)}`; const ref = (logicalId: string) => ({ namespace: 'team', logicalId, recordId: `${logicalId}-v1`, version: 1 });
const planned = ref('planned'); const parent = ref('work'); const repository = ref('repository'); const snapshot = ref('snapshot'); const policy = ref('policy'); const pack = ref('package'); const brief = ref('brief'); const test = ref('test'); const context = ref('context');
const target = { providerId: 'sdlc.planned-commit', providerVersion: '1.0.0', target: planned, versionDigest: digest, repositoryScope: { repository, branch: 'main' } } as const;
const values = [{ ref: planned, logicalType: 'planned-commit', title: 'Exact task', payload: { parentWorkItem: parent, repository, baseSnapshot: snapshot, executionPolicy: policy, executionPackage: pack, readinessInputs: { decisions: [], clarifications: [], contexts: [context] } } }, { ref: policy, logicalType: 'execution-policy-profile', payload: { budgets: { maxTokens: 100 } } }, { ref: pack, logicalType: 'execution-package', payload: { plannedCommit: planned, designBrief: brief, policy, inputDigest: digest, instructions: ['api_key=secret-value implement safely'], validationCheckpoints: [test], stopContract: 'stop when exact inputs change', inferenceProvenance: [] } }, { ref: parent, logicalType: 'work-item', payload: {} }, { ref: repository, logicalType: 'repository', payload: {} }, { ref: snapshot, logicalType: 'code-snapshot', payload: {} }, { ref: brief, logicalType: 'design-brief', payload: {} }, { ref: test, logicalType: 'test-case', payload: {} }, { ref: context, logicalType: 'instruction-pack', payload: {} }];
const reader = { getExact: async (value: any) => values.find((entry) => entry.ref.logicalId === value.logicalId && entry.ref.recordId === value.recordId) ?? null };

describe('generic Workflow compiler with the SDLC finalized-package provider', () => {
  it('redacts the selected package before transient rendering and safe bundle persistence', async () => {
    const attempt = { attemptId: 'attempt', workerInstance: 'runner', sourceIdempotencyKey: 'source', state: 'leased', claimedAt: '2026-09-15T00:00:00.000Z', queueEntry: { projection: { projectionId: '1', target, outcome: 'auto-dispatch', inputDigest: digest, policy: { id: 'policy', version: '1' }, evaluator: { id: 'evaluator', version: '1' }, reasons: [], projectedAt: '2026-09-15T00:00:00.000Z' }, orderKey: [0, 'target'], queuedAt: '2026-09-15T00:00:00.000Z' } } as any;
    const store = { getActiveAttempt: vi.fn(async () => attempt), store: vi.fn(async (value) => ({ bundleId: 'bundle', createdAt: '2026-09-15T00:00:01.000Z', ...value })), get: vi.fn(async () => null) };
    const modules = { get: () => undefined, getAll: () => [{ module: { workflowContextProviders: [sdlcPlannedCommitContextProvider] } }], register: () => undefined } as any;
    const receipt = await new WorkflowContextService(new WorkflowContextProviderRegistry(modules), reader, store).compile({ capability: { attemptId: 'attempt', leaseId: 'lease', claimToken: 'token', workerInstance: 'runner', expiresAt: '2026-09-15T01:00:00.000Z' } });
    expect(receipt.rendered).toContain('[REDACTED] implement safely'); expect(receipt.rendered).not.toContain('secret-value'); expect(store.store.mock.calls[0][0]).not.toHaveProperty('rendered');
  });
});