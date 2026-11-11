import { describe, expect, it, vi } from 'vitest';
import { WorkflowAgentRuntimeService } from '../../../src/core/workflow/WorkflowAgentRuntimeService.js';
import { WorkflowAgentRuntimeConfigurationError } from '../../../src/core/workflow/errors.js';

const settings = { systemPrompt: 'Stable role policy.', modelChain: [{ provider: 'openrouter', model: 'vendor/first' }, { provider: 'fallback', model: 'vendor/second' }] };
const profile = (overrides: Record<string, unknown> = {}) => ({ profileId: 'profile.one', declarationVersion: 3, roleId: 'role.one', lifecycle: 'enabled' as const, agentSettings: settings, ...overrides });

describe('WorkflowAgentRuntimeService', () => {
  it('resolves exact profile identity, retains all settings, and selects only the first model in summaries', async () => {
    const getExact = vi.fn(async () => profile());
    const service = new WorkflowAgentRuntimeService({ getExact });
    const runtime = await service.resolve({ profileId: 'profile.one', declarationVersion: 3, roleId: 'role.one', apiKey: 'secret-key' });
    expect(getExact).toHaveBeenCalledWith('profile.one', 3);
    expect(runtime.agentSettings).toEqual(settings);
    expect(service.summarize(runtime)).toEqual({ profileId: 'profile.one', declarationVersion: 3, roleId: 'role.one', providerId: 'openrouter', modelId: 'vendor/first', apiKeyConfigured: true });
    expect(JSON.stringify(service.summarize(runtime))).not.toContain('secret-key');
  });

  it('fails closed for unavailable, stale, malformed, and role-mismatched profiles', async () => {
    const service = new WorkflowAgentRuntimeService({ getExact: vi.fn(async () => null) });
    await expect(service.resolve({ profileId: 'profile.one', declarationVersion: 3, roleId: 'role.one' })).rejects.toMatchObject({ reasonCode: 'WORKFLOW_AGENT_RUNTIME_PROFILE_UNAVAILABLE' });
    await expect(new WorkflowAgentRuntimeService({ getExact: vi.fn(async () => profile({ lifecycle: 'disabled' })) }).resolve({ profileId: 'profile.one', declarationVersion: 3, roleId: 'role.one' })).rejects.toMatchObject({ reasonCode: 'WORKFLOW_AGENT_RUNTIME_PROFILE_UNAVAILABLE' });
    await expect(new WorkflowAgentRuntimeService({ getExact: vi.fn(async () => profile({ roleId: 'other.role' })) }).resolve({ profileId: 'profile.one', declarationVersion: 3, roleId: 'role.one' })).rejects.toMatchObject({ reasonCode: 'WORKFLOW_AGENT_RUNTIME_ROLE_MISMATCH' });
    await expect(new WorkflowAgentRuntimeService({ getExact: vi.fn(async () => profile({ agentSettings: { systemPrompt: 'missing chain' } })) }).resolve({ profileId: 'profile.one', declarationVersion: 3, roleId: 'role.one' })).rejects.toMatchObject({ reasonCode: 'WORKFLOW_AGENT_RUNTIME_SETTINGS_INVALID' });
  });

  it('does not accept empty credentials and never serializes profile prompts in summaries', async () => {
    const service = new WorkflowAgentRuntimeService({ getExact: vi.fn(async () => profile()) });
    await expect(service.resolve({ profileId: 'profile.one', declarationVersion: 3, roleId: 'role.one', apiKey: ' ' })).rejects.toBeInstanceOf(WorkflowAgentRuntimeConfigurationError);
    const runtime = await service.resolve({ profileId: 'profile.one', declarationVersion: 3, roleId: 'role.one' });
    expect(service.summarize(runtime)).not.toHaveProperty('systemPrompt');
    expect(service.summarize(runtime)).not.toHaveProperty('apiKey');
  });
});