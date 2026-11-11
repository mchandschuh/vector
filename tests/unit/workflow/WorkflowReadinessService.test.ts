import { describe, expect, it } from 'vitest';

import type { ModuleRegistry } from '../../../src/core/modules/moduleRegistry.js';
import type { WorkflowReadinessProvider, WorkflowTarget, WorkflowTargetRecordReader } from '../../../src/core/workflow/contracts.js';
import { WorkflowReadinessProviderRegistry } from '../../../src/core/workflow/WorkflowReadinessProviderRegistry.js';
import { WorkflowReadinessService } from '../../../src/core/workflow/WorkflowReadinessService.js';

const digest = `sha256:${'a'.repeat(64)}` as const;
const ref = (logicalId: string, version = 1) => ({ namespace: 'work', logicalId, recordId: `${logicalId}-v${version}`, version });
const target = (): WorkflowTarget => ({ providerId: 'example.ready', providerVersion: '1.0.0', target: ref('task'), versionDigest: digest, repositoryScope: { repository: ref('repository'), branch: 'main' } });
const provider = (overrides: Partial<WorkflowReadinessProvider> = {}): WorkflowReadinessProvider => ({
  providerId: 'example.ready', version: '1.0.0',
  evaluateReadiness: async (value) => ({ target: value, outcome: 'auto-dispatch', inputDigest: digest, policy: { id: 'default', version: '1' }, evaluator: { id: 'example', version: '1' }, reasons: [] }),
  findDirtyTargets: async () => [ref('task')], ...overrides,
});
const modules = (providers: readonly WorkflowReadinessProvider[]): ModuleRegistry => ({ get: () => undefined, getAll: () => [{ module: { workflowReadinessProviders: providers } }], register: () => undefined } as unknown as ModuleRegistry);
const records = (getExact: WorkflowTargetRecordReader['getExact'] = async () => null): WorkflowTargetRecordReader => ({ getExact });

describe('WorkflowReadinessService', () => {
  it('returns one domain decision for the same exact generic target without a persistence surface', async () => {
    const service = new WorkflowReadinessService(new WorkflowReadinessProviderRegistry(modules([provider()])), records());
    await expect(service.evaluate(target())).resolves.toMatchObject({ outcome: 'auto-dispatch', target: { target: ref('task') } });
    expect(service).not.toHaveProperty('repository'); expect(service).not.toHaveProperty('storage'); expect(service).not.toHaveProperty('queue');
  });

  it.each([
    ['missing', modules([]), 'WORKFLOW_READINESS_PROVIDER_UNAVAILABLE'],
    ['version mismatch', modules([provider({ version: '2.0.0' })]), 'WORKFLOW_READINESS_PROVIDER_VERSION_UNAVAILABLE'],
  ])('fails closed for %s readiness provider selection', async (_name, registry, reasonCode) => {
    const service = new WorkflowReadinessService(new WorkflowReadinessProviderRegistry(registry), records());
    await expect(service.evaluate(target())).rejects.toMatchObject({ code: 'WORKFLOW_CAPABILITY_UNAVAILABLE', reasonCode });
  });

  it('rejects a provider decision that changes the exact target identity', async () => {
    const service = new WorkflowReadinessService(new WorkflowReadinessProviderRegistry(modules([provider({ evaluateReadiness: async (value) => ({ target: { ...value, target: ref('other') }, outcome: 'blocked', inputDigest: digest, policy: { id: 'default', version: '1' }, evaluator: { id: 'example', version: '1' }, reasons: [] }) })])), records());
    await expect(service.evaluate(target())).rejects.toMatchObject({ code: 'WORKFLOW_CONTRACT_INVALID', reasonCode: 'WORKFLOW_READINESS_TARGET_IDENTITY_MISMATCH' });
  });

  it('normalizes dirty targets in stable exact-reference order and rejects malformed notifications', async () => {
    const service = new WorkflowReadinessService(new WorkflowReadinessProviderRegistry(modules([provider({ findDirtyTargets: async () => [ref('z'), ref('a', 2), ref('a'), ref('a')] })])), records());
    await expect(service.findDirtyTargets('example.ready', { changedRefs: [ref('change')], reasonCode: 'SOURCE_CHANGED' })).resolves.toEqual([ref('a'), ref('a', 2), ref('z')]);
    await expect(service.findDirtyTargets('example.ready', { changedRefs: [], reasonCode: '' })).rejects.toMatchObject({ code: 'WORKFLOW_CONTRACT_INVALID', reasonCode: 'WORKFLOW_DIRTY_NOTIFICATION_INVALID' });
  });

  it('passes providers only the core-owned read-only exact-record view', async () => {
    const view = records(async (value) => ({ ref: value, logicalType: 'requirement', payload: {} }));
    const readiness = provider({ evaluateReadiness: async (value, received) => {
      expect(received).toBe(view); expect(await received.getExact(ref('requirement'))).toMatchObject({ logicalType: 'requirement' });
      expect(received).not.toHaveProperty('storage'); expect(received).not.toHaveProperty('transaction');
      return { target: value, outcome: 'auto-dispatch', inputDigest: digest, policy: { id: 'default', version: '1' }, evaluator: { id: 'example', version: '1' }, reasons: [] };
    } });
    await expect(new WorkflowReadinessService(new WorkflowReadinessProviderRegistry(modules([readiness])), view).evaluate(target())).resolves.toMatchObject({ outcome: 'auto-dispatch' });
  });
});