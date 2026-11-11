import { describe, expect, it, vi } from 'vitest';

import { PostgresWorkflowProfileRepository } from '../../../src/core/workflow/PostgresWorkflowProfileRepository.js';
import type { WorkflowProfileAgentSettings } from '../../../src/core/workflow/contracts.js';

const agentSettings: WorkflowProfileAgentSettings = Object.freeze({
  systemPrompt: 'Use only the admitted role tools.',
  modelChain: Object.freeze([{ provider: 'openrouter', model: 'vendor/model-name' }]),
});
const row = { profile_id: 'profile.one', declaration_version: 1, descriptor_digest: `sha256:${'a'.repeat(64)}` as `sha256:${string}`, role_id: 'role.one', capability_ids: ['cap.read'], allowed_tool_operation_ids: [], instruction_artifact: null, agent_settings: agentSettings, runner_constraints: { maxMinutes: 5 }, filesystem_posture: 'none', network_posture: 'none', output_contract_id: 'output.v1', module_id: 'module', module_version: '1.0.0', source_authority: 'source', source_idempotency_key: 'key', lifecycle: 'enabled' as const, supersedes_version: null, created_at: '2026-09-18T00:00:00.000Z', disabled_at: null };

describe('PostgresWorkflowProfileRepository', () => {
  it('writes agent_settings and converts a complete immutable profile without modelConstraints', async () => {
    const tx = { query: vi.fn(), execute: vi.fn() };
    tx.query.mockResolvedValueOnce([]).mockResolvedValueOnce([]).mockResolvedValueOnce([]).mockResolvedValueOnce([]).mockResolvedValueOnce([row]);
    const storage = { withTransaction: vi.fn(async (callback: (value: typeof tx) => unknown) => callback(tx)), query: vi.fn() };
    const repository = new PostgresWorkflowProfileRepository(storage);
    const request = { profileId: row.profile_id, declarationVersion: 1, roleId: row.role_id, capabilityIds: row.capability_ids, allowedToolOperationIds: [], agentSettings, runnerConstraints: row.runner_constraints, filesystemPosture: row.filesystem_posture, networkPosture: row.network_posture, outputContractId: row.output_contract_id, moduleId: row.module_id, moduleVersion: row.module_version, sourceAuthority: row.source_authority, sourceIdempotencyKey: row.source_idempotency_key, lifecycle: 'enabled' as const, descriptorDigest: row.descriptor_digest };
    const receipt = await repository.declare(request);
    expect(receipt.profile.agentSettings).toEqual(agentSettings);
    expect(Object.isFrozen(receipt.profile.agentSettings)).toBe(true);
    expect(Object.keys(receipt.profile)).not.toContain('modelConstraints');
    const insertCall = tx.query.mock.calls.find(([sql]) => typeof sql === 'string' && sql.includes('INSERT INTO workflow_profile_declarations'));
    expect(insertCall).toBeDefined();
    expect(insertCall?.[0]).toContain('agent_settings');
    expect(insertCall?.[0]).not.toContain('model_constraints');
    expect(insertCall?.[1]).toContain(JSON.stringify(agentSettings));
    expect(insertCall?.[1]).not.toContain('apiKey');
  });

  it('fails closed when a persisted profile contains incomplete agent settings', async () => {
    const invalid = { ...row, agent_settings: { systemPrompt: 'missing chain' } };
    const storage = { withTransaction: vi.fn(), query: vi.fn(async () => [invalid]) };
    const repository = new PostgresWorkflowProfileRepository(storage);
    await expect(repository.getExact(row.profile_id, row.declaration_version)).rejects.toMatchObject({ code: 'WORKFLOW_PROFILE_UNAVAILABLE', reasonCode: 'WORKFLOW_PROFILE_AGENT_SETTINGS_INVALID' });
  });
});