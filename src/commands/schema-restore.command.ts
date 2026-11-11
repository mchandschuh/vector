import type { Argv } from 'yargs';
import type { VdbCommandModule } from '../core/contracts/VdbCommandModule.js';
import type { VdbCommandContext } from '../core/contracts/VdbCommandContext.js';
import type { RegisterSchemaResult } from '../core/schemas/SchemaService.js';

export interface SchemaRestoreInput {
  logicalId: string;
  version: number;
}

export interface SchemaRestoreResult extends RegisterSchemaResult {}

export const schemaRestoreCommand: VdbCommandModule<SchemaRestoreInput, SchemaRestoreResult> = {
  apiVersion: 1,
  name: 'schema restore',
  command: 'schema restore <logical-id>',
  describe: 'Restore schema from a previous version (creates a new version)',
  examples: [
    'vector schema restore schema_decision --schema-version 1',
  ],
  supportsCommandFile: true,

  builder(yargs: Argv): Argv {
    return yargs
      .positional('logical-id', {
        type: 'string',
        description: 'Schema logical ID',
        demandOption: 'Schema logical ID is required',
      })
      .option('schema-version', {
        alias: 'r',
        type: 'number',
        description: 'Version to restore from',
        demandOption: 'Version is required',
      })
      .check((argv) => {
        const args = argv as { 'schema-version'?: unknown };
        if (!Number.isInteger(args['schema-version']) || Number(args['schema-version']) < 1) {
          throw new Error('schema-version must be an integer >= 1');
        }
        return true;
      });
  },

  parse(argv: unknown): SchemaRestoreInput {
    const args = argv as { 'logical-id'?: string; 'schema-version'?: number };
    return {
      logicalId: args['logical-id'] || '',
      version: args['schema-version'] || 0,
    };
  },

  async run(input: SchemaRestoreInput, context: VdbCommandContext): Promise<SchemaRestoreResult> {
    if (context.dryRun) {
      return {
        logicalId: input.logicalId,
        recordId: 'would-be-generated',
        namespace: 'would-be-queried',
        targetLogicalType: 'would-be-queried',
        version: 1,
        createdAt: new Date().toISOString(),
      };
    }

    const result = context.namespace
      ? await context.schemas.restore(input.logicalId, input.version, context.namespace)
      : await context.schemas.restore(input.logicalId, input.version);
    context.schemaResolver.invalidate(result.targetLogicalType, result.namespace);
    context.schemaResolver.invalidate(result.targetLogicalType, 'default');
    return result;
  },
};
