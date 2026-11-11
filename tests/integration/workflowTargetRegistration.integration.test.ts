import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { VdbResolvedConfig } from '../../src/core/config/configTypes.js';
import type { ModuleRegistry } from '../../src/core/modules/moduleRegistry.js';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.js';
import type { WorkflowTarget } from '../../src/core/workflow/contracts.js';
import { PostgresWorkflowTargetRegistrationRepository } from '../../src/core/workflow/PostgresWorkflowTargetRegistrationRepository.js';
import { WorkflowTargetProviderRegistry } from '../../src/core/workflow/WorkflowTargetProviderRegistry.js';
import { WorkflowTargetService } from '../../src/core/workflow/WorkflowTargetService.js';

const skip = process.env.SKIP_INTEGRATION_TESTS === '1';
const namespace = `workflow-target-${Date.now()}_${process.pid}`;
const config: VdbResolvedConfig = { provider: 'postgresql', database: { host: process.env.VDB_DB_HOST || 'localhost', port: Number(process.env.VDB_DB_PORT || 5432), database: process.env.VDB_DB_NAME || 'vdb_test', user: process.env.VDB_DB_USER || 'postgres', password: process.env.VDB_DB_PASSWORD || '', ssl: process.env.VDB_DB_SSL === 'true' }, embedding: { provider: 'openrouter', model: 'test', apiKey: 'test', dimensions: 1536 }, logging: { level: 'info', format: 'text' }, resolvedAt: new Date() };
const digest = `sha256:${'b'.repeat(64)}` as const;
const exact = { namespace, logicalId: 'target', recordId: `${namespace}-target-v1`, version: 1 };
const resolved: WorkflowTarget = { providerId: 'test.workflow-target', providerVersion: '1.0.0', target: exact, versionDigest: digest, repositoryScope: { repository: { namespace, logicalId: 'repository', recordId: `${namespace}-repository-v1`, version: 1 }, branch: 'main' } };

(skip ? describe.skip : describe)('generic Workflow target registration (P6-03 C1)', () => {
  let storage: PostgresStorageProvider; let service: WorkflowTargetService;
  beforeAll(async () => {
    storage = new PostgresStorageProvider(config); await storage.migrate(); await storage.execute('INSERT INTO namespaces (name) VALUES ($1)', [namespace]);
    const registry: ModuleRegistry = { get: () => undefined, getAll: () => [{ module: { workflowTargetProviders: [{ providerId: resolved.providerId, version: resolved.providerVersion, resolveTarget: async (record: { ref: typeof exact }) => record.ref.recordId === 'reject' ? { ...resolved, target: { ...resolved.target, recordId: 'different' } } : resolved }] } }], register: () => undefined } as unknown as ModuleRegistry;
    service = new WorkflowTargetService(new WorkflowTargetProviderRegistry(registry), new PostgresWorkflowTargetRegistrationRepository(storage), { getExact: async (ref) => ({ ref, logicalType: 'test-target', payload: {} }) });
  });
  afterAll(async () => {
    if (!storage) return;
    await storage.execute('DELETE FROM workflow_target_registrations WHERE target_namespace = $1', [namespace]);
    await storage.execute('DELETE FROM namespaces WHERE name = $1', [namespace]);
    await expect(storage.query('SELECT name FROM namespaces WHERE name = $1', [namespace])).resolves.toEqual([]);
    await storage.close();
  });

  it('persists and reads every exact target and repository version, then replays identically', async () => {
    const request = { providerId: resolved.providerId, target: exact, sourceIdempotencyKey: `${namespace}-source-1` };
    await expect(service.register(request)).resolves.toMatchObject({ status: 'created', registration: { target: exact, versionDigest: digest, repositoryScope: resolved.repositoryScope } });
    await expect(service.register(request)).resolves.toMatchObject({ status: 'unchanged', registration: { target: exact } });
    await expect(service.get(resolved.providerId, exact)).resolves.toMatchObject({ target: exact, repositoryScope: resolved.repositoryScope, sourceIdempotencyKey: request.sourceIdempotencyKey });
    await expect(storage.query<{ count: string }>('SELECT count(*)::text AS count FROM workflow_target_registrations WHERE target_namespace = $1', [namespace])).resolves.toEqual([{ count: '1' }]);
    await expect(storage.migrate()).resolves.toBeUndefined();
  });

  it('rejects a mismatched exact target and proves no target state persisted after the rejection', async () => {
    const rejected = { ...exact, recordId: 'reject' };
    await expect(service.register({ providerId: resolved.providerId, target: rejected, sourceIdempotencyKey: `${namespace}-rejected-source` })).rejects.toMatchObject({ code: 'WORKFLOW_CONTRACT_INVALID', reasonCode: 'WORKFLOW_TARGET_IDENTITY_MISMATCH' });
    await expect(service.get(resolved.providerId, rejected)).resolves.toBeNull();
    await expect(storage.query<{ count: string }>('SELECT count(*)::text AS count FROM workflow_target_registrations WHERE provider_id = $1 AND source_idempotency_key = $2', [resolved.providerId, `${namespace}-rejected-source`])).resolves.toEqual([{ count: '0' }]);
  });
});