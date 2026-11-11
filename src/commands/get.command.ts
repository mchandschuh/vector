/**
 * vdb get command
 *
 * Retrieves a record by its logical ID. By default returns the current version.
 * Can optionally fetch a specific version.
 */

import type { Argv } from 'yargs';
import type { VdbCommandModule } from '../core/contracts/VdbCommandModule.js';
import type { VdbCommandContext } from '../core/contracts/VdbCommandContext.js';
import type { RecordOutput } from '../core/storage/RecordService.js';

/**
 * Parsed input for the get command.
 */
export interface GetInput {
  logicalId: string;
  version?: number;
  /** Immutable record version ID captured by direct-relationship provenance. */
  recordId?: string;
}

/**
 * Result returned by the get command.
 */
export interface GetResult extends RecordOutput {
  requestedVersion?: number;
  /** Exact immutable record version returned when selected by revision or record ID. */
  recordId?: string;
  requestedRecordId?: string;
}

/**
 * The vdb `get` command module.
 */
export const getCommand: VdbCommandModule<GetInput, GetResult> = {
  apiVersion: 1,
  name: 'get',
  command: 'get <logical-id>',
  describe: 'Get a record by its logical ID',
  examples: [
    'vector get log_abc123',
  ],
  supportsCommandFile: true,

  builder(yargs: Argv): Argv {
    return yargs
      .positional('logical-id', {
        type: 'string',
        description: 'Logical ID of the record to fetch',
        demandOption: 'Logical ID is required',
      })
      .option('revision', {
        alias: 'r',
        type: 'number',
        description: 'Specific revision number to fetch (default: current)',
      })
      .option('record-id', { type: 'string', description: 'Exact immutable record ID captured by relationship provenance' });
  },

  parse(argv: unknown): GetInput {
    const args = argv as { 'logical-id'?: string; revision?: number; 'record-id'?: string };
    return {
      logicalId: args['logical-id'] || '',
      version: args.revision,
      recordId: args['record-id'],
    };
  },

  async run(input: GetInput, context: VdbCommandContext): Promise<GetResult> {
    const { records, dryRun } = context;

    if (dryRun) {
      return {
        logicalId: input.logicalId,
        namespace: 'would-be-queried',
        logicalType: 'would-be-queried',
        recordKind: 'user',
        currentVersion: 1,
        metadata: {},
        tags: [],
        embeddingState: 'pending',
        validationStatus: 'unvalidated',
        schemaResolution: 'none',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        createdBy: 'cli',
        requestedVersion: input.version,
        requestedRecordId: input.recordId,
      };
    }

    // If revision specified, get history and find the specific version
    if (input.version || input.recordId) {
      const history = await records.getHistory(input.logicalId, context.namespace);
      const version = input.recordId
        ? history.find((v) => v.recordId === input.recordId)
        : history.find((v) => v.version === input.version);
      
      if (!version) {
        throw new Error(input.recordId ? `Record ID ${input.recordId} not found for record ${input.logicalId}` : `Revision ${input.version} not found for record ${input.logicalId}`);
      }

      // Convert RecordVersion to RecordOutput format
      return {
        logicalId: version.logicalId,
        recordId: version.recordId,
        namespace: version.namespace,
        logicalType: version.logicalType,
        recordKind: version.recordKind,
        currentVersion: version.version,
        title: version.title,
        summary: version.summary,
        content: version.content,
        payload: version.payload,
        metadata: version.metadata,
        tags: version.tags,
        validatedBySchemaLogicalId: version.validatedBySchemaLogicalId,
        validatedBySchemaRecordId: version.validatedBySchemaRecordId,
        validatedBySchemaVersion: version.validatedBySchemaVersion,
        validatedBySchemaNamespace: version.validatedBySchemaNamespace,
        schemaProvenance: version.schemaProvenance,
        validationStatus: version.validatedBySchemaLogicalId ? 'validated' : 'unvalidated',
        schemaResolution: version.schemaResolution,
        embeddingState: version.embeddingState,
        embeddedAt: version.embeddedAt,
        createdAt: version.createdAt,
        updatedAt: version.createdAt,
        createdBy: version.createdBy,
        requestedVersion: input.version,
        requestedRecordId: input.recordId,
      };
    }

    // Get current version
    const record = await records.get(input.logicalId, context.namespace);
    return {
      ...record,
      requestedVersion: input.version,
      requestedRecordId: input.recordId,
    };
  },
};