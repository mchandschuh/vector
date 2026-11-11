import { describe, expect, it } from 'vitest';

import type { WorkflowTarget, WorkflowTargetRegistration, WorkflowTargetRegistrationRepository, WorkflowTargetRecordReader } from '../../../src/core/workflow/contracts.js';
import { WorkflowCapabilityUnavailableError, WorkflowTargetContractError, WorkflowTargetRegistrationConflictError } from '../../../src/core/workflow/errors.js';
import { WorkflowTargetProviderRegistry } from '../../../src/core/workflow/WorkflowTargetProviderRegistry.js';
import { WorkflowTargetService } from '../../../src/core/workflow/WorkflowTargetService.js';
import type { ModuleRegistry } from '../../../src/core/modules/moduleRegistry.js';

const digest = `sha256:${'a'.repeat(64)}` as const;
const target = (version = 1): WorkflowTarget => ({ providerId: 'example.target', providerVersion: '1.0.0', target: { namespace: 'work', logicalId: 'task', recordId: `task-v${version}`, version }, versionDigest: digest, repositoryScope: { repository: { namespace: 'work', logicalId: 'repository', recordId: 'repository-v1', version: 1 }, branch: 'main' } });
function modules(providers: readonly { providerId: string; version: string; resolveTarget: (record: any) => Promise<WorkflowTarget | null> }[]): ModuleRegistry {
  return { get: () => undefined, getAll: () => [{ module: { workflowTargetProviders: providers } }], register: () => undefined } as unknown as ModuleRegistry;
}
const reader = (record = { ref: target().target, logicalType: 'task', payload: {} }): WorkflowTargetRecordReader => ({ getExact: async () => record });
function repository(): { repository: WorkflowTargetRegistrationRepository; writes: WorkflowTarget[] } {
  const rows = new Map<string, WorkflowTargetRegistration>(); const writes: WorkflowTarget[] = [];
  const key = (providerId: string, value: WorkflowTarget['target']) => `${providerId}/${value.namespace}/${value.logicalId}/${value.recordId}/${value.version}`;
  return { writes, repository: {
    async register(value, sourceIdempotencyKey) {
      const found = rows.get(key(value.providerId, value.target));
      if (found) {
        if (found.versionDigest !== value.versionDigest || found.sourceIdempotencyKey !== sourceIdempotencyKey) throw new WorkflowTargetRegistrationConflictError();
        return { status: 'unchanged', registration: found };
      }
      const registration = { ...value, sourceIdempotencyKey, registeredAt: '2026-09-15T00:00:00.000Z' };
      rows.set(key(value.providerId, value.target), registration); writes.push(value);
      return { status: 'created', registration };
    },
    async get(providerId, ref) { return rows.get(key(providerId, ref)) ?? null; },
    async list() { return [...rows.values()]; },
  } };
}

describe('WorkflowTargetService', () => {
  it('registers an exact target once and replays an identical source registration without a write', async () => {
    const store = repository(); const provided = target();
    const service = new WorkflowTargetService(new WorkflowTargetProviderRegistry(modules([{ providerId: 'example.target', version: '1.0.0', resolveTarget: async () => provided }])), store.repository, reader());
    const request = { providerId: 'example.target', target: provided.target, sourceIdempotencyKey: 'import-01' };
    await expect(service.register(request)).resolves.toMatchObject({ status: 'created', registration: { target: { namespace: 'work', logicalId: 'task', recordId: 'task-v1', version: 1 }, repositoryScope: { repository: { version: 1 }, branch: 'main' } } });
    await expect(service.register(request)).resolves.toMatchObject({ status: 'unchanged' });
    expect(store.writes).toEqual([provided]);
  });

  it.each([
    ['missing provider', modules([]), target(), 'WORKFLOW_TARGET_PROVIDER_UNAVAILABLE'],
    ['ambiguous provider', modules([{ providerId: 'example.target', version: '1.0.0', resolveTarget: async () => target() }, { providerId: 'example.target', version: '2.0.0', resolveTarget: async () => target() }]), target(), 'WORKFLOW_TARGET_PROVIDER_AMBIGUOUS'],
    ['unresolvable exact target', modules([{ providerId: 'example.target', version: '1.0.0', resolveTarget: async () => null }]), target(), 'WORKFLOW_TARGET_UNRESOLVABLE'],
  ])('fails closed without persistence for %s', async (_name, registry, resolved, reasonCode) => {
    const store = repository();
    const service = new WorkflowTargetService(new WorkflowTargetProviderRegistry(registry), store.repository, reader());
    await expect(service.register({ providerId: 'example.target', target: resolved.target, sourceIdempotencyKey: 'import-01' })).rejects.toMatchObject({ code: 'WORKFLOW_CAPABILITY_UNAVAILABLE', reasonCode } satisfies Partial<WorkflowCapabilityUnavailableError>);
    expect(store.writes).toEqual([]);
  });

  it('rejects a provider that changes exact target identity before persistence', async () => {
    const store = repository(); const requested = target();
    const service = new WorkflowTargetService(new WorkflowTargetProviderRegistry(modules([{ providerId: 'example.target', version: '1.0.0', resolveTarget: async () => target(2) }])), store.repository, reader());
    await expect(service.register({ providerId: 'example.target', target: requested.target, sourceIdempotencyKey: 'import-01' })).rejects.toMatchObject({ code: 'WORKFLOW_CONTRACT_INVALID', reasonCode: 'WORKFLOW_TARGET_IDENTITY_MISMATCH' } satisfies Partial<WorkflowTargetContractError>);
    expect(store.writes).toEqual([]);
  });

  it('requires every exact-reference field before resolving a provider', async () => {
    const store = repository(); const service = new WorkflowTargetService(new WorkflowTargetProviderRegistry(modules([])), store.repository, reader());
    await expect(service.register({ providerId: 'example.target', target: { ...target().target, version: 0 }, sourceIdempotencyKey: 'import-01' })).rejects.toMatchObject({ code: 'WORKFLOW_CONTRACT_INVALID', reasonCode: 'WORKFLOW_EXACT_REF_INVALID' } satisfies Partial<WorkflowTargetContractError>);
    expect(store.writes).toEqual([]);
  });
  it('rejects an absent exact record without calling the provider or repository', async () => {
    const store = repository(); const service = new WorkflowTargetService(new WorkflowTargetProviderRegistry(modules([{ providerId: 'example.target', version: '1.0.0', resolveTarget: async () => { throw new Error('must not resolve'); } }])), store.repository, { getExact: async () => null });
    await expect(service.register({ providerId: 'example.target', target: target().target, sourceIdempotencyKey: 'import-01' })).rejects.toMatchObject({ code: 'WORKFLOW_CAPABILITY_UNAVAILABLE', reasonCode: 'WORKFLOW_TARGET_UNRESOLVABLE' });
    expect(store.writes).toEqual([]);
  });
});