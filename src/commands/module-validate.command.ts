import type { Argv } from 'yargs';
import type { VdbCommandModule } from '../core/contracts/VdbCommandModule.js';
import type { ModuleValidationReport } from '../core/modules/moduleInstallation.js';

export interface ModuleValidateInput { readonly moduleId: string; readonly namespace?: string; }
export const moduleValidateCommand: VdbCommandModule<ModuleValidateInput, ModuleValidationReport> = {
  apiVersion: 1, name: 'module validate', command: 'module validate <moduleId>', describe: 'Validate persisted installation, loaded runtime, and verified source identity', examples: ['vector module validate sdlc --json'], authorityClass: 'maintenance', supportsCommandFile: true,
  builder(yargs: Argv): Argv { return yargs.positional('moduleId', { type: 'string', demandOption: true }); },
  parse(argv: unknown): ModuleValidateInput { const args = argv as { moduleId: string; namespace?: string }; return { moduleId: args.moduleId, namespace: args.namespace }; },
  run(input, context) { return context.moduleInstallations.validate({ moduleId: input.moduleId, namespace: input.namespace ?? context.namespace }); },
};