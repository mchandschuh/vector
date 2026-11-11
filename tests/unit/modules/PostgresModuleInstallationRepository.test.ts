import { describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { PostgresModuleInstallationRepository } from '../../../src/core/modules/PostgresModuleInstallationRepository.js';
import type { StorageProvider, StorageProviderTx } from '../../../src/core/contracts/StorageProvider.js';

describe('PostgresModuleInstallationRepository', () => {
  it('maps persisted installation rows and scopes optional namespace list queries', async () => {
    const query = vi.fn().mockResolvedValue([{ namespace: 'team', module_id: 'demo', installation_logical_id: 'log_install', module_version: '1.2.3', source_kind: 'local-path', source_location: '/source', canonical_source_location: '/canonical', entrypoint: 'index.js', source_integrity: null, api_version: 1, installation_record_id: null, installed_at: '2026-01-01T00:00:00.000Z', installed_by: 'test', status: 'active' }]);
    const repository = new PostgresModuleInstallationRepository({ query } as unknown as StorageProvider);
    await expect(repository.list('team')).resolves.toEqual([expect.objectContaining({ namespace: 'team', moduleId: 'demo', installationLogicalId: 'log_install', sourceIntegrity: undefined, installationRecordId: undefined })]);
    expect(query).toHaveBeenCalledWith(expect.stringContaining('WHERE namespace = $1'), ['team']);
  });

  it('uses only the supplied transaction to find and upsert an active projection', async () => {
    const tx: StorageProviderTx = { query: vi.fn().mockResolvedValue([{ module_version: '1.0.0', installation_logical_id: 'log_existing' }]), execute: vi.fn().mockResolvedValue(1) };
    const repository = new PostgresModuleInstallationRepository({} as StorageProvider);
    await expect(repository.find(tx, 'team', 'demo')).resolves.toEqual({ moduleVersion: '1.0.0', installationLogicalId: 'log_existing' });
    await expect(repository.upsertActive(tx, { namespace: 'team', installationLogicalId: 'log_existing', source: { moduleId: 'demo', moduleVersion: '1.1.0', sourceKind: 'local-path', sourceLocation: '/source', canonicalSourceLocation: '/canonical', entrypoint: 'index.js', apiVersion: 1, verifiedAt: '2026-01-01T00:00:00.000Z', discovery: 'persisted-installation' }, installationFingerprint: 'sha256:desired-state', configuration: {}, installedAt: '2026-01-02T00:00:00.000Z', installedBy: 'installer' })).resolves.toMatchObject({ moduleId: 'demo', installedInNamespace: 'team', status: 'active' });
    expect(tx.execute).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO installed_modules'), expect.arrayContaining(['team', 'demo', 'log_existing']));
    expect(tx.execute).toHaveBeenCalledWith(expect.stringContaining('installation_fingerprint_hash'), expect.arrayContaining(['team', 'demo', 'sha256:desired-state', createHash('md5').update('sha256:desired-state').digest('hex')]));
  });

  it('uses a transaction-scoped namespace/module advisory lock before lifecycle writes', async () => {
    const tx: StorageProviderTx = { query: vi.fn().mockResolvedValue([]), execute: vi.fn() };
    await new PostgresModuleInstallationRepository({} as StorageProvider).lockInstallation(tx, 'team', 'demo');
    expect(tx.query).toHaveBeenCalledWith(expect.stringContaining('pg_advisory_xact_lock'), ['module-installation:team:demo']);
  });

  it('locks status transitions and queries all guarded-purge dependency classes in the supplied transaction', async () => {
    const row = { namespace: 'team', module_id: 'demo', installation_logical_id: 'log_install', module_version: '1.0.0', source_kind: 'local-path', source_location: '/source', canonical_source_location: '/canonical', entrypoint: 'index.js', source_integrity: null, api_version: 1, installation_record_id: null, installed_at: '2026-01-01T00:00:00.000Z', installed_by: 'test', status: 'active' };
    const tx: StorageProviderTx = { query: vi.fn().mockResolvedValueOnce([row]).mockResolvedValueOnce([{ activeDefinitionProjections: 1, activeGovernedRelationships: 2, currentModuleSchemas: 3 }]), execute: vi.fn().mockResolvedValue(1) };
    const repository = new PostgresModuleInstallationRepository({} as StorageProvider);

    await expect(repository.transitionStatus(tx, 'team', 'demo', 'disabled', '2026-01-02T00:00:00.000Z')).resolves.toMatchObject({ changed: true, installation: { installationLogicalId: 'log_install', status: 'disabled' } });
    await expect(repository.dependencies(tx, 'team', 'demo')).resolves.toEqual({ activeDefinitionProjections: 1, activeGovernedRelationships: 2, currentModuleSchemas: 3 });
    await repository.purge(tx, 'team', 'demo');

    expect(tx.query).toHaveBeenNthCalledWith(1, expect.stringContaining('FOR UPDATE'), ['team', 'demo']);
    expect(tx.query).toHaveBeenNthCalledWith(2, expect.stringContaining('active_relationship_definitions'), ['team', 'demo']);
    expect(tx.execute).toHaveBeenNthCalledWith(1, expect.stringContaining('UPDATE installed_modules SET status'), ['disabled', '2026-01-02T00:00:00.000Z', 'team', 'demo']);
    expect(tx.execute).toHaveBeenNthCalledWith(2, expect.stringContaining('DELETE FROM installed_modules'), ['team', 'demo']);
  });
});