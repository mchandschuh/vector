/**
 * `vector embeddings requeue` command module (P5A-09).
 *
 * Re-queues every eligible current `record_versions` row for
 * recalculation under the currently configured embedding
 * provider/model. This is the operator-facing trigger for the
 * acknowledged-major-operation re-embed-everything path documented
 * in `phases/05/decisions.md#P5-D6`. The requeue uses the canonical
 * `INSERT INTO embedding_queue (record_id, namespace, logical_id)
 * VALUES ($1,$2,$3) ON CONFLICT (record_id) DO NOTHING` shape via
 * the P5-D1 gate at `src/core/embeddings/EmbeddingQueueWriter.ts`
 * (P5A-08); the gate predicate is reused byte-for-byte, never
 * reimplemented.
 *
 * The monitoring path is unchanged: operators follow this command
 * with `vector embeddings status` (P5A-07) to watch the depth /
 * throughput / ETA drain. No new observability mechanism is
 * introduced by this row.
 *
 * The full command contract (grammar, scope semantics, transaction
 * shape, output) is documented in
 * `.docs/workflows/sdlc/phases/05/commands.md` §"`vector embeddings
 * requeue` (P5A-09)".
 */

import type { Argv } from 'yargs';

import type { VdbCommandModule } from '../core/contracts/VdbCommandModule.js';
import type { VdbCommandContext } from '../core/contracts/VdbCommandContext.js';
import {
  EmbeddingRequeue,
  type EmbeddingRequeueResult as CoreEmbeddingRequeueResult,
} from '../core/embeddings/EmbeddingRequeue.js';

export interface EmbeddingsRequeueInput {
  namespaces?: string[];
}

export interface EmbeddingsRequeueResult {
  namespaces: string[];
  /** SELECT row count for the eligible set (current + active + user/imported). */
  eligible: number;
  /** Same value as `eligible` for the non-dry-run path — the canonical
   *  `INSERT … ON CONFLICT (record_id) DO NOTHING` preserves already-
   *  enqueued rows without re-inserting them, so the contract is "every
   *  eligible row is in the eligible set" rather than "every eligible
   *  row is freshly inserted". */
  requeued: number;
  dryRun: boolean;
}

export const embeddingsRequeueCommand: VdbCommandModule<EmbeddingsRequeueInput, EmbeddingsRequeueResult> = {
  apiVersion: 1,
  name: 'embeddings requeue',
  command: 'embeddings requeue',
  describe: 'Re-queue every eligible current record for recalculation under the currently configured embedding provider/model (P5A-09)',
  authorityClass: 'maintenance',
  examples: [
    'vector embeddings requeue',
    'vector embeddings requeue --namespace myns --namespace otherns',
    'vector embeddings requeue --json',
    'vector embeddings requeue --dry-run',
  ],
  supportsCommandFile: true,

  builder(yargs: Argv): Argv {
    return yargs.option('namespace', {
      // Subcommand-local; does NOT alias the global --namespace/--n.
      // The global --namespace selects "current namespace"; this
      // subcommand-local --namespace (repeatable) narrows the
      // requeue scope. The two are deliberately distinct (matches
      // P5A-05's grammar note).
      type: 'array',
      string: true,
      description: 'Namespace(s) to re-queue (repeatable). Default: all namespaces (global).',
    });
  },

  parse(argv: unknown): EmbeddingsRequeueInput {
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
    return { namespaces };
  },

  async run(input: EmbeddingsRequeueInput, context: VdbCommandContext): Promise<EmbeddingsRequeueResult> {
    const namespaces = input.namespaces ?? [];

    if (context.dryRun) {
      // Dry-run: run the SELECT count via a non-tx `storage.query`
      // (NOT inside `withTransaction`) so we do not acquire any
      // write locks. The mirror of P5A-05's dry-run shape: no write,
      // but the candidate count is reported so the operator can
      // gauge the upcoming operation.
      const namespacesClause = input.namespaces && input.namespaces.length > 0
        ? 'AND namespace = ANY($1::text[])'
        : '';
      const params = input.namespaces && input.namespaces.length > 0
        ? [input.namespaces]
        : [];
      const rows = await context.storage.query<{ n: number }>(
        `SELECT COUNT(*)::int AS n
           FROM record_versions
          WHERE is_current = true
            AND status = 'active'
            AND record_kind IN ('user', 'imported')
            ${namespacesClause}`,
        params,
      );
      const eligible = rows[0]?.n ?? 0;
      return {
        namespaces,
        eligible,
        requeued: 0,
        dryRun: true,
      };
    }

    const helper = new EmbeddingRequeue({ storage: context.storage });
    const result: CoreEmbeddingRequeueResult = await helper.requeueAllEligible({
      namespaces: input.namespaces,
    });
    return {
      namespaces,
      eligible: result.eligible,
      // Under the canonical INSERT … ON CONFLICT DO NOTHING, every
      // eligible row is either freshly inserted (pending) or
      // already-enqueued (preserved). The audit-visible contract is
      // "eligible === requeued"; the integration test asserts this.
      requeued: result.eligible,
      dryRun: false,
    };
  },
};
