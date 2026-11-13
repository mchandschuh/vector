import type { Argv } from 'yargs';
import type { VdbCommandContext } from '../../core/contracts/VdbCommandContext.js';
import type { VdbCommandModule } from '../../core/contracts/VdbCommandModule.js';

export interface NamespaceDeleteInput { name: string; force: boolean; }
export interface NamespaceDeleteResult { name: string; deleted: boolean; }

/** Permanently removes an isolated namespace and its cascading fixture data. */
export const namespaceDeleteCommand: VdbCommandModule<NamespaceDeleteInput, NamespaceDeleteResult> = {
  apiVersion: 1,
  name: 'namespace delete',
  command: 'namespace delete <name>',
  describe: 'Permanently delete an empty namespace; --force is required when it contains data',
  authorityClass: 'admin',
  examples: ['vector namespace delete test-workspace', 'vector namespace delete test-workspace --force'],
  supportsCommandFile: true,

  builder(yargs: Argv): Argv {
    return yargs
      .positional('name', { type: 'string', description: 'Namespace to permanently delete', demandOption: 'Namespace name is required' })
      .option('force', { type: 'boolean', default: false, description: 'Confirm destructive deletion of a nonempty namespace' });
  },

  parse(argv: unknown): NamespaceDeleteInput {
    const args = argv as { name?: string; force?: boolean };
    return { name: args.name || '', force: args.force ?? false };
  },

  async run(input: NamespaceDeleteInput, context: VdbCommandContext): Promise<NamespaceDeleteResult> {
    if (!context.dryRun) await context.namespaces.delete(input.name, input.force ?? false);
    return { name: input.name, deleted: !context.dryRun };
  },
};