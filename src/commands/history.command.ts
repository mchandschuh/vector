/**
 * vdb history command
 *
 * Shows version history for a record.
 */

import type { Argv } from 'yargs';
import type { VdbCommandModule } from '../core/contracts/VdbCommandModule.js';
import type { VdbCommandContext } from '../core/contracts/VdbCommandContext.js';

/**
 * Parsed input for the history command.
 */
export interface HistoryInput {
  logicalId: string;
}

/**
 * A single version in the history.
 */
export interface HistoryVersion {
  version: number;
  status: string;
  isCurrent: boolean;
  title?: string;
  summary?: string;
  content?: string;
  validatedBySchemaLogicalId?: string;
  validatedBySchemaRecordId?: string;
  validatedBySchemaVersion?: number;
  validatedBySchemaNamespace?: string;
  schemaResolution: 'local' | 'default-fallback' | 'none';
  changeReason?: string;
  embeddingState: string;
  createdAt: string;
  createdBy: string;
}

/**
 * Result returned by the history command.
 */
export interface HistoryResult {
  logicalId: string;
  versions: HistoryVersion[];
}

/**
 * The vdb `history` command module.
 */
export const historyCommand: VdbCommandModule<HistoryInput, HistoryResult> = {
  apiVersion: 1,
  name: 'history',
  command: 'history <logical-id>',
  describe: 'Show version history for a record',
  examples: [
    'vector history log_abc123',
  ],
  supportsCommandFile: true,

  builder(yargs: Argv): Argv {
    return yargs
      .positional('logical-id', {
        type: 'string',
        description: 'Logical ID of the record',
        demandOption: 'Logical ID is required',
      })
      .check((argv) => {
        if (!argv.logicalId || (typeof argv.logicalId === 'string' && argv.logicalId.trim() === '')) {
          throw new Error('Logical ID is required');
        }
        return true;
      });
  },

  parse(argv: unknown): HistoryInput {
    const args = argv as { 'logical-id'?: string };
    return {
      logicalId: args['logical-id'] || '',
    };
  },

  async run(input: HistoryInput, context: VdbCommandContext): Promise<HistoryResult> {
    const { records: recordService } = context;

    const versions = await recordService.getHistory(input.logicalId, context.namespace);

    return {
      logicalId: input.logicalId,
      versions: versions.map((v) => ({
        version: v.version,
        status: v.status,
        isCurrent: v.isCurrent,
        title: v.title,
        summary: v.summary,
        content: v.content,
        validatedBySchemaLogicalId: v.validatedBySchemaLogicalId,
        validatedBySchemaRecordId: v.validatedBySchemaRecordId,
        validatedBySchemaVersion: v.validatedBySchemaVersion,
        validatedBySchemaNamespace: v.validatedBySchemaNamespace,
        schemaResolution: v.schemaResolution,
        changeReason: v.changeReason,
        embeddingState: v.embeddingState,
        createdAt: v.createdAt,
        createdBy: v.createdBy,
      })),
    };
  },
};