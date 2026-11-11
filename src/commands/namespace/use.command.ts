import type { Argv } from 'yargs';
import type { VdbCommandContext } from '../../core/contracts/VdbCommandContext.js';
import type { VdbCommandModule } from '../../core/contracts/VdbCommandModule.js';
import { NamespaceNotFoundError } from '../../core/namespaces/NamespaceService.js';

export interface NamespaceUseInput {
  name: string;
}

export interface NamespaceUseResult {
  namespace: string;
  instructions: string;
}

export const namespaceUseCommand: VdbCommandModule<NamespaceUseInput, NamespaceUseResult> = {
  apiVersion: 1,
  name: 'namespace use',
  command: 'namespace use <name>',
  describe: 'Print instructions to use an existing namespace in this shell',
  examples: ['vector namespace use project-alpha'],
  supportsCommandFile: true,

  builder(yargs: Argv): Argv {
    return yargs.positional('name', {
      type: 'string',
      description: 'Existing namespace name',
      demandOption: true,
    });
  },

  parse(argv: unknown): NamespaceUseInput {
    const args = argv as { name?: string };
    return { name: args.name ?? '' };
  },

  async run(input: NamespaceUseInput, context: VdbCommandContext): Promise<NamespaceUseResult> {
    const namespace = input.name.trim();
    if (!(await context.namespaces.exists(namespace))) {
      throw new NamespaceNotFoundError(namespace);
    }

    return {
      namespace,
      instructions: `export VDB_NAMESPACE=${namespace}`,
    };
  },
};