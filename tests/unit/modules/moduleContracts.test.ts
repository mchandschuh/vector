import { describe, expect, it } from 'vitest';
import {
  activeRuntimeModuleIdentity,
  InMemoryModuleRegistry,
  isModuleInstallationStatus,
  isModuleSourceKind,
  ModuleRegistryConflictError,
  runtimeModuleIdentityFingerprint,
  sameRuntimeModuleIdentity,
  type DeclaredModuleSource,
  type InstalledModule,
  type LoadedModule,
  type LoadedModuleSource,
  type ModuleInstallationService,
  type ModuleLoader,
  type ModuleSourceVerifier,
  type RuntimeModuleIdentity,
  type VdbDomainModule,
} from '../../../src/core/contracts/index.js';
import { alphaDomainModule } from '../../fixtures/modules/contract-audit/alpha-domain.module.js';
import { EvidenceApplicabilityService } from '../../../src/core/applicability/index.js';

function source(overrides: Partial<LoadedModuleSource> = {}): LoadedModuleSource {
  return {
    moduleId: 'example-domain', moduleVersion: '1.0.0', sourceKind: 'local-path',
    canonicalSourceLocation: '/trusted/modules/example-domain', sourceLocation: '/trusted/modules/example-domain',
    entrypoint: 'dist/module.js', sourceIntegrity: 'sha256:abc', apiVersion: 1,
    verifiedAt: '2026-07-30T00:00:00.000Z', discovery: 'bootstrap-configured', ...overrides,
  };
}

function module(overrides: Partial<VdbDomainModule> = {}): VdbDomainModule {
  return {
    apiVersion: 1, id: 'example-domain', version: '1.0.0', describe: 'Synthetic generic module.',
    commands: [{
      apiVersion: 1, name: 'example', command: 'example', describe: 'Synthetic command.', supportsCommandFile: true,
      builder: (yargs) => yargs, parse: () => ({}), run: async () => ({ ok: true }),
    }],
    schemas: [{ logicalId: 'schema_example_thing', targetLogicalType: 'example-thing', title: 'Example schema', summary: 'Synthetic schema.', content: 'Synthetic schema contribution.', jsonSchema: { type: 'object' }, artifactPath: 'schemas/example.json', moduleId: 'example-domain', moduleVersion: '1.0.0', metadata: {} }],
    relationshipDefinitions: [{ definition: { logicalId: 'relationship_example_depends_on', predicate: 'dependsOn', category: 'logical', ownerModuleId: 'example-domain', ownerModuleVersion: '1.0.0' }, artifactPath: 'schemas/depends-on.json' }],
    validators: [{ id: 'example.validator', moduleId: 'example-domain', validateMutation: async () => [] }],
    auditProviders: [{ id: 'example.audit', audit: async () => [] }],
    ...overrides,
  };
}

function loaded(overrides: { module?: Partial<VdbDomainModule>; source?: Partial<LoadedModuleSource> } = {}): LoadedModule {
  return { module: module(overrides.module), source: source(overrides.source) };
}

function installation(status: InstalledModule['status']): InstalledModule {
  return { namespace: 'default', moduleId: 'example-domain', installationLogicalId: 'module-install-example-domain', moduleVersion: '1.0.0', sourceKind: 'package', sourceLocation: '@example/domain', canonicalSourceLocation: '@example/domain/index.js', entrypoint: 'module.js', apiVersion: 1, installedInNamespace: 'default', installedAt: '2026-07-30T00:00:00.000Z', installedBy: 'test', status };
}

describe('domain module public contracts', () => {
  it('accepts a synthetic non-SDLC module with all generic contribution slots', async () => {
    const candidate = alphaDomainModule;
    expect(candidate.id).toBe('audit-alpha');
    expect(candidate.schemas).toHaveLength(1);
    expect(candidate.relationshipDefinitions[0].definition.predicate).toBe('auditAlphaDependsOn');
    expect(candidate.relationshipDefinitions[1].definition).toMatchObject({ predicate: 'auditAlphaSupports', storageMode: 'asserted', carryPolicy: 'never' });
    expect(candidate.applicabilityProviders).toHaveLength(1);
    expect(candidate.validators?.[0]).toMatchObject({ id: 'audit-alpha.validator', moduleId: 'audit-alpha' });
    await expect(candidate.auditProviders?.[0].audit({})).resolves.toEqual([]);
  });

  it('submits a compound asserted observation through only the public mutation-plan facade', async () => {
    const execute = async (plan: unknown) => ({ operationReceipts: [{ ref: 'observation', op: 'create-record', resultId: 'rec_observation' }, { ref: 'supports', op: 'create-assertion', resultId: 'assert_supports' }], plan });
    const command = alphaDomainModule.commands.find((candidate) => candidate.name === 'audit-alpha observe');
    const result = await command!.run({}, { namespace: 'fixture', mutationPlans: { execute } } as never);
    expect(result).toMatchObject({ operationReceipts: [{ op: 'create-record' }, { op: 'create-assertion' }] });
    expect((result as { plan: { operations: readonly { op: string }[] } }).plan.operations).toMatchObject([{ op: 'create-record' }, { op: 'create-assertion' }]);
  });

  it('registers the fixture applicability provider without an SDLC-specific core branch', async () => {
    const registry = new InMemoryModuleRegistry();
    registry.register({ module: alphaDomainModule, source: source({ moduleId: 'audit-alpha', moduleVersion: '1.0.0' }) });
    const assertion = { definition: { namespace: 'fixture', definitionLogicalId: 'relationship_audit_alpha_supports', definitionVersion: 1, moduleId: 'audit-alpha', moduleVersion: '1.0.0' } };
    await expect(new EvidenceApplicabilityService(registry).evaluate({ assertion, evidence: [], currentSubjects: [] } as never)).resolves.toMatchObject({ state: 'eligible', evaluatedBy: { moduleId: 'audit-alpha', policyId: 'audit-alpha-applicability-v1' } });
  });

  it('has stable fingerprints and compares every runtime identity component', () => {
    const identity: RuntimeModuleIdentity = source();
    const reordered: RuntimeModuleIdentity = { apiVersion: 1, entrypoint: 'dist/module.js', canonicalSourceLocation: '/trusted/modules/example-domain', sourceKind: 'local-path', moduleVersion: '1.0.0', moduleId: 'example-domain', sourceIntegrity: 'sha256:abc' };
    expect(runtimeModuleIdentityFingerprint(identity)).toBe(runtimeModuleIdentityFingerprint(reordered));
    expect(sameRuntimeModuleIdentity(identity, { ...identity, moduleVersion: '1.0.1' })).toBe(false);
    expect(sameRuntimeModuleIdentity(identity, { ...identity, sourceKind: 'package' })).toBe(false);
    expect(sameRuntimeModuleIdentity(identity, { ...identity, canonicalSourceLocation: '/elsewhere' })).toBe(false);
    expect(sameRuntimeModuleIdentity(identity, { ...identity, entrypoint: 'other.js' })).toBe(false);
    expect(sameRuntimeModuleIdentity(identity, { ...identity, sourceIntegrity: 'sha256:def' })).toBe(false);
    expect(sameRuntimeModuleIdentity(identity, { ...identity, apiVersion: 1 })).toBe(true);
  });

  it('distinguishes absent integrity from an empty integrity value', () => {
    const identity = source();
    expect(sameRuntimeModuleIdentity({ ...identity, sourceIntegrity: undefined }, { ...identity, sourceIntegrity: '' })).toBe(false);
  });

  it('recognizes only supported source kinds and installation statuses', () => {
    expect(isModuleSourceKind('local-path')).toBe(true);
    expect(isModuleSourceKind('remote-url')).toBe(false);
    expect(isModuleInstallationStatus('active')).toBe(true);
    expect(isModuleInstallationStatus('removed')).toBe(false);
  });

  it('produces active runtime identity only for active installations', () => {
    expect(activeRuntimeModuleIdentity(installation('active'))).toMatchObject({ moduleId: 'example-domain', canonicalSourceLocation: '@example/domain/index.js' });
    expect(activeRuntimeModuleIdentity(installation('disabled'))).toBeUndefined();
    expect(activeRuntimeModuleIdentity(installation('unavailable'))).toBeUndefined();
  });
});

describe('InMemoryModuleRegistry', () => {
  it('registers modules, retrieves them by stable ID, and returns an ID-sorted snapshot', () => {
    const registry = new InMemoryModuleRegistry();
    const zeta = loaded({ module: { id: 'zeta-domain' }, source: { moduleId: 'zeta-domain' } });
    const alpha = loaded({ module: { id: 'alpha-domain' }, source: { moduleId: 'alpha-domain' } });
    registry.register(zeta); registry.register(alpha);
    expect(registry.get('alpha-domain')).toBe(alpha);
    expect(registry.getAll().map((entry) => entry.module.id)).toEqual(['alpha-domain', 'zeta-domain']);
  });

  it('rejects a duplicate loaded module ID even when its runtime identity matches', () => {
    const registry = new InMemoryModuleRegistry(); const first = loaded(); const repeat = loaded();
    registry.register(first);
    expect(() => registry.register(repeat)).toThrow('Registry collision');
    expect(registry.getAll()).toHaveLength(1);
    expect(registry.get('example-domain')).toBe(first);
  });

  it.each([
    ['version', { moduleVersion: '2.0.0' }],
    ['source location', { canonicalSourceLocation: '/trusted/other', sourceLocation: '/trusted/other' }],
    ['entrypoint', { entrypoint: 'other.js' }],
    ['integrity', { sourceIntegrity: 'sha256:changed' }],
  ])('rejects an identity conflict by %s without overwriting the original', (_label, changed) => {
    const registry = new InMemoryModuleRegistry(); const first = loaded(); const candidate = loaded({ source: changed });
    registry.register(first);
    expect(() => registry.register(candidate)).toThrow(ModuleRegistryConflictError);
    expect(registry.get('example-domain')).toBe(first);
  });

  it('rejects a declared module/source ID mismatch before it can enter the registry', () => {
    const registry = new InMemoryModuleRegistry(); const mismatch = loaded({ source: { moduleId: 'different-domain' } });
    expect(() => registry.register(mismatch)).toThrow(ModuleRegistryConflictError);
    expect(registry.getAll()).toEqual([]);
  });
});

describe('module service contract composition', () => {
  it('composes fake verifier, loader, registry, and installation service without filesystem imports or storage writes', async () => {
    const declared: DeclaredModuleSource = { moduleId: 'example-domain', sourceKind: 'local-path', sourceLocation: './example', entrypoint: 'module.js' };
    const verifier: ModuleSourceVerifier = { verify: async (input) => source({ moduleId: input.moduleId, sourceLocation: '/trusted/example', canonicalSourceLocation: '/trusted/example', entrypoint: input.entrypoint ?? 'module.js' }) };
    const verified = await verifier.verify(declared, { trustedLocalRoots: ['/trusted'], allowPackageResolution: false });
    const loader: ModuleLoader = { loadBootstrap: async () => [{ module: module(), source: verified }], loadInstalled: async () => [] };
    const registry = new InMemoryModuleRegistry(); (await loader.loadBootstrap([declared])).forEach((entry) => registry.register(entry));
    const service: ModuleInstallationService = {
      list: async () => [installation('active')],
      listReports: async () => [],
      show: async () => undefined,
      install: async () => ({ installation: installation('active'), outcome: 'unchanged', installedSchemaLogicalIds: [], installedRelationshipDefinitionLogicalIds: [] }),
      validate: async () => ({ moduleId: 'example-domain', namespace: 'default', valid: true, checks: [{ code: 'CONTRACT_ONLY', passed: true, message: 'No storage implementation invoked.' }] }),
      diagnose: async () => [],
    };
    expect(registry.get('example-domain')?.source.canonicalSourceLocation).toBe('/trusted/example');
    expect((await service.validate({ moduleId: 'example-domain', namespace: 'default' })).valid).toBe(true);
    expect(await service.diagnose()).toEqual([]);
  });
});
