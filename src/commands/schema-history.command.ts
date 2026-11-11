import type { Argv } from 'yargs';
import type { VdbCommandModule } from '../core/contracts/VdbCommandModule.js';
import type { VdbCommandContext } from '../core/contracts/VdbCommandContext.js';
import type { SchemaRecord } from '../core/schemas/SchemaService.js';

export interface SchemaHistoryInput {
  logicalId: string;
}

export interface SchemaHistoryResult {
  logicalId: string;
  versions: SchemaRecord[];
}

export const schemaHistoryCommand: VdbCommandModule<SchemaHistoryInput, SchemaHistoryResult> = {
  apiVersion: 1,
  name: 'schema history',
  command: 'schema history <logical-id>',
  describe: 'Show schema version history',
  examples: [
    'vector schema history schema_decision',
  ],
  supportsCommandFile: true,

  builder(yargs: Argv): Argv {
    return yargs.positional('logical-id', {
      type: 'string',
      description: 'Schema logical ID',
      demandOption: 'Schema logical ID is required',
    });
  },

  parse(argv: unknown): SchemaHistoryInput {
    const args = argv as { 'logical-id'?: string };
    return {
      logicalId: args['logical-id'] || '',
    };
  },

  async run(input: SchemaHistoryInput, context: VdbCommandContext): Promise<SchemaHistoryResult> {
    if (context.dryRun) {
      return {
        logicalId: input.logicalId,
        versions: [],
      };
    }

    const versions = context.namespace
      ? await context.schemas.getHistory(input.logicalId, context.namespace)
      : await context.schemas.getHistory(input.logicalId);
    return {
      logicalId: input.logicalId,
      versions,
    };
  },
};
