import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { VdbResolvedConfig } from '../../src/core/config/configTypes.js';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.js';
import { PostgresWorkflowProfileRepository } from '../../src/core/workflow/PostgresWorkflowProfileRepository.js';
import { WorkflowProfileService } from '../../src/core/workflow/WorkflowProfileService.js';
import type { DeclareWorkflowProfileRequest } from '../../src/core/workflow/contracts.js';

const skip = process.env.SKIP_INTEGRATION_TESTS === '1';
const profileId = `b0001-02.profile.${Date.now()}_${process.pid}`;
const config: VdbResolvedConfig = { provider: 'postgresql', database: { host: process.env.VDB_DB_HOST || 'localhost', port: Number(process.env.VDB_DB_PORT || 5432), database: process.env.VDB_DB_NAME || 'vdb_test', user: process.env.VDB_DB_USER || 'postgres', password: process.env.VDB_DB_PASSWORD || '', ssl: process.env.VDB_DB_SSL === 'true' }, embedding: { provider: 'openrouter', model: 'test', apiKey: 'test', dimensions: 1536 }, logging: { level: 'info', format: 'text' }, resolvedAt: new Date() };
const request = (overrides: Partial<DeclareWorkflowProfileRequest> = {}): DeclareWorkflowProfileRequest => ({ profileId, declarationVersion: 1, roleId: 'b0001.role', capabilityIds: ['cap.execute'], allowedToolOperationIds: [], agentSettings: { systemPrompt: 'Use only the admitted role tools.', modelChain: [{ provider: 'openrouter', model: 'vendor/model-name' }] }, runnerConstraints: { maxMinutes: 5 }, filesystemPosture: 'none', networkPosture: 'none', outputContractId: 'output.v1', moduleId: 'b0001-test', moduleVersion: '1.0.0', sourceAuthority: 'b0001-02-test', sourceIdempotencyKey: 'initial', ...overrides });

(skip ? describe.skip : describe)('B0001-02 durable Workflow profile settings', () => {
  let storage: PostgresStorageProvider;
  let service: WorkflowProfileService;

  beforeAll(async () => { storage = new PostgresStorageProvider(config); await storage.migrate(); service = new WorkflowProfileService(new PostgresWorkflowProfileRepository(storage)); });
  afterAll(async () => { if (!storage) return; await storage.execute('DELETE FROM workflow_profile_declarations WHERE profile_id = $1', [profileId]); await storage.close(); });

  it('round-trips the complete settings object and preserves idempotency/read lookup', async () => {
    const created = await service.declare(request());
    expect(created.status).toBe('created');
    expect(created.profile.agentSettings).toEqual(request().agentSettings);
    await expect(service.declare(request())).resolves.toMatchObject({ status: 'unchanged' });
    await expect(service.getExact(profileId, 1)).resolves.toMatchObject({ agentSettings: request().agentSettings });
    await expect(service.getEnabled(profileId)).resolves.toMatchObject({ agentSettings: request().agentSettings });
    await expect(storage.query('SELECT column_name FROM information_schema.columns WHERE table_name = $1 AND column_name IN (\'model_constraints\', \'agent_settings\') ORDER BY column_name', ['workflow_profile_declarations'])).resolves.toEqual([{ column_name: 'agent_settings' }]);
  });

  it('rejects a changed declaration under the reused source identity and leaves the original intact', async () => {
    await expect(service.declare(request({ agentSettings: { systemPrompt: 'Changed role policy.', modelChain: [{ provider: 'openrouter', model: 'vendor/model-name' }] } }))).rejects.toMatchObject({ code: 'WORKFLOW_PROFILE_SOURCE_CONFLICT' });
    await expect(service.getExact(profileId, 1)).resolves.toMatchObject({ agentSettings: request().agentSettings });
  });

  it('rejects incomplete direct persistence rather than fabricating settings', async () => {
    await expect(storage.execute(`INSERT INTO workflow_profile_declarations (profile_id, declaration_version, descriptor_digest, role_id, capability_ids, allowed_tool_operation_ids, agent_settings, runner_constraints, filesystem_posture, network_posture, output_contract_id, module_id, module_version, source_authority, source_idempotency_key, lifecycle) VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb,$8::jsonb,$9,$10,$11,$12,$13,$14,$15,$16)`, [`${profileId}.invalid`, 1, `sha256:${'b'.repeat(64)}`, 'invalid.role', JSON.stringify(['cap.execute']), JSON.stringify([]), JSON.stringify({ systemPrompt: 'missing model chain' }), JSON.stringify({}), 'none', 'none', 'output.v1', 'b0001-test', '1.0.0', 'b0001-02-test', 'invalid', 'enabled'])).rejects.toThrow();
    await expect(storage.query('SELECT profile_id FROM workflow_profile_declarations WHERE profile_id = $1', [`${profileId}.invalid`])).resolves.toEqual([]);
  });
});