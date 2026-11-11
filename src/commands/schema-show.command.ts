import type { Argv } from 'yargs';
import type { VdbCommandModule } from '../core/contracts/VdbCommandModule.js';
import type { VdbCommandContext } from '../core/contracts/VdbCommandContext.js';
import type { SchemaRecord } from '../core/schemas/SchemaService.js';

export interface SchemaShowInput {
  logicalId: string;
}

export interface SchemaShowResult {
  schema: SchemaRecord;
}

export const schemaShowCommand: VdbCommandModule<SchemaShowInput, SchemaShowResult> = {
  apiVersion: 1,
  name: 'schema show',
  command: 'schema show <logical-id>',
  describe: 'Show details for a schema record',
  examples: [
    'vector schema show schema_decision',
  ],
  supportsCommandFile: true,

  builder(yargs: Argv): Argv {
    return yargs.positional('logical-id', {
      type: 'string',
      description: 'Schema logical ID',
      demandOption: 'Schema logical ID is required',
    });
  },

  parse(argv: unknown): SchemaShowInput {
    const args = argv as { 'logical-id'?: string };
    return {
      logicalId: args['logical-id'] || '',
    };
  },

  async run(input: SchemaShowInput, context: VdbCommandContext): Promise<SchemaShowResult> {
    if (context.dryRun) {
      return {
        schema: {
          logicalId: input.logicalId,
          recordId: 'would-be-read',
          namespace: 'would-be-read',
          version: 1,
          isCurrent: true,
          status: 'active',
          payload: {
            targetLogicalType: 'unknown',
            schemaFormat: 'json-schema',
            schemaDialect: 'https://json-schema.org/draft/2020-12/schema',
            jsonSchema: {},
          },
          metadata: {},
          createdAt: new Date().toISOString(),
          createdBy: 'cli',
        },
      };
    }

    const schema = context.namespace
      ? await context.schemas.get(input.logicalId, context.namespace)
      : await context.schemas.get(input.logicalId);
    return { schema };
  },
};
