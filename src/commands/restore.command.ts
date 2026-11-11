/**
 * vdb restore command
 *
 * Restores a soft-deleted record by marking the most recent active version as current.
 */

import type { Argv } from 'yargs';
import type { VdbCommandModule } from '../core/contracts/VdbCommandModule.js';
import type { VdbCommandContext } from '../core/contracts/VdbCommandContext.js';

/**
 * Parsed input for the restore command.
 */
export interface RestoreInput {
  logicalId: string;
}

/**
 * Result returned by the restore command.
 */
export interface RestoreResult {
  logicalId: string;
  restored: boolean;
  message: string;
}

/**
 * The vdb `restore` command module.
 */
export const restoreCommand: VdbCommandModule<RestoreInput, RestoreResult> = {
  apiVersion: 1,
  name: 'restore',
  command: 'restore <logical-id>',
  describe: 'Restore a soft-deleted record',
  examples: [
    'vector restore log_abc123',
  ],
  supportsCommandFile: true,

  builder(yargs: Argv): Argv {
    return yargs
      .positional('logical-id', {
        type: 'string',
        description: 'Logical ID of the record to restore',
        demandOption: 'Logical ID is required',
      })
      .check((argv) => {
        if (!argv.logicalId || (typeof argv.logicalId === 'string' && argv.logicalId.trim() === '')) {
          throw new Error('Logical ID is required');
        }
        return true;
      });
  },

  parse(argv: unknown): RestoreInput {
    const args = argv as { 'logical-id'?: string };
    return {
      logicalId: args['logical-id'] || '',
    };
  },

  async run(input: RestoreInput, context: VdbCommandContext): Promise<RestoreResult> {
    const { records: recordService, dryRun } = context;

    if (dryRun) {
      return {
        logicalId: input.logicalId,
        restored: false,
        message: `Would restore record '${input.logicalId}' (dry-run)`,
      };
    }

    await recordService.restore(input.logicalId, context.namespace);
    return {
      logicalId: input.logicalId,
      restored: true,
      message: `Record '${input.logicalId}' has been restored.`,
    };
  },
};