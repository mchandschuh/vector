/**
 * `vector embeddings process` command module (P5A-05).
 *
 * Claims pending/retry-eligible `embedding_queue` rows, embeds them
 * via the configured provider, and writes `completed`/`failed`
 * outcomes back under P5-D4 bounded retry + exponential backoff and
 * P5-D5 concurrent-worker safety.
 *
 * The full command contract (grammar, scope semantics, transaction
 * shape) is in `.docs/workflows/sdlc/phases/05/commands.md`.
 */

import type { Argv } from 'yargs';

import type { VdbCommandModule } from '../core/contracts/VdbCommandModule.js';
import type { VdbCommandContext } from '../core/contracts/VdbCommandContext.js';
import { EmbeddingWorker } from '../core/embeddings/EmbeddingWorker.js';

export interface EmbeddingsProcessInput {
  namespaces?: string[];
  batchSize?: number;
  maxRecords?: number;
  claimLimit?: number;
  once?: boolean;
  dryRun?: boolean;
}

export interface EmbeddingsProcessResult {
  workerId: string;
  namespaces: string[];
  processed: number;
  completed: number;
  retryQueued: number;
  failed: number;
  emptyClaims: number;
}

export const embeddingsProcessCommand: VdbCommandModule<EmbeddingsProcessInput, EmbeddingsProcessResult> = {
  apiVersion: 1,
  name: 'embeddings process',
  command: 'embeddings process',
  describe: 'Process the embedding queue (claim, embed, write completed/failed outcomes)',
  authorityClass: 'maintenance',
  examples: [
    'vector embeddings process',
    'vector embeddings process --namespace myns --namespace otherns',
    'vector embeddings process --batch-size 25 --max-records 100',
    'vector embeddings process --once --json',
  ],
  supportsCommandFile: true,

  builder(yargs: Argv): Argv {
    return yargs
      .option('namespace', {
        // Subcommand-local; does NOT alias the global --namespace/--n.
        // The global --namespace selects "current namespace"; this
        // subcommand-local --namespace (repeatable) narrows the
        // queue scope. The two are deliberately distinct.
        type: 'array',
        string: true,
        description: 'Namespace(s) to process (repeatable). Default: all namespaces (global).',
      })
      .option('batch-size', {
        type: 'number',
        default: 10,
        description: 'Max rows claimed per inner loop iteration (default 10)',
      })
      .option('max-records', {
        type: 'number',
        default: Number.POSITIVE_INFINITY,
        description: 'Total upper bound on rows processed per invocation (default unlimited)',
      })
      .option('claim-limit', {
        type: 'number',
        default: 1,
        description: 'Per-iteration LIMIT passed to the claim query (default 1)',
      })
      .option('once', {
        type: 'boolean',
        default: false,
        description: 'Exit after the first empty claim',
      });
  },

  parse(argv: unknown): EmbeddingsProcessInput {
    const args = argv as Record<string, unknown>;
    const raw = args.namespace;
    let namespaces: string[] | undefined;
    if (Array.isArray(raw)) {
      namespaces = raw
        .filter((n): n is string => typeof n === 'string' && n.trim() !== '')
        .map((n) => n.trim());
    } else if (typeof raw === 'string' && raw.trim() !== '') {
      namespaces = [raw.trim()];
    }
    if (namespaces && namespaces.length > 0) {
      namespaces = Array.from(new Set(namespaces));
    } else {
      namespaces = undefined;
    }
    const batchSize = Number(args['batch-size']);
    const maxRecords = Number(args['max-records']);
    const claimLimit = Number(args['claim-limit']);
    return {
      namespaces,
      batchSize: Number.isFinite(batchSize) && batchSize > 0 ? batchSize : 10,
      maxRecords: Number.isFinite(maxRecords) && maxRecords > 0 ? maxRecords : Number.POSITIVE_INFINITY,
      claimLimit: Number.isFinite(claimLimit) && claimLimit > 0 ? claimLimit : 1,
      once: args.once === true,
    };
  },

  async run(input: EmbeddingsProcessInput, context: VdbCommandContext): Promise<EmbeddingsProcessResult> {
    if (context.dryRun) {
      return {
        workerId: 'dry-run',
        namespaces: input.namespaces ?? [],
        processed: 0,
        completed: 0,
        retryQueued: 0,
        failed: 0,
        emptyClaims: 0,
      };
    }
    const worker = new EmbeddingWorker({
      storage: context.storage,
      embeddings: context.embeddings,
    });
    const summary = await worker.run({
      namespaces: input.namespaces,
      batchSize: input.batchSize,
      maxRecords: input.maxRecords,
      claimLimit: input.claimLimit,
      once: input.once,
    });
    return {
      workerId: summary.workerId,
      namespaces: summary.namespaces.slice(),
      processed: summary.processed,
      completed: summary.completed,
      retryQueued: summary.retryQueued,
      failed: summary.failed,
      emptyClaims: summary.emptyClaims,
    };
  },

  /** A successful process invocation must not silently report incomplete work. */
  exitCode(_input, result): number | undefined {
    return result.failed > 0 || result.retryQueued > 0 ? 1 : undefined;
  },
};
