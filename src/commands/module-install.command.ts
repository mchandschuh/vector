import type { Argv } from 'yargs';
import type { VdbCommandContext } from '../core/contracts/VdbCommandContext.js';
import type { VdbCommandModule } from '../core/contracts/VdbCommandModule.js';
export interface ModuleInstallInput { moduleId?: string; expectedVersion?: string; }
export const moduleInstallCommand: VdbCommandModule<ModuleInstallInput, unknown> = {
  apiVersion: 1, name: 'module install', command: 'module install <module-id>', describe: 'Install a verified loaded domain module into the active namespace', examples: ['vector module install personal-knowledge --expected-version 1.0.0'], authorityClass: 'admin', supportsCommandFile: true,
  builder(yargs: Argv): Argv { return yargs.positional('module-id', { type: 'string', demandOption: true }).option('expected-version', { type: 'string' }); },
  parse(argv: unknown): ModuleInstallInput { const args = argv as { 'module-id'?: string; expectedVersion?: string }; return { moduleId: args['module-id'], expectedVersion: args.expectedVersion }; },
  async run(input: ModuleInstallInput, context: VdbCommandContext): Promise<unknown> { if (!input.moduleId) throw new Error('module-id is required'); return context.moduleInstallations.install({ moduleId: input.moduleId, namespace: context.namespace, expectedVersion: input.expectedVersion }); },
};
