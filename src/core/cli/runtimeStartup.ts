import { resolveConfig } from '../config/resolveConfig.js';
import type { VdbResolvedConfig } from '../config/configTypes.js';
import type { VdbCommandModule } from '../contracts/VdbCommandModule.js';
import type { VdbCommandContext } from '../contracts/VdbCommandContext.js';
import { createContext, type BuiltContext } from './ContextFactory.js';
import { InMemoryCommandRegistry } from './commandRegistry.js';
import { InMemoryModuleRegistry } from '../modules/moduleRegistry.js';
import { NodeModuleSourceVerifier } from '../modules/NodeModuleSourceVerifier.js';
import { NodeModuleLoader } from '../modules/NodeModuleLoader.js';
import type { LoadedModule, ModuleLoader } from '../modules/moduleLoader.js';
import { TrustedModuleRuntimeLoader, distinctActiveRuntimeIdentities } from '../modules/TrustedModuleRuntimeLoader.js';
import type { MappedError } from '../contracts/ErrorMapper.js';
import { RegistryCollisionError } from '../contracts/RegistryCollisionError.js';

export interface StartedCliRuntime {
  readonly config: VdbResolvedConfig;
  readonly context: VdbCommandContext;
  readonly registry: InMemoryCommandRegistry;
  readonly moduleRegistry: InMemoryModuleRegistry;
  readonly commands: readonly VdbCommandModule[];
  close(): Promise<void>;
}
export interface StartupOptions {
  readonly discoverCommands: () => Promise<readonly VdbCommandModule[]>;
  readonly cwd?: string;
  readonly resolveConfig?: (cwd: string, cliArgs?: Partial<import('../config/configTypes.js').VdbConfig>) => Promise<VdbResolvedConfig>;
  readonly createContext?: typeof createContext;
  readonly moduleLoader?: ModuleLoader;
  /** Candidate being explicitly installed; its stale persisted runtime is not activated first. */
  readonly installationModuleId?: string;
  readonly cliArgs?: Partial<import('../config/configTypes.js').VdbConfig>;
}

/** Minimal core-only runtime for an explicit offline storage operation. */
export async function startStorageMigrationRuntime(options: Omit<StartupOptions, 'discoverCommands'> & { readonly command: VdbCommandModule }): Promise<StartedCliRuntime> {
  const cwd = options.cwd ?? process.cwd();
  const config = await (options.resolveConfig ?? resolveConfig)(cwd, options.cliArgs);
  const registry = new InMemoryCommandRegistry();
  const moduleRegistry = new InMemoryModuleRegistry();
  const built = (options.createContext ?? createContext)({ config, registry, moduleRegistry });
  try {
    registry.register(options.command);
    let closed = false;
    return {
      config,
      context: built.context,
      registry,
      moduleRegistry,
      commands: registry.getAll(),
      async close() { if (!closed) { closed = true; await built.close(); } },
    };
  } catch (error) {
    await built.close();
    throw error;
  }
}

/** Minimal core-only runtime used exclusively after module activation fails. */
export async function startEmergencyCliRuntime(options: Omit<StartupOptions, 'discoverCommands'> & { readonly commands: readonly VdbCommandModule[]; readonly moduleStartupFailure: MappedError }): Promise<StartedCliRuntime> {
  const cwd = options.cwd ?? process.cwd();
  const config = await (options.resolveConfig ?? resolveConfig)(cwd, options.cliArgs);
  const registry = new InMemoryCommandRegistry(); const moduleRegistry = new InMemoryModuleRegistry();
  const built = (options.createContext ?? createContext)({ config, registry, moduleRegistry });
  try {
    for (const command of options.commands) registry.register(command);
    // Do not expose an Error instance/cause through recovery JSON; retain only the stable envelope DTO.
    const moduleStartupFailure: MappedError = { code: options.moduleStartupFailure.code, message: options.moduleStartupFailure.message, details: options.moduleStartupFailure.details };
    const context: VdbCommandContext = { ...built.context, moduleStartupFailure };
    let closed = false;
    return { config, context, registry, moduleRegistry, commands: registry.getAll(), async close() { if (!closed) { closed = true; await built.close(); } } };
  } catch (error) { await built.close(); throw error; }
}

/** Builds the process-wide module and command registry before yargs construction. */
export async function startCliRuntime(options: StartupOptions): Promise<StartedCliRuntime> {
  const cwd = options.cwd ?? process.cwd();
  const config = await (options.resolveConfig ?? resolveConfig)(cwd, options.cliArgs);
  const registry = new InMemoryCommandRegistry(); const moduleRegistry = new InMemoryModuleRegistry();
  const loader = options.moduleLoader ?? new TrustedModuleRuntimeLoader(new NodeModuleSourceVerifier({ resolutionBase: config.cwd }), new NodeModuleLoader(), config.modules);
  const candidates = new Map(config.modules.installCandidates.map((candidate) => [candidate.moduleId, candidate]));
  const built: BuiltContext = (options.createContext ?? createContext)({ config, registry, moduleRegistry, moduleInstallationCandidates: { async load(moduleId: string) { const candidate = candidates.get(moduleId); if (!candidate) return undefined; return (await loader.loadBootstrap([candidate]))[0]; } } });
  try {
    const installs = (await built.context.moduleInstallations.list()).filter((install) => install.status === 'active' && install.moduleId !== options.installationModuleId);
    const loadedModules = await loader.loadInstalled(distinctActiveRuntimeIdentities(installs));
    const initializedModules = await initializeModuleCommands(loadedModules, config);
    const coreCommands = await options.discoverCommands();
    validateComposition(coreCommands, initializedModules);
    // Validation completes before either registry becomes observable.
    const composed = [...coreCommands, ...initializedModules.flatMap((loaded) => loaded.module.commands)].sort((a, b) => a.name.localeCompare(b.name));
    for (const command of composed) registry.register(command);
    for (const loaded of initializedModules) moduleRegistry.register(loaded);
    let closed = false;
    return {
      config, context: built.context, registry, moduleRegistry, commands: registry.getAll(),
      async close() { if (!closed) { closed = true; await built.close(); } },
    };
  } catch (error) { await built.close(); throw error; }
}

async function initializeModuleCommands(loadedModules: readonly LoadedModule[], config: VdbResolvedConfig): Promise<readonly LoadedModule[]> {
  return Promise.all(loadedModules.map(async (loaded) => {
    const initialized = await loaded.module.createCommands?.({ moduleId: loaded.module.id, moduleVersion: loaded.module.version, moduleRoot: loaded.source.canonicalSourceLocation, config }) ?? [];
    const commands = [...loaded.module.commands, ...initialized].filter((command, index, all) => all.findIndex((candidate) => candidate.name === command.name) === index);
    return { ...loaded, module: { ...loaded.module, commands } };
  }));
}

function validateComposition(coreCommands: readonly VdbCommandModule[], loadedModules: readonly import('../modules/moduleLoader.js').LoadedModule[]): void {
  const coreNames = new Set(coreCommands.map((command) => command.name));
  const coreRoots = new Set(coreCommands.map((command) => command.name.split(/\s+/, 1)[0]!).filter(Boolean));
  const seen = new Map<string, string>();
  const seenModules = new Set<string>();
  for (const loaded of [...loadedModules].sort((a, b) => a.module.id.localeCompare(b.module.id))) {
    if (seenModules.has(loaded.module.id)) {
      throw new RegistryCollisionError({ kind: 'module-id', key: loaded.module.id, existing: { source: 'module', moduleId: loaded.module.id }, candidate: { source: 'module', moduleId: loaded.module.id }, policy: 'rejected', repairHint: 'Deduplicate persisted installation identities before loading a module manifest.' });
    }
    seenModules.add(loaded.module.id);
    for (const command of [...loaded.module.commands].sort((a, b) => a.name.localeCompare(b.name))) {
      const root = command.name.split(/\s+/, 1)[0]!;
      const existingModule = seen.get(command.name);
      if (coreNames.has(command.name)) throw collision('core-command', command.name, { source: 'core', commandName: command.name }, loaded.module.id, command.name);
      if (coreRoots.has(root)) throw collision('core-family', root, { source: 'core', commandName: root }, loaded.module.id, command.name);
      if (existingModule) throw collision('command-name', command.name, { source: 'module', moduleId: existingModule, commandName: command.name }, loaded.module.id, command.name);
      seen.set(command.name, loaded.module.id);
    }
  }
}
function collision(kind: 'command-name' | 'core-command' | 'core-family', key: string, existing: { source: 'core' | 'module'; moduleId?: string; commandName?: string }, moduleId: string, commandName: string): RegistryCollisionError {
  return new RegistryCollisionError({ kind, key, existing, candidate: { source: 'module', moduleId, commandName }, policy: 'rejected', repairHint: 'Rename the module command to a unique non-core command family.' });
}