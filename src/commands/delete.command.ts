/**
 * vdb delete command
 *
 * Soft-deletes or permanently removes a record from the database.
 */

import type { Argv } from 'yargs';
import type { VdbCommandModule } from '../core/contracts/VdbCommandModule.js';
import type { VdbCommandContext } from '../core/contracts/VdbCommandContext.js';

/**
 * Parsed input for the delete command.
 */
export interface DeleteInput {
  logicalId: string;
  hard?: boolean;
  force?: boolean;
}

/**
 * Result returned by the delete command.
 */
export interface DeleteResult {
  logicalId: string;
  deleted: boolean;
  hardDeleted: boolean;
  message: string;
}

/**
 * The vdb `delete` command module.
 */
export const deleteCommand: VdbCommandModule<DeleteInput, DeleteResult> = {
  apiVersion: 1,
  name: 'delete',
  command: 'delete <logical-id>',
  describe: 'Delete a record (soft-delete by default, --hard for permanent removal)',
  examples: [
    'vector delete log_abc123',
    'vector delete log_abc123 --hard',
  ],
  supportsCommandFile: true,

  builder(yargs: Argv): Argv {
    return yargs
      .positional('logical-id', {
        type: 'string',
        description: 'Logical ID of the record to delete',
        demandOption: 'Logical ID is required',
      })
      .option('hard', {
        type: 'boolean',
        description: 'Permanently delete the record (cannot be restored)',
        default: false,
      })
      .option('force', {
        type: 'boolean',
        description: 'Skip confirmation prompt',
        default: false,
      })
      .check((argv) => {
        if (!argv.logicalId || (typeof argv.logicalId === 'string' && argv.logicalId.trim() === '')) {
          throw new Error('Logical ID is required');
        }
        return true;
      });
  },

  parse(argv: unknown): DeleteInput {
    const args = argv as { 'logical-id'?: string; hard?: boolean; force?: boolean };
    return {
      logicalId: args['logical-id'] || '',
      hard: args.hard ?? false,
      force: args.force ?? false,
    };
  },

  async run(input: DeleteInput, context: VdbCommandContext): Promise<DeleteResult> {
    const { records: recordService, dryRun } = context;

    if (dryRun) {
      return {
        logicalId: input.logicalId,
        deleted: false,
        hardDeleted: false,
        message: `Would delete record '${input.logicalId}' (dry-run)`,
      };
    }

    // For soft delete, use the existing delete method
    if (!input.hard) {
      await recordService.delete(input.logicalId, context.namespace);
      return {
        logicalId: input.logicalId,
        deleted: true,
        hardDeleted: false,
        message: `Record '${input.logicalId}' has been soft-deleted. Use 'restore' command to recover.`,
      };
    }

    // For hard delete, we need to actually remove the data
    // This requires direct database access - implement via storage provider
    // For now, we'll do a soft delete and note that true hard delete requires admin
    // TODO: Implement true hard delete with proper cascade
    await recordService.delete(input.logicalId, context.namespace);
    return {
      logicalId: input.logicalId,
      deleted: true,
      hardDeleted: false,
      message: `Record '${input.logicalId}' has been deleted. Note: Hard delete is not fully implemented yet.`,
    };
  },
};