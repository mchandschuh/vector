import type { Argv } from 'yargs';
import type { VdbCommandModule } from '../core/contracts/VdbCommandModule.js';
import type { VdbCommandContext } from '../core/contracts/VdbCommandContext.js';
import type { SchemaRecord } from '../core/schemas/SchemaService.js';

export interface SchemaListInput {
  namespace?: string;
}

export interface SchemaListResult {
  schemas: SchemaRecord[];
  total: number;
}

export const schemaListCommand: VdbCommandModule<SchemaListInput, SchemaListResult> = {
  apiVersion: 1,
  name: 'schema list',
  command: 'schema list',
  describe: 'List registered schemas',
  examples: [
    'vector schema list',
    'vector schema list --namespace default',
  ],
  supportsCommandFile: true,

  builder(yargs: Argv): Argv {
    return yargs;
  },

  parse(argv: unknown): SchemaListInput {
    const args = argv as { namespace?: string };
    return {
      namespace: args.namespace,
    };
  },

  async run(input: SchemaListInput, context: VdbCommandContext): Promise<SchemaListResult> {
    if (context.dryRun) {
      return { schemas: [], total: 0 };
    }

    const schemas = await context.schemas.list(input.namespace || context.namespace);
    return {
      schemas,
      total: schemas.length,
    };
  },
};
