import type { Argv } from 'yargs';
import type { VdbCommandModule } from '../core/contracts/VdbCommandModule.js';
import type { ModuleInstallationReport } from '../core/modules/moduleInstallation.js';

export interface ModuleShowInput { readonly moduleId: string; readonly namespace?: string; }
export interface ModuleShowResult { readonly moduleId: string; readonly namespace: string; readonly report?: ModuleInstallationReport; readonly diagnostics: readonly { code: string; message: string; repairHint: string }[]; }
export const moduleShowCommand: VdbCommandModule<ModuleShowInput, ModuleShowResult> = {
  apiVersion: 1, name: 'module show', command: 'module show <moduleId>', describe: 'Show persisted provenance, runtime state, and registration state for a module', examples: ['vector module show sdlc --json'], authorityClass: 'maintenance', supportsCommandFile: true,
  builder(yargs: Argv): Argv { return yargs.positional('moduleId', { type: 'string', demandOption: true }); },
  parse(argv: unknown): ModuleShowInput { const args = argv as { moduleId: string; namespace?: string }; return { moduleId: args.moduleId, namespace: args.namespace }; },
  async run(input, context) { const namespace = input.namespace ?? context.namespace; const report = await context.moduleInstallations.show({ moduleId: input.moduleId, namespace }); return report ? { moduleId: input.moduleId, namespace, report, diagnostics: [] } : { moduleId: input.moduleId, namespace, diagnostics: [{ code: 'MODULE_NOT_INSTALLED', message: 'No persisted installation exists for this module.', repairHint: 'Install a verified module source before requesting its lifecycle report.' }] }; },
};