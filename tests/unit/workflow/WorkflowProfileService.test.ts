import { describe, expect, it, vi } from 'vitest';
import { WorkflowProfileService } from '../../../src/core/workflow/WorkflowProfileService.js';
import { WORKFLOW_PROFILE_SYSTEM_PROMPT_MAX_LENGTH } from '../../../src/core/workflow/contracts.js';
import { WorkflowProfileActiveConflictError, WorkflowProfileContractError, WorkflowProfileSourceConflictError, WorkflowProfileUnavailableError } from '../../../src/core/workflow/errors.js';
import type { DeclareWorkflowProfileRequest, WorkflowProfileDeclaration, WorkflowProfileRepository } from '../../../src/core/workflow/contracts.js';

const base = (overrides: Partial<DeclareWorkflowProfileRequest> = {}): DeclareWorkflowProfileRequest => ({
  profileId: 'example.implementor', declarationVersion: 1, roleId: 'opaque.implementor', capabilityIds: ['cap.write', 'cap.read'], allowedToolOperationIds: ['tool.inspect'],
  agentSettings: { systemPrompt: 'Operate as a bounded implementor.', modelChain: [{ provider: 'openrouter', model: 'vendor/test-model' }] }, runnerConstraints: { maxMinutes: 5, maxOutputBytes: 1000 }, filesystemPosture: 'isolated-workspace', networkPosture: 'none', outputContractId: 'example.output.v1', moduleId: 'example-domain', moduleVersion: '1.0.0', sourceAuthority: 'test', sourceIdempotencyKey: 'profile-1', ...overrides,
});
function repository() {
  const rows = new Map<string, WorkflowProfileDeclaration>(); const sources = new Map<string, WorkflowProfileDeclaration>();
  const repo: WorkflowProfileRepository = {
    declare: vi.fn(async (request) => { const sourceKey = `${request.sourceAuthority}:${request.sourceIdempotencyKey}`; const existingSource = sources.get(sourceKey); if (existingSource) { if (existingSource.descriptorDigest !== request.descriptorDigest) throw new WorkflowProfileSourceConflictError(); return { status: 'unchanged', profile: existingSource }; } const key = `${request.profileId}:${request.declarationVersion}`; const existing = rows.get(key); if (existing) { if (existing.descriptorDigest !== request.descriptorDigest) throw new WorkflowProfileSourceConflictError(); return { status: 'unchanged', profile: existing }; } const profile = { ...request, lifecycle: request.lifecycle ?? 'enabled', createdAt: '2026-09-17T00:00:00.000Z' } as WorkflowProfileDeclaration; rows.set(key, profile); sources.set(sourceKey, profile); return { status: 'created', profile }; }),
    getExact: vi.fn(async (profileId, version) => rows.get(`${profileId}:${version}`) ?? null), getEnabled: vi.fn(async (profileId) => [...rows.values()].find((row) => row.profileId === profileId && row.lifecycle === 'enabled') ?? null),
    disable: vi.fn(async (request) => { const row = rows.get(`${request.profileId}:${request.declarationVersion}`); if (!row) throw new WorkflowProfileUnavailableError('WORKFLOW_PROFILE_NOT_FOUND'); const disabled = { ...row, lifecycle: 'disabled' as const, disabledAt: '2026-09-17T00:00:01.000Z' }; rows.set(`${request.profileId}:${request.declarationVersion}`, disabled); return disabled; }),
  }; return { repo, rows };
}

describe('WorkflowProfileService', () => {
  it('accepts and freezes a valid OpenRouter agent-settings object while preserving chain order', async () => {
    const first = repository(); const service = new WorkflowProfileService(first.repo);
    const settings = { systemPrompt: '  Operate as a bounded implementor.  ', modelChain: [{ provider: ' openrouter ', model: ' vendor/first-model ' }, { provider: 'custom-provider', model: 'vendor/second-model' }], futurePolicy: { retries: 2 } };
    const created = await service.declare(base({ agentSettings: settings }));
    expect(created.profile.agentSettings).toMatchObject({ systemPrompt: 'Operate as a bounded implementor.', modelChain: [{ provider: 'openrouter', model: 'vendor/first-model' }, { provider: 'custom-provider', model: 'vendor/second-model' }], futurePolicy: { retries: 2 } });
    expect(Object.isFrozen(created.profile.agentSettings)).toBe(true);
    expect(Object.isFrozen(created.profile.agentSettings.modelChain)).toBe(true);
    expect(Object.isFrozen(created.profile.agentSettings.modelChain[0])).toBe(true);
    expect(settings.systemPrompt).toBe('  Operate as a bounded implementor.  ');
  });

  it('produces a stable digest independent of object key order', async () => {
    const first = repository(); const service = new WorkflowProfileService(first.repo);
    const created = await service.declare(base());
    const second = repository(); const reordered = new WorkflowProfileService(second.repo);
    const equivalent = await reordered.declare(base({ capabilityIds: ['cap.read', 'cap.write'], agentSettings: { modelChain: [{ model: 'vendor/test-model', provider: 'openrouter' }], systemPrompt: 'Operate as a bounded implementor.' } }));
    expect(created.profile.capabilityIds).toEqual(['cap.read', 'cap.write']); expect(created.profile.descriptorDigest).toBe(equivalent.profile.descriptorDigest);
  });

  it('changes the digest when prompt, provider, model, or chain order changes', async () => {
    const variants = [
      base({ agentSettings: { systemPrompt: 'A different prompt.', modelChain: [{ provider: 'openrouter', model: 'vendor/test-model' }] } }),
      base({ agentSettings: { systemPrompt: 'Operate as a bounded implementor.', modelChain: [{ provider: 'custom-provider', model: 'vendor/test-model' }] } }),
      base({ agentSettings: { systemPrompt: 'Operate as a bounded implementor.', modelChain: [{ provider: 'openrouter', model: 'vendor/other-model' }] } }),
      base({ agentSettings: { systemPrompt: 'Operate as a bounded implementor.', modelChain: [{ provider: 'custom-provider', model: 'vendor/other-model' }, { provider: 'openrouter', model: 'vendor/test-model' }] } }),
    ];
    const digests = await Promise.all(variants.map(async (value, index) => { const { repo } = repository(); return (await new WorkflowProfileService(repo).declare({ ...value, sourceIdempotencyKey: `variant-${index}` })).profile.descriptorDigest; }));
    expect(new Set(digests).size).toBe(4);
  });

  it('rejects malformed agent settings before repository writes', async () => {
    const { repo } = repository(); const service = new WorkflowProfileService(repo);
    await expect(service.declare(base({ capabilityIds: ['cap.read', 'cap.read'] }))).rejects.toBeInstanceOf(WorkflowProfileContractError);
    await expect(service.declare(base({ agentSettings: { systemPrompt: '${variable}', modelChain: [{ provider: 'openrouter', model: 'vendor/test-model' }] } }))).rejects.toMatchObject({ reasonCode: 'WORKFLOW_PROFILE_SYSTEM_PROMPT_TEMPLATE' });
    await expect(service.declare(base({ agentSettings: { systemPrompt: '{{variable}}', modelChain: [{ provider: 'openrouter', model: 'vendor/test-model' }] } }))).rejects.toMatchObject({ reasonCode: 'WORKFLOW_PROFILE_SYSTEM_PROMPT_TEMPLATE' });
    await expect(service.declare(base({ agentSettings: { systemPrompt: '   ', modelChain: [{ provider: 'openrouter', model: 'vendor/test-model' }] } }))).rejects.toMatchObject({ reasonCode: 'WORKFLOW_PROFILE_SYSTEM_PROMPT_INVALID' });
    await expect(service.declare(base({ agentSettings: { systemPrompt: 'a'.repeat(WORKFLOW_PROFILE_SYSTEM_PROMPT_MAX_LENGTH + 1), modelChain: [{ provider: 'openrouter', model: 'vendor/test-model' }] } }))).rejects.toMatchObject({ reasonCode: 'WORKFLOW_PROFILE_SYSTEM_PROMPT_TOO_LONG' });
    await expect(service.declare(base({ agentSettings: { systemPrompt: 'Valid.', modelChain: [] } }))).rejects.toMatchObject({ reasonCode: 'WORKFLOW_PROFILE_MODEL_CHAIN_INVALID' });
    await expect(service.declare(base({ agentSettings: { systemPrompt: 'Valid.', modelChain: [{ provider: 'openrouter', model: ' ' }] } }))).rejects.toMatchObject({ reasonCode: 'WORKFLOW_PROFILE_MODEL_SELECTION_INVALID' });
    await expect(service.declare(base({ agentSettings: { systemPrompt: 'Valid.', modelChain: [{ provider: 'open router', model: 'vendor/test-model' }] } }))).rejects.toMatchObject({ reasonCode: 'WORKFLOW_PROFILE_MODEL_SELECTION_INVALID' });
    await expect(service.declare(base({ agentSettings: { systemPrompt: 'Valid.', modelChain: [{ provider: 'openrouter', model: 'vendor/test-model' }], nested: { apiKey: 'secret' } } }))).rejects.toMatchObject({ reasonCode: 'WORKFLOW_PROFILE_SECRET_FIELD' });
    await expect(service.declare(base({ declarationVersion: 1, supersedesVersion: 1 }))).rejects.toMatchObject({ reasonCode: 'WORKFLOW_PROFILE_SUPERSESSION_INVALID' });
    expect(repo.declare).not.toHaveBeenCalled();
  });

  it('rejects old modelConstraints-only requests without translating them', async () => {
    const { repo } = repository(); const service = new WorkflowProfileService(repo);
    const legacy = { ...base(), agentSettings: undefined, modelConstraints: { provider: 'local', model: 'legacy-model' } } as unknown as DeclareWorkflowProfileRequest;
    await expect(service.declare(legacy)).rejects.toMatchObject({ reasonCode: 'WORKFLOW_PROFILE_AGENT_SETTINGS_INVALID' });
    expect(repo.declare).not.toHaveBeenCalled();
  });

  it('supports exact/active lookup and disable through the generic facade', async () => {
    const { repo } = repository(); const service = new WorkflowProfileService(repo); await service.declare(base());
    await expect(service.getExact('example.implementor', 1)).resolves.toMatchObject({ lifecycle: 'enabled' });
    await expect(service.getEnabled('example.implementor')).resolves.toMatchObject({ declarationVersion: 1 });
    await expect(service.disable({ profileId: 'example.implementor', declarationVersion: 1, sourceAuthority: 'test', sourceIdempotencyKey: 'disable-1' })).resolves.toMatchObject({ lifecycle: 'disabled' });
  });

  it('fails closed on source conflicts and preserves repository state', async () => {
    const { repo } = repository(); const service = new WorkflowProfileService(repo); await service.declare(base());
    await expect(service.declare(base({ roleId: 'changed' }))).rejects.toBeInstanceOf(WorkflowProfileSourceConflictError);
    expect((await service.getExact('example.implementor', 1))?.roleId).toBe('opaque.implementor');
  });
});
