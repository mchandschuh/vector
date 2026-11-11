/**
 * vdb list command
 *
 * Lists records in a namespace with optional filtering and pagination.
 */

import type { Argv } from 'yargs';
import type { VdbCommandContext } from '../core/contracts/VdbCommandContext.js';
import type { VdbCommandModule } from '../core/contracts/VdbCommandModule.js';
import type { ListResult } from '../core/storage/RecordService.js';

/**
 * Parsed input for the list command.
 */
export interface ListInput {
  namespace?: string;
  logicalType?: string;
  limit?: number;
  offset?: number;
}

/**
 * Result returned by the list command.
 */
export interface ListResultOutput extends ListResult {}

/**
 * The vdb `list` command module.
 */
export const listCommand: VdbCommandModule<ListInput, ListResultOutput> = {
  apiVersion: 1,
  name: 'list',
  command: 'list',
  describe: 'List records in a namespace',
  examples: [
    'vector list -n myns',
    'vector list -n myns -t decision',
  ],
  supportsCommandFile: true,

  builder(yargs: Argv): Argv {
    return yargs
      .option('namespace', {
        alias: 'n',
        type: 'string',
        description: 'Namespace to list records from'
      })
      .option('type', {
        alias: 't',
        type: 'string',
        description: 'Filter by logical type (e.g., decision, note)',
      })
      .option('limit', {
        alias: 'l',
        type: 'number',
        description: 'Maximum number of records to return',
        default: 20,
      })
      .option('offset', {
        alias: 'o',
        type: 'number',
        description: 'Offset for pagination',
        default: 0,
      });
  },

  parse(argv: unknown): ListInput {
    const args = argv as { namespace?: string; type?: string; limit?: number; offset?: number };
    return {
      namespace: args.namespace,
      logicalType: args.type,
      limit: args.limit,
      offset: args.offset,
    };
  },

  async run(input: ListInput, context: VdbCommandContext): Promise<ListResultOutput> {
    const { records, dryRun } = context;

    if (dryRun) {
      return {
        records: [],
        total: 0,
        limit: input.limit || 20,
        offset: input.offset || 0,
      };
    }

    const result = await records.list({
      namespace: input.namespace || context.namespace,
      logicalType: input.logicalType,
      limit: input.limit,
      offset: input.offset,
    });

    return result;
  },
};
