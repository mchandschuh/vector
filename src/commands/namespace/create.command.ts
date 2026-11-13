import type { Argv } from 'yargs';
import type { VdbCommandContext } from '../../core/contracts/VdbCommandContext.js';
import type { VdbCommandModule } from '../../core/contracts/VdbCommandModule.js';
import type { Namespace } from '../../core/namespaces/NamespaceService.js';

export interface NamespaceCreateInput {
  name: string;
  description?: string;
}

export const namespaceCreateCommand: VdbCommandModule<NamespaceCreateInput, Namespace> = {
  apiVersion: 1,
  name: 'namespace create',
  command: 'namespace create <name>',
  describe: 'Create a namespace',
  authorityClass: 'admin',
  examples: ['vector namespace create project-alpha --description "Project Alpha records"'],
  supportsCommandFile: true,

  builder(yargs: Argv): Argv {
    return yargs
      .positional('name', {
        type: 'string',
        description: 'Namespace name',
        demandOption: true,
      })
      .option('description', {
        alias: 'd',
        type: 'string',
        description: 'Optional namespace description',
      });
  },

  parse(argv: unknown): NamespaceCreateInput {
    const args = argv as { name?: string; description?: string };
    return { name: args.name ?? '', description: args.description };
  },

  async run(input: NamespaceCreateInput, context: VdbCommandContext): Promise<Namespace> {
    if (context.dryRun) {
      return {
        name: input.name.trim(),
        description: input.description?.trim() || undefined,
        createdAt: context.clock.now(),
      };
    }
    return context.namespaces.create(input.name, input.description);
  },
};