import type { Argv } from 'yargs';
import type { VdbCommandModule } from '../core/contracts/VdbCommandModule.js';
import type { VdbCommandContext } from '../core/contracts/VdbCommandContext.js';
import {
  EmbeddingReconciliation,
  type EmbeddingReconciliationCategory,
  type EmbeddingReconciliationResult,
} from '../core/embeddings/EmbeddingReconciliation.js';
import { EmbeddingWorker } from '../core/embeddings/EmbeddingWorker.js';

export interface EmbeddingsRecomputeInput {
  readonly namespaces?: readonly string[];
  readonly allRecords?: boolean;
  readonly allRecordVersions?: boolean;
  readonly maxRecords?: number;
  readonly batchSize?: number;
  readonly claimLimit?: number;
  readonly once?: boolean;
}

export interface EmbeddingsRecomputeResult {
  readonly namespaces: readonly string[];
  readonly allRecords: boolean;
  readonly allRecordVersions: boolean;
  readonly dryRun: boolean;
  readonly candidates: number;
  readonly requeued: number;
  readonly processed: number;
  readonly completed: number;
  readonly retryQueued: number;
  readonly failed: number;
  readonly excluded: number;
  readonly unchanged: number;
  readonly remaining: number;
  readonly categories: Readonly<Record<EmbeddingReconciliationCategory, number>>;
}

const NON_REQUIRED = new Set<EmbeddingReconciliationCategory>(['complete', 'excluded-by-policy', 'empty-record']);

export const embeddingsRecomputeCommand: VdbCommandModule<EmbeddingsRecomputeInput, EmbeddingsRecomputeResult> = {
  apiVersion: 1,
  name: 'embeddings recompute',
  command: 'embeddings recompute',
  describe: 'Detect, requeue, process, and verify missing or stale embeddings',
  authorityClass: 'maintenance',
  examples: [
    'vector embeddings recompute --namespace janus --all-record-versions --json',
    'vector embeddings recompute --dry-run --namespace janus --json',
    'vector embeddings recompute --all-records --max-records 100 --json',
  ],
  supportsCommandFile: true,
  inputSchema: {
    title: 'embeddings recompute input',
    type: 'object',
    additionalProperties: false,
    properties: {
      namespaces: { type: 'array', items: { type: 'string', minLength: 1 }, uniqueItems: true },
      allRecords: { type: 'boolean' },
      allRecordVersions: { type: 'boolean' },
      maxRecords: { type: 'integer', minimum: 1 },
      batchSize: { type: 'integer', minimum: 1 },
      claimLimit: { type: 'integer', minimum: 1 },
      once: { type: 'boolean' },
    },
  },

  builder(yargs: Argv): Argv {
    return yargs
      .option('namespace', { type: 'array', string: true, description: 'Namespace(s) to recompute (repeatable). Default: all namespaces.' })
      .option('all-records', { type: 'boolean', default: false, description: 'Include system and internal records.' })
      .option('all-record-versions', { type: 'boolean', default: false, description: 'Inspect all versions instead of current versions only.' })
      .option('max-records', { type: 'number', description: 'Maximum records processed in this invocation.' })
      .option('batch-size', { type: 'number', default: 10, description: 'Worker batch size.' })
      .option('claim-limit', { type: 'number', default: 1, description: 'Worker claim limit per iteration.' })
      .option('once', { type: 'boolean', default: true, description: 'Stop after the first empty queue claim (default true).' });
  },

  parse(argv: unknown): EmbeddingsRecomputeInput {
    const args = argv as Record<string, unknown>;
    const raw = args.namespace;
    const values = Array.isArray(raw)
      ? raw.filter((value): value is string => typeof value === 'string')
      : typeof raw === 'string' ? [raw] : [];
    const namespaces = Array.from(new Set(values.map((value) => value.trim()).filter(Boolean)));
    const positive = (value: unknown, fallback: number): number => {
      const parsed = Number(value);
      return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
    };
    return {
      namespaces: namespaces.length > 0 ? namespaces : undefined,
      allRecords: args['all-records'] === true,
      allRecordVersions: args['all-record-versions'] === true,
      maxRecords: args['max-records'] === undefined ? undefined : positive(args['max-records'], 1),
      batchSize: positive(args['batch-size'], 10),
      claimLimit: positive(args['claim-limit'], 1),
      once: args.once !== false,
    };
  },

  async run(input: EmbeddingsRecomputeInput, context: VdbCommandContext): Promise<EmbeddingsRecomputeResult> {
    const reconciliation = new EmbeddingReconciliation({ storage: context.storage, embeddings: context.embeddings });
    const inspected = await reconciliation.reconcile({
      namespaces: input.namespaces,
      allRecords: input.allRecords,
      allRecordVersions: input.allRecordVersions,
      dryRun: context.dryRun,
    });
    const requiredIds = inspected.findings
      .filter((finding) => !NON_REQUIRED.has(finding.category))
      .map((finding) => finding.recordId);

    if (context.dryRun) return buildResult(inspected, requiredIds.length, { processed: 0, completed: 0, retryQueued: 0, failed: 0 }, requiredIds.length);

    if (requiredIds.length === 0) return buildResult(inspected, 0, { processed: 0, completed: 0, retryQueued: 0, failed: 0 }, 0);

    const worker = new EmbeddingWorker({ storage: context.storage, embeddings: context.embeddings });
    const summary = await worker.run({
      namespaces: input.namespaces,
      recordIds: requiredIds,
      maxRecords: input.maxRecords,
      batchSize: input.batchSize,
      claimLimit: input.claimLimit,
      once: input.once,
    });
    const remaining = requiredIds.length === 0 ? 0 : await countRemaining(context, requiredIds);
    return buildResult(inspected, requiredIds.length, summary, remaining);
  },

  exitCode(_input, result): number | undefined {
    return result.dryRun || result.remaining === 0 ? undefined : 1;
  },

};

function buildResult(
  inspected: EmbeddingReconciliationResult,
  candidates: number,
  summary: { processed: number; completed: number; retryQueued: number; failed: number },
  remaining: number,
): EmbeddingsRecomputeResult {
  return {
    namespaces: inspected.namespaces,
    allRecords: inspected.allRecords,
    allRecordVersions: inspected.allRecordVersions,
    dryRun: inspected.dryRun,
    candidates,
    requeued: inspected.requeued,
    processed: summary.processed,
    completed: summary.completed,
    retryQueued: summary.retryQueued,
    failed: summary.failed,
    excluded: inspected.excluded,
    unchanged: inspected.unchanged,
    remaining,
    categories: inspected.categories,
  };
}

async function countRemaining(context: VdbCommandContext, recordIds: readonly string[]): Promise<number> {
  const rows = await context.storage.query<{ n: number }>(
    `SELECT COUNT(*)::int AS n
       FROM record_versions rv
       LEFT JOIN embedding_queue q ON q.record_id = rv.record_id
      WHERE rv.record_id = ANY($1::text[])
        AND (rv.embedding_state <> 'completed' OR rv.embedding IS NULL OR q.status IS DISTINCT FROM 'completed')`,
    [recordIds],
  );
  return rows[0]?.n ?? 0;
}