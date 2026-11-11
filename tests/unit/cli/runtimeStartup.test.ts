import { describe, expect, it, vi } from 'vitest';
import { startCliRuntime, startEmergencyCliRuntime, startStorageMigrationRuntime } from '../../../src/core/cli/runtimeStartup.js';
import type { VdbResolvedConfig } from '../../../src/core/config/configTypes.js';
import type { VdbCommandContext } from '../../../src/core/contracts/VdbCommandContext.js';
import type { VdbCommandModule } from '../../../src/core/contracts/VdbCommandModule.js';
import type { InstalledModule } from '../../../src/core/modules/moduleIdentity.js';
import type { LoadedModule } from '../../../src/core/modules/moduleLoader.js';
import { ModuleConflictError } from '../../../src/core/modules/moduleErrors.js';
import { RegistryCollisionError } from '../../../src/core/contracts/RegistryCollisionError.js';

const config: VdbResolvedConfig = { cwd: process.cwd(), resolvedAt: new Date(), database: { host: 'localhost', port: 5432, database: 'test', user: 'test', password: '' }, embedding: { provider: 'local', model: 'test' }, logging: { level: 'error', format: 'text' }, modules: { trustedLocalRoots: [], allowPackageResolution: false, requiredIntegrity: true, installCandidates: [] } };
const command = (name: string): VdbCommandModule => ({ apiVersion: 1, name, command: name, describe: name, supportsCommandFile: true, builder: (value) => value, parse: () => ({}), run: async () => ({}) });
const installation = (namespace = 'one', patch: Partial<InstalledModule> = {}): InstalledModule => ({ namespace, moduleId: 'fixture-module', installationLogicalId: `install-${namespace}`, moduleVersion: '1.0.0', sourceKind: 'local-path', sourceLocation: '/trusted/fixture', canonicalSourceLocation: '/trusted/fixture', entrypoint: 'index.mjs', sourceIntegrity: 'sha256:abc', apiVersion: 1, installedInNamespace: namespace, installedAt: 'now', installedBy: 'test', status: 'active', ...patch });
const loaded = (moduleCommand = command('fixture command')): LoadedModule => ({ module: { apiVersion: 1, id: 'fixture-module', version: '1.0.0', describe: 'fixture', commands: [moduleCommand], schemas: [], relationshipDefinitions: [] }, source: { ...installation(), verifiedAt: 'now', discovery: 'persisted-installation' } });
function fixture(installs: readonly InstalledModule[]) { const calls: string[] = []; const migrate = vi.fn(async () => { calls.push('migrate'); }); const list = vi.fn(async () => { calls.push('list'); return installs; }); const close = vi.fn().mockResolvedValue(undefined); const context = { storage: { migrate }, moduleInstallations: { list } } as unknown as VdbCommandContext; let registry: { getNames: () => string[] } | undefined; const createContext = ((options: { registry: typeof registry; moduleRegistry: unknown }) => { registry = options.registry; return { context: { ...context, registry: options.registry, moduleRegistry: options.moduleRegistry }, close }; }) as never; return { calls, close, context, get registry() { return registry; }, createContext }; }

describe('startCliRuntime', () => {
  it('reads active rows across namespaces, dedupes identical identities, and composes commands without migration', async () => {
    const state = fixture([installation('one'), installation('two'), installation('disabled', { status: 'disabled' })]); const loadInstalled = vi.fn(async (items: readonly InstalledModule[]) => { state.calls.push('load'); expect(items).toHaveLength(1); return [loaded()]; });
    const runtime = await startCliRuntime({ discoverCommands: async () => { state.calls.push('discover'); return [command('core')]; }, resolveConfig: async () => config, createContext: state.createContext, moduleLoader: { loadBootstrap: async () => [], loadInstalled } });
    expect(state.calls).toEqual(['list', 'load', 'discover']); expect(runtime.registry.getNames().sort()).toEqual(['core', 'fixture command']); await runtime.close(); await runtime.close(); expect(state.close).toHaveBeenCalledOnce();
  });
  it('deduplicates identical static and factory module commands without hiding distinct commands', async () => {
    const state = fixture([installation()]);
    const duplicate = command('fixture command');
    const factoryOnly = command('fixture factory command');
    const loadInstalled = vi.fn(async () => [{ ...loaded(duplicate), module: { ...loaded(duplicate).module, createCommands: () => [duplicate, factoryOnly] } }]);
    const runtime = await startCliRuntime({ discoverCommands: async () => [command('core')], resolveConfig: async () => config, createContext: state.createContext, moduleLoader: { loadBootstrap: async () => [], loadInstalled } });
    expect(runtime.registry.getNames().sort()).toEqual(['core', 'fixture command', 'fixture factory command']);
    await runtime.close();
  });
  it('initializes verified module command factories once before collision validation and registration', async () => {
    const state = fixture([installation()]); const createCommands = vi.fn(async (runtime) => { expect(runtime).toMatchObject({ moduleId: 'fixture-module', moduleVersion: '1.0.0', moduleRoot: '/trusted/fixture', config }); return [command('factory command')]; });
    const candidate = { ...loaded(), module: { ...loaded().module, commands: [command('static command')], createCommands } };
    const runtime = await startCliRuntime({ discoverCommands: async () => [command('core')], resolveConfig: async () => config, createContext: state.createContext, moduleLoader: { loadBootstrap: async () => [], loadInstalled: async () => [candidate] } });
    expect(createCommands).toHaveBeenCalledOnce(); expect(runtime.registry.getNames().sort()).toEqual(['core', 'factory command', 'static command']); await runtime.close();
  });
  it('closes without registering commands when a module command factory fails', async () => {
    const state = fixture([installation()]); const candidate = { ...loaded(), module: { ...loaded().module, createCommands: async () => { throw new Error('factory failed'); } } };
    await expect(startCliRuntime({ discoverCommands: async () => [], resolveConfig: async () => config, createContext: state.createContext, moduleLoader: { loadBootstrap: async () => [], loadInstalled: async () => [candidate] } })).rejects.toThrow('factory failed');
    expect(state.close).toHaveBeenCalledOnce(); expect(state.registry?.getNames()).toEqual([]);
  });
  it('rejects divergent active identities before importing and closes once', async () => {
    const state = fixture([installation('one'), installation('two', { moduleVersion: '2.0.0' })]); const loadInstalled = vi.fn();
    const failure = startCliRuntime({ discoverCommands: async () => [], resolveConfig: async () => config, createContext: state.createContext, moduleLoader: { loadBootstrap: async () => [], loadInstalled } });
    await expect(failure).rejects.toBeInstanceOf(ModuleConflictError);
    expect(loadInstalled).not.toHaveBeenCalled(); expect(state.close).toHaveBeenCalledOnce();
  });
  it('closes and exposes no module registry entry when composition fails', async () => {
    const state = fixture([installation()]);
    await expect(startCliRuntime({ discoverCommands: async () => [command('same')], resolveConfig: async () => config, createContext: state.createContext, moduleLoader: { loadBootstrap: async () => [], loadInstalled: async () => [loaded(command('same'))] } })).rejects.toMatchObject({ details: { kind: 'core-command' } });
    expect(state.close).toHaveBeenCalledOnce();
  });
  it.each([
    ['core-command', command('core'), loaded(command('core'))],
    ['core-family', command('module list'), loaded(command('module install-extra'))],
  ])('rejects a module %s collision before either registry is populated', async (kind, core, candidate) => {
    const state = fixture([installation()]);
    await expect(startCliRuntime({ discoverCommands: async () => [core], resolveConfig: async () => config, createContext: state.createContext, moduleLoader: { loadBootstrap: async () => [], loadInstalled: async () => [candidate] } })).rejects.toMatchObject({ details: { kind } } satisfies Partial<RegistryCollisionError>);
    expect(state.close).toHaveBeenCalledOnce();
    expect(state.registry?.getNames()).toEqual([]);
  });
  it('reports module-command collisions in module-ID order rather than loader order', async () => {
    const state = fixture([installation()]);
    const zeta = { ...loaded(command('shared')), module: { ...loaded().module, id: 'zeta-module', commands: [command('shared')] }, source: { ...loaded().source, moduleId: 'zeta-module' } };
    const alpha = { ...loaded(command('shared')), module: { ...loaded().module, id: 'alpha-module', commands: [command('shared')] }, source: { ...loaded().source, moduleId: 'alpha-module' } };
    await expect(startCliRuntime({ discoverCommands: async () => [], resolveConfig: async () => config, createContext: state.createContext, moduleLoader: { loadBootstrap: async () => [], loadInstalled: async () => [zeta, alpha] } })).rejects.toMatchObject({ details: { kind: 'command-name', existing: { moduleId: 'alpha-module' }, candidate: { moduleId: 'zeta-module' } } });
  });
  it('rejects duplicate loaded module IDs before registering either of their otherwise-distinct commands', async () => {
    const state = fixture([installation()]);
    const first = loaded(command('first-module-command'));
    const repeat = loaded(command('second-module-command'));
    await expect(startCliRuntime({ discoverCommands: async () => [command('core')], resolveConfig: async () => config, createContext: state.createContext, moduleLoader: { loadBootstrap: async () => [], loadInstalled: async () => [first, repeat] } })).rejects.toMatchObject({ details: { kind: 'module-id', key: 'fixture-module' } });
    expect(state.registry?.getNames()).toEqual([]);
  });
  it('does not call storage.migrate during normal startup', async () => {
    const state = fixture([]);
    const runtime = await startCliRuntime({ discoverCommands: async () => [], resolveConfig: async () => config, createContext: state.createContext, moduleLoader: { loadBootstrap: async () => [], loadInstalled: async () => [] } });
    expect((state.context.storage as { migrate: ReturnType<typeof vi.fn> }).migrate).not.toHaveBeenCalled();
    expect(state.context.moduleInstallations.list).toHaveBeenCalledOnce();
    await runtime.close();
  });
  it('exposes configured candidates only to explicit installation resolution, never startup registration', async () => {
    const state = fixture([]);
    const candidateConfig = { ...config, modules: { ...config.modules, installCandidates: [{ moduleId: 'fixture-module', sourceKind: 'local-path' as const, sourceLocation: '/trusted/fixture', entrypoint: 'index.mjs', sourceIntegrity: 'sha256:abc' }] } };
    let candidates: { load(moduleId: string): Promise<LoadedModule | undefined> } | undefined;
    const createContext = ((options: { registry: unknown; moduleRegistry: unknown; moduleInstallationCandidates: typeof candidates }) => { candidates = options.moduleInstallationCandidates; return { context: { ...state.context, registry: options.registry, moduleRegistry: options.moduleRegistry }, close: state.close }; }) as never;
    const loadBootstrap = vi.fn(async () => [loaded()]);
    const runtime = await startCliRuntime({ discoverCommands: async () => [command('core')], resolveConfig: async () => candidateConfig, createContext, moduleLoader: { loadBootstrap, loadInstalled: async () => [] } });
    expect(runtime.registry.getNames()).toEqual(['core']);
    await expect(candidates?.load('fixture-module')).resolves.toMatchObject({ module: { id: 'fixture-module' } });
    expect(loadBootstrap).toHaveBeenCalledWith([candidateConfig.modules.installCandidates[0]]);
    await runtime.close();
  });
  it('skips only the requested stale runtime identity while retaining other active modules', async () => {
    const state = fixture([installation('one'), installation('two', { moduleId: 'other-module', installationLogicalId: 'other' })]);
    const loadInstalled = vi.fn(async (items: readonly InstalledModule[]) => { expect(items.map((item) => item.moduleId)).toEqual(['other-module']); return []; });
    const runtime = await startCliRuntime({ installationModuleId: 'fixture-module', discoverCommands: async () => [command('core')], resolveConfig: async () => config, createContext: state.createContext, moduleLoader: { loadBootstrap: async () => [], loadInstalled } });
    expect(runtime.registry.getNames()).toEqual(['core']);
    await runtime.close();
  });
  it('creates a core-only recovery registry without migration, installation listing, or module loading', async () => {
    const state = fixture([installation()]);
    const runtime = await startEmergencyCliRuntime({ commands: [command('doctor'), command('module diagnose')], moduleStartupFailure: { code: 'MODULE_CONFLICT', message: 'conflict' }, resolveConfig: async () => config, createContext: state.createContext });
    expect(state.calls).toEqual([]);
    expect(runtime.registry.getNames()).toEqual(['doctor', 'module diagnose']);
    expect(runtime.context.moduleStartupFailure).toMatchObject({ code: 'MODULE_CONFLICT' });
    await runtime.close(); await runtime.close();
    expect(state.close).toHaveBeenCalledOnce();
  });

  it('creates a storage migration runtime without installation discovery or module loading', async () => {
    const state = fixture([installation()]);
    const migrationCommand = command('storage migrate');
    const runtime = await startStorageMigrationRuntime({ command: migrationCommand, resolveConfig: async () => config, createContext: state.createContext });
    expect(state.calls).toEqual([]);
    expect(runtime.registry.getNames()).toEqual(['storage migrate']);
    await runtime.close();
    expect(state.close).toHaveBeenCalledOnce();
  });
});