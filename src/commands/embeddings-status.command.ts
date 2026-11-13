/**
 * `vector embeddings status` command module (P5A-07).
 *
 * Reports depth (pending / inProgress / failed / completed counts),
 * rolling-window throughput (computed in-memory from a single fresh
 * `SELECT COUNT(*)` against `embedding_queue`), and ETA
 * (`pending / throughput` rounded to whole seconds; `null` when no
 * throughput sample is available — cold-start is acceptable per P5-D6).
 *
 * The full command contract (grammar, scope semantics, output shape,
 * throughput / ETA calculation) is in
 * `.docs/workflows/sdlc/phases/05/commands.md` §"`vector embeddings
 * status` (P5A-07)".
 *
 * The status command is **read-only**. No `FOR UPDATE`, no
 * `LISTEN/NOTIFY`, no new table, no new column, no second-rate
 * lookup, no persisted throughput cache. The throughput calculation
 * is computed in-memory per invocation from the same `embedding_queue`
 * table the P5A-05 worker drains.
 */

import type { Argv } from 'yargs';

import type { VdbCommandModule } from '../core/contracts/VdbCommandModule.js';
import type { VdbCommandContext } from '../core/contracts/VdbCommandContext.js';

/** Default rolling-window duration (seconds). 5 minutes mirrors the
 *  `embedding_queue` 5-minute stale-lease fence in
 *  `phases/05/interfaces.md` and `034_embedding_queue.sql`. */
export const WINDOW_SECONDS_DEFAULT = 300;

/** Minimum windowSeconds value. Values below this clamp to the default. */
export const MIN_WINDOW_SECONDS = 1;

export interface EmbeddingsStatusInput {
  namespaces?: string[];
  windowSeconds?: number;
}

export interface EmbeddingsStatusDepth {
  pending: number;
  inProgress: number;
  failed: number;
  completed: number;
}

export interface EmbeddingsStatusResult {
  namespaces: string[];
  windowSeconds: number;
  depth: EmbeddingsStatusDepth;
  throughputPerSecond: number;
  etaSeconds: number | null;
  generatedAt: string;
}

/**
 * Coerce an arbitrary yargs input to a positive integer windowSeconds
 * value. Non-finite or values < MIN_WINDOW_SECONDS clamp to the
 * default (mirrors `--wait-timeout`'s clamping in P5A-06).
 */
export function parseWindowSeconds(value: unknown): number {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n) || n < MIN_WINDOW_SECONDS) return WINDOW_SECONDS_DEFAULT;
  return n;
}

interface DepthCountRow {
  status: 'pending' | 'in_progress' | 'completed' | 'failed';
  n: number;
}

interface ThroughputCountRow {
  n: number;
}

export const embeddingsStatusCommand: VdbCommandModule<EmbeddingsStatusInput, EmbeddingsStatusResult> = {
  apiVersion: 1,
  name: 'embeddings status',
  command: 'embeddings status',
  describe: 'Report embedding queue depth, rolling-window throughput, and ETA (P5A-07)',
  authorityClass: 'maintenance',
  examples: [
    'vector embeddings status',
    'vector embeddings status --json',
    'vector embeddings status --namespace myns --namespace otherns',
    'vector embeddings status --window 60',
    'vector embeddings status --window 60 --namespace myns --json',
  ],
  supportsCommandFile: true,

  builder(yargs: Argv): Argv {
    return yargs
      .option('namespace', {
        // Subcommand-local; does NOT alias the global --namespace/--n.
        // The global --namespace selects "current namespace"; this
        // subcommand-local --namespace (repeatable) narrows the
        // queue-scope status view. The two are deliberately distinct.
        type: 'array',
        string: true,
        description: 'Namespace(s) to scope the status view to (repeatable). Default: all namespaces (global).',
      })
      .option('window', {
        type: 'number',
        default: WINDOW_SECONDS_DEFAULT,
        description: `Rolling-window duration in seconds for the throughput calculation (default ${WINDOW_SECONDS_DEFAULT}).`,
      });
  },

  parse(argv: unknown): EmbeddingsStatusInput {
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
    const windowSeconds = parseWindowSeconds(args.window);
    return { namespaces, windowSeconds };
  },

  async run(input: EmbeddingsStatusInput, context: VdbCommandContext): Promise<EmbeddingsStatusResult> {
    const windowSeconds = input.windowSeconds ?? WINDOW_SECONDS_DEFAULT;

    // depth-count query: aggregate by status. The optional WHERE
    // namespace = ANY(...) clause is included only when the operator
    // passed one or more --namespace flags, mirroring
    // EmbeddingWorker.claimBatch's branch on namespaces.length > 0.
    const depthRows: DepthCountRow[] = input.namespaces && input.namespaces.length > 0
      ? await context.storage.query<DepthCountRow>(
          `SELECT status, COUNT(*)::int AS n
             FROM embedding_queue
            WHERE namespace = ANY($1::text[])
            GROUP BY status`,
          [input.namespaces],
        )
      : await context.storage.query<DepthCountRow>(
          `SELECT status, COUNT(*)::int AS n
             FROM embedding_queue
            GROUP BY status`,
        );

    let pending = 0;
    let inProgress = 0;
    let failed = 0;
    let completed = 0;
    for (const row of depthRows) {
      switch (row.status) {
        case 'pending': pending = row.n; break;
        case 'in_progress': inProgress = row.n; break;
        case 'failed': failed = row.n; break;
        case 'completed': completed = row.n; break;
        default: {
          // Defensive: the chk_embedding_queue_status CHECK constraint
          // prevents unknown values from being persisted, but if a
          // future migration ever broadens the enum, surface unknowns
          // rather than silently dropping them. (The constraint is in
          // 034_embedding_queue.sql.)
          throw new Error(`embedding_queue row has unexpected status: ${row.status}`);
        }
      }
    }

    // throughput-count query: completed rows in the last
    // <windowSeconds> seconds. The query rides the
    // idx_embedding_queue_status partial index for the status filter
    // and the table's natural scan for the completed_at predicate;
    // no separate index required (the window is short).
    const throughputRows: ThroughputCountRow[] = await context.storage.query<ThroughputCountRow>(
      `SELECT COUNT(*)::int AS n
         FROM embedding_queue
        WHERE status = 'completed'
          AND completed_at >= NOW() - ($1::int * INTERVAL '1 second')`,
      [windowSeconds],
    );
    const completedInWindow = throughputRows[0]?.n ?? 0;
    const throughputPerSecond = windowSeconds > 0 ? completedInWindow / windowSeconds : 0;

    // ETA: in-memory only per P5-D6. Cold-start (no completed rows in
    // window) or no pending rows → null.
    const etaSeconds = pending > 0 && throughputPerSecond > 0
      ? Math.round(pending / throughputPerSecond)
      : null;

    return {
      namespaces: input.namespaces ?? [],
      windowSeconds,
      depth: { pending, inProgress, failed, completed },
      throughputPerSecond,
      etaSeconds,
      generatedAt: new Date().toISOString(),
    };
  },
};
