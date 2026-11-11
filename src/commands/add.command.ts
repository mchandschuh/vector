/**
 * vdb add command
 *
 * Adds a new record to the database. Creates both the logical record and its
 * first version. Optionally generates an embedding if content is provided.
 */

import type { Argv } from 'yargs';
import type { VdbCommandModule } from '../core/contracts/VdbCommandModule.js';
import type { VdbCommandContext } from '../core/contracts/VdbCommandContext.js';
import type { CreateRecordInput, CreateRecordResult } from '../core/storage/RecordService.js';
import {
  waitForQueueTerminal,
  DEFAULT_WAIT_TIMEOUT_MS,
} from '../core/embeddings/EmbeddingWait.js';

/**
 * Coerce a yargs `--wait-timeout` value (in seconds) to a positive
 * integer ≥ 1, or `undefined` when the input is missing / non-finite /
 * < 1. Centralizing this keeps `add` and `update` consistent.
 */
function parseWaitTimeoutSeconds(raw: unknown): number | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  const n = Math.floor(Number(raw));
  if (!Number.isFinite(n) || n < 1) return undefined;
  return n;
}

/**
 * Parsed input for the add command.
 */
export interface AddInput {
  namespace?: string;
  logicalType: string;
  title?: string;
  summary?: string;
  content?: string;
  payload?: string;
  metadata?: string;
  tags?: string[];
  logicalId?: string;
  'record-kind'?: string;
  /** P5A-06: block until the queued embedding reaches a terminal state. */
  waitForEmbedding?: boolean;
  /** P5A-06: optional timeout override in seconds (default 60, min 1). */
  waitTimeoutSeconds?: number;
}

/**
 * Result returned by the add command.
 */
export interface AddResult extends CreateRecordResult {}

/**
 * The vdb `add` command module.
 */
export const addCommand: VdbCommandModule<AddInput, AddResult> = {
  apiVersion: 1,
  name: 'add',
  command: 'add',
  describe: 'Add a new record to the database',
  examples: [
    'vector add -n myns -t decision --content "My decision"',
    'vector add -n myns -t note --payload \'{"key":"value"}\'',
    'vector add -n myns -t decision --title "My Title" --content "Content here"',
  ],
  supportsCommandFile: true,

  builder(yargs: Argv): Argv {
    return yargs
      .option('namespace', {
        alias: 'n',
        type: 'string',
        description: 'Namespace for the record (defaults to VDB_NAMESPACE or default)',
      })
      .option('type', {
        alias: 't',
        type: 'string',
        description: 'Logical type (e.g., decision, note, schema)',
        demandOption: 'Logical type is required',
      })
      .option('title', {
        type: 'string',
        description: 'Human-readable title',
      })
      .option('summary', {
        type: 'string',
        description: 'Brief summary',
      })
      .option('content', {
        type: 'string',
        description: 'Main content text (max 10000 chars for embedding)',
      })
      .option('payload', {
        type: 'string',
        description: 'JSON string for structured payload (alternative to content)',
      })
      .option('metadata', {
        type: 'string',
        description: 'JSON string for metadata',
      })
      .option('tags', {
        type: 'array',
        description: 'Tags for categorization',
      })
      .option('logical-id', {
        type: 'string',
        description: 'Client-provided logical ID (optional, one is generated if not provided)',
      })
      .option('record-kind', {
        type: 'string',
        description: 'Record kind: user, system, internal, imported',
        default: 'user',
      })
      .option('wait-for-embedding', {
        type: 'boolean',
        default: false,
        description: 'Block until the queued embedding completes or fails (default: return immediately)',
      })
      .option('wait-timeout', {
        type: 'number',
        description: `Seconds to wait when --wait-for-embedding is set (default ${Math.floor(DEFAULT_WAIT_TIMEOUT_MS / 1000)}, min 1)`,
      })
      .check((argv) => {
        const args = argv as Record<string, unknown>;
        if (!args.content && !args.payload) {
          throw new Error('Either --content or --payload is required');
        }
        if (args.content && args.payload) {
          throw new Error('Cannot provide both --content and --payload');
        }
        return true;
      });
  },

  parse(argv: unknown): AddInput {
    const args = argv as Record<string, unknown>;

    return {
      namespace: args.namespace as string | undefined,
      logicalType: (args.type as string) || '',
      title: args.title as string | undefined,
      summary: args.summary as string | undefined,
      content: args.content as string | undefined,
      payload: args.payload as string | undefined,
      metadata: args.metadata as string | undefined,
      tags: args.tags as string[] | undefined,
      logicalId: args.logicalId as string | undefined,
      'record-kind': args['record-kind'] as string | undefined,
      waitForEmbedding: args['wait-for-embedding'] === true,
      waitTimeoutSeconds: parseWaitTimeoutSeconds(args['wait-timeout']),
    };
  },

  async run(input: AddInput, context: VdbCommandContext): Promise<AddResult> {
    const { records, dryRun } = context;

    const createInput: CreateRecordInput = {
      namespace: input.namespace || context.namespace,
      logicalType: input.logicalType,
      recordKind: (input['record-kind'] as 'user' | 'system' | 'internal' | 'imported') || 'user',
      title: input.title,
      summary: input.summary,
      content: input.content,
      payload: input.payload ? JSON.parse(input.payload) : undefined,
      metadata: input.metadata ? JSON.parse(input.metadata) : undefined,
      tags: input.tags,
      logicalId: input.logicalId,
    };

    if (dryRun) {
      // In dry-run mode, just validate and return what would be created
      return {
        logicalId: createInput.logicalId || 'would-be-generated',
        recordId: 'would-be-generated',
        namespace: createInput.namespace,
        logicalType: input.logicalType,
        version: 1,
        embeddingState: input.content ? 'pending' : 'pending',
        createdAt: new Date().toISOString(),
        validationStatus: 'unvalidated',
        schemaResolution: 'none',
      };
    }

    const result = await records.create(createInput);

    // P5A-06: `--wait-for-embedding` blocks until the queued embedding
    // for the just-written version reaches a terminal state or the
    // timeout elapses. The wait is a read-only observation of the
    // queue row; it does NOT mutate `result` (which remains the committed
    // queue-enrolled write result). The wait fires only on the
    // non-`dryRun` path (we are past the `if (dryRun) return …` early
    // return at this point).
    if (input.waitForEmbedding) {
      const timeoutMs = (input.waitTimeoutSeconds ?? Math.floor(DEFAULT_WAIT_TIMEOUT_MS / 1000)) * 1000;
      await waitForQueueTerminal(context.storage, result.recordId, timeoutMs);
    }

    return result;
  },
};