import { describe, expect, it, vi } from 'vitest';
import { PostgresModuleInstallationService } from '../../../src/core/modules/PostgresModuleInstallationService.js';
import { ModuleInstallationInUseError, ModuleUnavailableError, ModuleUpgradeCompatibilityError } from '../../../src/core/modules/moduleErrors.js';
import type { StorageProvider, StorageProviderTx } from '../../../src/core/contracts/StorageProvider.js';
import type { ModuleRegistry } from '../../../src/core/modules/moduleRegistry.js';
import type { IdGenerator } from '../../../src/core/contracts/IdGenerator.js';
import type { Clock } from '../../../src/core/contracts/Clock.js';
import { PostgresModuleInstallationRepository } from '../../../src/core/modules/PostgresModuleInstallationRepository.js';
import { moduleInstallationFingerprint } from '../../../src/core/modules/moduleInstallationFingerprint.js';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const installation = { namespace: 'team', moduleId: 'demo', installationLogicalId: 'log_demo', moduleVersion: '1.0.0', sourceKind: 'local-path' as const, sourceLocation: '/source', canonicalSourceLocation: '/canonical', entrypoint: 'index.js', apiVersion: 1 as const, installedInNamespace: 'team', installedAt: '2026-01-01T00:00:00.000Z', installedBy: 'test', status: 'disabled' as const };

function fixture(overrides: Partial<PostgresModuleInstallationRepository> = {}) {
  const tx: StorageProviderTx = { query: vi.fn(), execute: vi.fn() };
  const storage = { withTransaction: vi.fn(async (fn) => fn(tx)) } as unknown as StorageProvider;
  const repository = { lockInstallation: vi.fn(), transitionStatus: vi.fn().mockResolvedValue({ installation, changed: true }), find: vi.fn().mockResolvedValue({ moduleVersion: '1.0.0', installationLogicalId: 'log_demo' }), dependencies: vi.fn().mockResolvedValue({ activeDefinitionProjections: 0, activeGovernedRelationships: 0, currentModuleSchemas: 0 }), purge: vi.fn().mockResolvedValue(undefined), ...overrides } as unknown as PostgresModuleInstallationRepository;
  const service = new PostgresModuleInstallationService(storage, { get: vi.fn() } as unknown as ModuleRegistry, {} as IdGenerator, { now: () => '2026-01-02T00:00:00.000Z' } as Clock, repository, { assertInstallable: vi.fn() });
  return { service, repository };
}

describe('PostgresModuleInstallationService lifecycle', () => {
  it('runs the definition preflight before opening an installation transaction', async () => {
    const tx: StorageProviderTx = { query: vi.fn(), execute: vi.fn() };
    const storage = { withTransaction: vi.fn(async (fn) => fn(tx)) } as unknown as StorageProvider;
    const loaded = {
      module: { id: 'demo', version: '1.0.0', schemas: [], relationshipDefinitions: [] },
      source: { sourceKind: 'local-path' as const, sourceLocation: '/trusted/demo' },
    };
    const registry = { get: vi.fn(() => loaded) } as unknown as ModuleRegistry;
    const rejection = new Error('catalog audit failed');
    const preflight = { assertInstallable: vi.fn().mockRejectedValue(rejection) };
    const service = new PostgresModuleInstallationService(storage, registry, {} as IdGenerator, { now: () => '2026-01-02T00:00:00.000Z' } as Clock, undefined, preflight);

    await expect(service.install({ namespace: 'team', moduleId: 'demo' })).rejects.toBe(rejection);
    expect(preflight.assertInstallable).toHaveBeenCalledWith(loaded);
    expect(storage.withTransaction).not.toHaveBeenCalled();
  });

  it('prevents transaction entry when relationship-definition auditing rejects the loaded module', async () => {
    const tx: StorageProviderTx = { query: vi.fn(), execute: vi.fn() };
    const storage = { withTransaction: vi.fn(async (fn) => fn(tx)) } as unknown as StorageProvider;
    const loaded = { module: { id: 'demo', version: '1.0.0', schemas: [], relationshipDefinitions: [{ artifactPath: 'relationships/broken.definition.json', definition: {} }] }, source: { sourceKind: 'local-path' as const, sourceLocation: '/trusted/demo' } };
    const registry = { get: vi.fn(() => loaded) } as unknown as ModuleRegistry;
    const preflight = { assertInstallable: vi.fn().mockRejectedValue(new Error('INVALID_RELATIONSHIP_DEFINITION')) };
    const service = new PostgresModuleInstallationService(storage, registry, {} as IdGenerator, { now: () => '2026-01-02T00:00:00.000Z' } as Clock, undefined, preflight);

    await expect(service.install({ namespace: 'team', moduleId: 'demo' })).rejects.toThrow('INVALID_RELATIONSHIP_DEFINITION');
    expect(preflight.assertInstallable).toHaveBeenCalledWith(loaded);
    expect(storage.withTransaction).not.toHaveBeenCalled();
  });

  it('does not re-run contributions or upsert when the active desired installation fingerprint matches', async () => {
    const tx: StorageProviderTx = { query: vi.fn(), execute: vi.fn() };
    const storage = { withTransaction: vi.fn(async (fn) => fn(tx)) } as unknown as StorageProvider;
    const loaded = { module: { id: 'demo', version: '1.0.0', schemas: [], relationshipDefinitions: [] }, source: { moduleId: 'demo', moduleVersion: '1.0.0', sourceKind: 'local-path' as const, sourceLocation: '/trusted/demo', canonicalSourceLocation: '/trusted/demo', entrypoint: 'index.mjs', apiVersion: 1 as const, verifiedAt: 'now', discovery: 'bootstrap-configured' as const } };
    const active = { ...installation, status: 'active' as const, sourceLocation: '/trusted/demo', canonicalSourceLocation: '/trusted/demo', entrypoint: 'index.mjs' };
    const repository = { lockInstallation: vi.fn(), find: vi.fn().mockResolvedValue({ moduleVersion: '1.0.0', installationLogicalId: 'log_demo', installationFingerprint: moduleInstallationFingerprint(loaded, { mode: 'safe' }), status: 'active' }), read: vi.fn().mockResolvedValue(active), upsertActive: vi.fn() } as unknown as PostgresModuleInstallationRepository;
    const service = new PostgresModuleInstallationService(storage, { get: vi.fn(() => loaded) } as unknown as ModuleRegistry, {} as IdGenerator, { now: () => '2026-01-02T00:00:00.000Z' } as Clock, repository, { assertInstallable: vi.fn() });

    await expect(service.install({ namespace: 'team', moduleId: 'demo', configuration: { mode: 'safe' } })).resolves.toMatchObject({ outcome: 'unchanged', installedSchemaLogicalIds: [], installedRelationshipDefinitionLogicalIds: [] });
    expect(repository.read).toHaveBeenCalledWith(tx, 'team', 'demo');
    expect(repository.upsertActive).not.toHaveBeenCalled();
  });

  it('prefers an explicit verified candidate to an already runtime-loaded installation', async () => {
    const tx: StorageProviderTx = { query: vi.fn(), execute: vi.fn() };
    const storage = { withTransaction: vi.fn(async (fn) => fn(tx)) } as unknown as StorageProvider;
    const runtimeLoaded = { module: { id: 'demo', version: '1.0.0', schemas: [], relationshipDefinitions: [] }, source: { moduleId: 'demo', moduleVersion: '1.0.0', sourceKind: 'local-path' as const, sourceLocation: '/old', canonicalSourceLocation: '/old', entrypoint: 'index.mjs', sourceIntegrity: 'sha256:old', apiVersion: 1 as const, verifiedAt: 'now', discovery: 'persisted-installation' as const } };
    const candidate = { ...runtimeLoaded, source: { ...runtimeLoaded.source, sourceLocation: '/new', canonicalSourceLocation: '/new', sourceIntegrity: 'sha256:new', discovery: 'bootstrap-configured' as const } };
    const repository = { lockInstallation: vi.fn(), find: vi.fn().mockResolvedValue(null), upsertActive: vi.fn().mockResolvedValue({ ...installation, status: 'active' }) } as unknown as PostgresModuleInstallationRepository;
    const service = new PostgresModuleInstallationService(storage, { get: vi.fn(() => runtimeLoaded) } as unknown as ModuleRegistry, { generateLogicalId: () => 'log_demo' } as IdGenerator, { now: () => '2026-01-02T00:00:00.000Z' } as Clock, repository, { assertInstallable: vi.fn() }, undefined, { load: vi.fn().mockResolvedValue(candidate) });

    await service.install({ namespace: 'team', moduleId: 'demo' });
    expect(repository.upsertActive).toHaveBeenCalledWith(tx, expect.objectContaining({ source: candidate.source }));
  });

  it('compiles module schemas against the checked-in trusted core common-types resource', async () => {
    const root = mkdtempSync(join(tmpdir(), 'vector-common-types-'));
    const moduleRoot = join(root, 'sdlc');
    mkdirSync(join(root, 'core', 'schemas', 'common-types'), { recursive: true });
    mkdirSync(moduleRoot, { recursive: true });
    writeFileSync(join(root, 'core', 'schemas', 'common-types', 'core-common-types.schema.json'), JSON.stringify({ $id: 'vdb://schemas/core/common-types/1', $defs: { identifier: { type: 'string', minLength: 1 } } }));
    const tx: StorageProviderTx = { query: vi.fn().mockResolvedValue([]), execute: vi.fn() };
    const storage = { withTransaction: vi.fn(async (fn) => fn(tx)) } as unknown as StorageProvider;
    const loaded = { module: { id: 'demo', version: '1.0.0', schemas: [{ logicalId: 'schema_demo', targetLogicalType: 'demo', title: 'Demo', summary: '', content: '', moduleId: 'demo', moduleVersion: '1.0.0', artifactPath: 'schema.json', metadata: {}, jsonSchema: { type: 'object', properties: { id: { $ref: 'vdb://schemas/core/common-types/1#/$defs/identifier' } } } }], relationshipDefinitions: [] }, source: { moduleId: 'demo', moduleVersion: '1.0.0', sourceKind: 'local-path' as const, sourceLocation: moduleRoot, canonicalSourceLocation: moduleRoot, entrypoint: 'index.mjs', apiVersion: 1 as const, verifiedAt: 'now', discovery: 'bootstrap-configured' as const } };
    const repository = { lockInstallation: vi.fn(), find: vi.fn().mockResolvedValue(null), upsertActive: vi.fn().mockResolvedValue({ ...installation, status: 'active' }) } as unknown as PostgresModuleInstallationRepository;
    const service = new PostgresModuleInstallationService(storage, { get: vi.fn(() => loaded) } as unknown as ModuleRegistry, { generateLogicalId: () => 'log_demo', generateRecordId: () => 'rec_demo' } as unknown as IdGenerator, { now: () => '2026-01-02T00:00:00.000Z' } as Clock, repository, { assertInstallable: vi.fn() });

    await expect(service.install({ namespace: 'team', moduleId: 'demo' })).resolves.toMatchObject({ outcome: 'installed' });
  });

  it('rejects a changed relationship policy with governed edges unless an explicit compatibility plan is supplied', async () => {
    const tx: StorageProviderTx = { query: vi.fn().mockResolvedValue([{ governed_count: 2, active_policy: { logicalId: 'definition_demo', predicate: 'implements', ownerModuleId: 'demo', ownerModuleVersion: '1.0.0' } }]), execute: vi.fn() };
    const storage = { withTransaction: vi.fn(async (fn) => fn(tx)) } as unknown as StorageProvider;
    const loaded = { module: { id: 'demo', version: '2.0.0', schemas: [], relationshipDefinitions: [{ artifactPath: 'relationships/implements.json', definition: { logicalId: 'definition_demo', predicate: 'implements', ownerModuleId: 'demo', ownerModuleVersion: '2.0.0' } }] }, source: { moduleId: 'demo', moduleVersion: '2.0.0', sourceKind: 'local-path' as const, sourceLocation: '/trusted/demo', canonicalSourceLocation: '/trusted/demo', entrypoint: 'index.mjs', apiVersion: 1 as const, verifiedAt: 'now', discovery: 'bootstrap-configured' as const } };
    const repository = { lockInstallation: vi.fn(), find: vi.fn().mockResolvedValue({ moduleVersion: '1.0.0', installationLogicalId: 'log_demo' }), upsertActive: vi.fn() } as unknown as PostgresModuleInstallationRepository;
    const service = new PostgresModuleInstallationService(storage, { get: vi.fn(() => loaded) } as unknown as ModuleRegistry, {} as IdGenerator, { now: () => '2026-01-02T00:00:00.000Z' } as Clock, repository, { assertInstallable: vi.fn() });

    await expect(service.install({ namespace: 'team', moduleId: 'demo' })).rejects.toMatchObject({ details: { definitionLogicalId: 'definition_demo', governedRelationshipCount: 2 } } satisfies Partial<ModuleUpgradeCompatibilityError>);
    expect(repository.upsertActive).not.toHaveBeenCalled();
  });

  it('transitions a projection without deleting its stable installation identity', async () => {
    const { service, repository } = fixture();
    await expect(service.transitionStatus({ namespace: 'team', moduleId: 'demo', targetStatus: 'disabled', changedBy: 'operator' })).resolves.toMatchObject({ outcome: 'changed', installation: { installationLogicalId: 'log_demo', status: 'disabled' } });
    expect(repository.transitionStatus).toHaveBeenCalledWith(expect.anything(), 'team', 'demo', 'disabled', '2026-01-02T00:00:00.000Z');
  });

  it('rejects guarded purge when governed dependencies exist and never deletes the projection', async () => {
    const { service, repository } = fixture({ dependencies: vi.fn().mockResolvedValue({ activeDefinitionProjections: 1, activeGovernedRelationships: 2, currentModuleSchemas: 3 }) });
    await expect(service.purge({ namespace: 'team', moduleId: 'demo' })).rejects.toMatchObject({ details: { dependencies: { activeDefinitionProjections: 1, activeGovernedRelationships: 2, currentModuleSchemas: 3 } } } satisfies Partial<ModuleInstallationInUseError>);
    expect(repository.purge).not.toHaveBeenCalled();
  });

  it('allows purge only with zero dependencies and protects core from transitions and purge', async () => {
    const { service, repository } = fixture();
    await service.purge({ namespace: 'team', moduleId: 'demo' });
    expect(repository.purge).toHaveBeenCalledWith(expect.anything(), 'team', 'demo');
    await expect(service.transitionStatus({ namespace: 'default', moduleId: 'core', targetStatus: 'disabled', changedBy: 'operator' })).rejects.toBeInstanceOf(ModuleUnavailableError);
    await expect(service.purge({ namespace: 'default', moduleId: 'core' })).rejects.toBeInstanceOf(ModuleUnavailableError);
  });

  it('reports persisted provenance, registration, and a matching verified runtime', async () => {
    const active = { ...installation, status: 'active' as const, sourceKind: 'local-path' as const, sourceLocation: '/source', canonicalSourceLocation: '/canonical', entrypoint: 'index.js', moduleVersion: '1.0.0', apiVersion: 1 as const };
    const repository = { list: vi.fn().mockResolvedValue([active]), dependencies: vi.fn().mockResolvedValue({ currentModuleSchemas: 2, activeDefinitionProjections: 3, activeGovernedRelationships: 4 }) } as unknown as PostgresModuleInstallationRepository;
    const loaded = { module: { id: 'demo', version: '1.0.0' }, source: { moduleId: 'demo', moduleVersion: '1.0.0', sourceKind: 'local-path' as const, sourceLocation: '/source', canonicalSourceLocation: '/canonical', entrypoint: 'index.js', apiVersion: 1 as const } };
    const service = new PostgresModuleInstallationService({ withTransaction: vi.fn(async (fn) => fn({})) } as unknown as StorageProvider, { get: vi.fn(() => loaded) } as unknown as ModuleRegistry, {} as IdGenerator, { now: () => 'now' } as Clock, repository, { assertInstallable: vi.fn() });
    await expect(service.show({ namespace: 'team', moduleId: 'demo' })).resolves.toMatchObject({ installation: { moduleId: 'demo' }, runtime: { state: 'loaded', sourceVerified: true, identityMatchesInstallation: true }, registration: { currentModuleSchemas: 2, activeDefinitionProjections: 3, activeGovernedRelationships: 4 } });
    await expect(service.validate({ namespace: 'team', moduleId: 'demo' })).resolves.toMatchObject({ valid: true });
  });

  it('diagnoses an active persisted module that is unavailable at runtime with a repair action', async () => {
    const active = { ...installation, status: 'active' as const };
    const { service } = fixture({ list: vi.fn().mockResolvedValue([active]), dependencies: vi.fn().mockResolvedValue({ currentModuleSchemas: 0, activeDefinitionProjections: 0, activeGovernedRelationships: 0 }) });
    await expect(service.diagnose('team')).resolves.toEqual([expect.objectContaining({ code: 'MODULE_UNAVAILABLE', severity: 'error', details: { repairHint: expect.any(String) } })]);
    await expect(service.validate({ namespace: 'team', moduleId: 'demo' })).resolves.toMatchObject({ valid: false, checks: expect.arrayContaining([expect.objectContaining({ code: 'MODULE_RUNTIME_LOADED', passed: false })]) });
  });

  it('adds owner-unavailable diagnostics when active policy projections exist for an unavailable runtime module', async () => {
    const active = { ...installation, status: 'active' as const };
    const { service } = fixture({
      list: vi.fn().mockResolvedValue([active]),
      dependencies: vi.fn().mockResolvedValue({ currentModuleSchemas: 0, activeDefinitionProjections: 2, activeGovernedRelationships: 0 }),
    });
    await expect(service.diagnose('team')).resolves.toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'MODULE_UNAVAILABLE', severity: 'error' }),
      expect.objectContaining({ code: 'MODULE_POLICY_OWNER_UNAVAILABLE', severity: 'error', details: { activeDefinitionProjections: 2, repairHint: expect.any(String) } }),
    ]));
  });
});