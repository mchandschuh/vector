/**
 * vdb update command
 *
 * Updates an existing record by creating a new version.
 */

import type { Argv } from 'yargs';
import type { VdbCommandModule } from '../core/contracts/VdbCommandModule.js';
import type { VdbCommandContext } from '../core/contracts/VdbCommandContext.js';
import type { CreateRecordResult } from '../core/storage/RecordService.js';
import type { RecordUpdateTemporalTransitionRequest } from '../core/temporal/TemporalLifecycleService.js';
import type { RelationshipTransitionDecision } from '../core/temporal/RelationshipTransitionManifest.js';
import type { ValidTime } from '../core/temporal/values.js';
import type { AssertionActor } from '../core/assertions/contracts.js';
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
 * Parsed input for the update command.
 */
export interface UpdateInput {
  logicalId: string;
  expectedVersion?: number;
  title?: string;
  summary?: string;
  content?: string;
  payload?: string;
  metadata?: string;
  tags?: string[];
  changeReason?: string;
  /** JSON for the closed, core-owned record-update lifecycle contract. */
  temporalTransition?: string;
  /** P5A-06: block until the queued embedding reaches a terminal state. */
  waitForEmbedding?: boolean;
  /** P5A-06: optional timeout override in seconds (default 60, min 1). */
  waitTimeoutSeconds?: number;
}

/**
 * Result returned by the update command.
 */
export interface UpdateResult extends CreateRecordResult {}

function temporalTransitionInput(raw: string): RecordUpdateTemporalTransitionRequest {
  let candidate: unknown;
  try {
    candidate = JSON.parse(raw);
  } catch {
    throw new Error('temporal-transition must be valid JSON');
  }
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    throw new Error('temporal-transition must be a JSON object');
  }
  const value = candidate as Record<string, unknown>;
  const actor = value.actor as Record<string, unknown> | undefined;
  const validTime = value.validTime as ValidTime | undefined;
  const projectionName = value.projectionName;
  const decisions = value.decisions;
  if (
    !actor || typeof actor.kind !== 'string' || typeof actor.id !== 'string' ||
    !validTime || typeof validTime !== 'object' ||
    typeof projectionName !== 'string' || !Array.isArray(decisions)
  ) {
    throw new Error('temporal-transition requires actor, validTime, projectionName, and decisions');
  }
  return {
    route: 'record-update',
    kind: 'record-update-transition',
    actor: { kind: actor.kind, id: actor.id } as AssertionActor,
    validTime,
    projectionName,
    decisions: decisions as readonly RelationshipTransitionDecision[],
    ...(typeof value.correlationId === 'string' ? { correlationId: value.correlationId } : {}),
  };
}

/**
 * The vdb `update` command module.
 */
export const updateCommand: VdbCommandModule<UpdateInput, UpdateResult> = {
  apiVersion: 1,
  name: 'update',
  command: 'update <logical-id>',
  describe: 'Update an existing record (creates a new version)',
  examples: [
    'vector update log_abc123 --content "Updated content"',
    'vector update log_abc123 --title "New Title" --change-reason "Fixed typo"',
  ],
  supportsCommandFile: true,

  builder(yargs: Argv): Argv {
    return yargs
      .positional('logical-id', {
        type: 'string',
        description: 'Logical ID of the record to update',
        demandOption: 'Logical ID is required',
      })
      .option('title', {
        type: 'string',
        description: 'New title',
      })
      .option('if-version', {
        type: 'number',
        description: 'Require this current version before writing; rejects stale updates',
      })
      .option('summary', {
        type: 'string',
        description: 'New summary',
      })
      .option('content', {
        type: 'string',
        description: 'New content (max 10000 chars)',
      })
      .option('payload', {
        type: 'string',
        description: 'New JSON payload',
      })
      .option('metadata', {
        type: 'string',
        description: 'New JSON metadata',
      })
      .option('tags', {
        type: 'array',
        description: 'Replace tags',
      })
      .option('change-reason', {
        type: 'string',
        description: 'Reason for this update',
      })
      .option('temporal-transition', {
        type: 'string',
        description: 'Closed record-update lifecycle JSON: actor, validTime, projectionName, and complete decisions',
      })
      .option('wait-for-embedding', {
        type: 'boolean',
        default: false,
        description: 'Block until the queued embedding completes or fails (default: return immediately)',
      })
      .option('wait-timeout', {
        type: 'number',
        description: `Seconds to wait when --wait-for-embedding is set (default ${Math.floor(DEFAULT_WAIT_TIMEOUT_MS / 1000)}, min 1)`,
      });
  },

  parse(argv: unknown): UpdateInput {
    const args = argv as {
      'logical-id'?: string;
      'if-version'?: number;
      title?: string;
      summary?: string;
      content?: string;
      payload?: string;
      metadata?: string;
      tags?: string[];
      'change-reason'?: string;
      temporalTransition?: string;
      'temporal-transition'?: string;
      'wait-for-embedding'?: boolean;
      'wait-timeout'?: number;
    };
    return {
      logicalId: args['logical-id'] || '',
      expectedVersion: args['if-version'],
      title: args.title,
      summary: args.summary,
      content: args.content,
      payload: args.payload,
      metadata: args.metadata,
      tags: args.tags,
      changeReason: args['change-reason'],
      temporalTransition: args.temporalTransition ?? args['temporal-transition'],
      waitForEmbedding: args['wait-for-embedding'] === true,
      waitTimeoutSeconds: parseWaitTimeoutSeconds(args['wait-timeout']),
    };
  },

  async run(input: UpdateInput, context: VdbCommandContext): Promise<UpdateResult> {
    const { records, dryRun } = context;

    if (dryRun) {
      return {
        logicalId: input.logicalId,
        recordId: 'would-be-generated',
        namespace: 'would-be-queried',
        logicalType: 'would-be-queried',
        version: 1,
        embeddingState: 'pending',
        createdAt: new Date().toISOString(),
        validationStatus: 'unvalidated',
        schemaResolution: 'none',
      };
    }

    const updateInput: {
      title?: string;
      summary?: string;
      content?: string;
      payload?: Record<string, unknown>;
      metadata?: Record<string, unknown>;
      tags?: string[];
      changeReason?: string;
      expectedVersion?: number;
      temporalTransition?: RecordUpdateTemporalTransitionRequest;
    } = {
      title: input.title,
      summary: input.summary,
      content: input.content,
      payload: input.payload ? JSON.parse(input.payload) : undefined,
      metadata: input.metadata ? JSON.parse(input.metadata) : undefined,
      tags: input.tags,
      changeReason: input.changeReason,
      expectedVersion: input.expectedVersion,
      ...(input.temporalTransition ? { temporalTransition: temporalTransitionInput(input.temporalTransition) } : {}),
    };

    const result = await records.update(input.logicalId, updateInput, context.namespace);

    // P5A-06: `--wait-for-embedding` blocks until the queued embedding
    // for the just-written version reaches a terminal state or the
    // timeout elapses. The wait is a read-only observation of the
    // queue row; it does NOT mutate `result`. The wait fires only on
    // the non-`dryRun` path.
    if (input.waitForEmbedding) {
      const timeoutMs = (input.waitTimeoutSeconds ?? Math.floor(DEFAULT_WAIT_TIMEOUT_MS / 1000)) * 1000;
      await waitForQueueTerminal(context.storage, result.recordId, timeoutMs);
    }

    return result;
  },
};