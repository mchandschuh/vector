import type { Argv } from 'yargs';
import type { VdbCommandContext } from '../../core/contracts/VdbCommandContext.js';
import type { VdbCommandModule } from '../../core/contracts/VdbCommandModule.js';
import type { MappedError } from '../../core/contracts/ErrorMapper.js';

export interface LoadedDomainModuleOwner { readonly moduleId: string; readonly moduleVersion: string; readonly loadState: 'loaded'; }
export interface CommandModuleListItem { readonly name: string; readonly apiVersion: 1; readonly supportsCommandFile: boolean; readonly hasInputSchema: boolean; readonly authorityClass: 'user' | 'maintenance' | 'admin'; readonly source: 'builtin' | 'custom'; readonly modulePath?: string; readonly domainModule?: LoadedDomainModuleOwner; }
export interface CommandModuleRuntimeSummary { readonly state: 'active' | 'startup-failed'; readonly loadedDomainModuleCount: number; readonly startupFailure?: MappedError; }
export interface GenericCoreCapabilitySummary { readonly assertions: true; readonly mutationPlans: true; }
export interface CommandModuleListResult {
  modules: CommandModuleListItem[];
  total: number;
  runtime: CommandModuleRuntimeSummary;
  capabilities: GenericCoreCapabilitySummary;
}

export const commandModuleListCommand: VdbCommandModule<Record<string, never>, CommandModuleListResult> = {
  apiVersion: 1,
  name: 'command module list',
  command: 'command module list',
  describe: 'List command-module capabilities',
  examples: ['vector command module list --json'],
  supportsCommandFile: true,
  builder(yargs: Argv): Argv { return yargs; },
  parse(): Record<string, never> { return {}; },
  async run(_input: Record<string, never>, context: VdbCommandContext): Promise<CommandModuleListResult> {
    const ownership = new Map<string, LoadedDomainModuleOwner>();
    const loadedModules = context.moduleRegistry.getAll();
    for (const loaded of loadedModules) {
      const owner: LoadedDomainModuleOwner = { moduleId: loaded.module.id, moduleVersion: loaded.module.version, loadState: 'loaded' };
      for (const command of loaded.module.commands) ownership.set(command.name, owner);
    }
    const modules = context.registry.getAll()
      .map((module) => ({ name: module.name, apiVersion: module.apiVersion, supportsCommandFile: module.supportsCommandFile, hasInputSchema: Boolean(module.inputSchema || module.schemaPath), source: module.moduleSource ?? 'builtin', modulePath: module.modulePath, authorityClass: module.authorityClass ?? 'user', domainModule: ownership.get(module.name) }))
      .sort((left, right) => left.name.localeCompare(right.name));
    return { modules, total: modules.length, runtime: { state: context.moduleStartupFailure ? 'startup-failed' : 'active', loadedDomainModuleCount: loadedModules.length, startupFailure: context.moduleStartupFailure }, capabilities: { assertions: true, mutationPlans: true } };
  },
};