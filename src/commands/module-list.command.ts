import type { Argv } from 'yargs';
import type { MappedError } from '../core/contracts/ErrorMapper.js';
import type { VdbCommandModule } from '../core/contracts/VdbCommandModule.js';

export interface ModuleListInput { readonly namespace?: string; }
export interface ModuleListResult { readonly modules: readonly import('../core/modules/moduleInstallation.js').ModuleInstallationReport[]; readonly runtime: 'active' | 'startup-failed'; readonly startupFailure?: MappedError; readonly diagnostics: readonly { code: string; message: string }[]; }

export const moduleListCommand: VdbCommandModule<ModuleListInput, ModuleListResult> = {
  apiVersion: 1, name: 'module list', command: 'module list', describe: 'List persisted domain module installations and runtime availability', examples: ['vector module list --json'], authorityClass: 'maintenance', supportsCommandFile: true,
  builder(yargs: Argv): Argv { return yargs; },
  parse(argv: unknown): ModuleListInput { const args = argv as { namespace?: string }; return { namespace: args.namespace }; },
  async run(input, context) {
    try {
      const modules = [...await context.moduleInstallations.listReports(input.namespace)].sort((left, right) => left.installation.namespace.localeCompare(right.installation.namespace) || left.installation.moduleId.localeCompare(right.installation.moduleId));
      return { modules, runtime: context.moduleStartupFailure ? 'startup-failed' : 'active', startupFailure: context.moduleStartupFailure, diagnostics: [] };
    } catch (error) {
      return { modules: [], runtime: context.moduleStartupFailure ? 'startup-failed' : 'active', startupFailure: context.moduleStartupFailure, diagnostics: [{ code: 'MODULE_INSTALLATION_READ_FAILED', message: error instanceof Error ? error.message : String(error) }] };
    }
  },
};