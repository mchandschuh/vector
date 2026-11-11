/**
 * Embedding wait helper (P5A-06).
 *
 * Generic core service that observes the `embedding_queue` row for a
 * given `record_id` and resolves when the row reaches a terminal state
 * (`completed` / `failed`) or the timeout elapses. This is a
 * **read-only observation** — no `FOR UPDATE`, no `LISTEN/NOTIFY`, no
 * queue-row mutation. The helper introduces no new table, no new
 * column, and no migration; it is purely a polling read against the
 * P5A-02 queue table that P5A-04 populates and P5A-05's worker drains.
 *
 * The full command contract (grammar, polling mechanism, terminal-state
 * semantics, timeout behavior) is in
 * `.docs/workflows/sdlc/phases/05/commands.md`.
 */

import type { StorageProvider } from '../contracts/StorageProvider.js';

/**
 * Fixed poll cadence (ms). Not configurable in this step; a future
 * status/requeue command (P5A-07) could surface a tunability if
 * operator demand materializes.
 */
export const POLL_INTERVAL_MS = 250;

/**
 * Default per-invocation wait timeout (ms). Configurable by callers
 * via the `timeoutMs` parameter; the yargs `--wait-timeout <seconds>`
 * option on `add`/`update` is the operator-facing surface.
 */
export const DEFAULT_WAIT_TIMEOUT_MS = 60_000;

/**
 * The set of terminal outcomes the wait can produce. Mirrored in
 * `phases/05/commands.md` §"Terminal states observed".
 */
export type EmbeddingWaitTerminal =
  | 'completed'
  | 'failed'
  | 'timeout'
  | 'absent';

/** Shape of one polled row, matching the columns the wait reads. */
interface EmbeddingQueueRow {
  readonly status: 'pending' | 'in_progress' | 'completed' | 'failed';
  readonly attempt_count: number | null;
  readonly last_error: string | null;
  readonly completed_at: string | null;
}

/**
 * Outcome returned by `waitForQueueTerminal`. Callers (notably the
 * `add` / `update` command modules) typically discard this and just
 * wait for the Promise to settle; tests and future status/observability
 * surfaces can read the structured outcome.
 */
export interface EmbeddingWaitOutcome {
  /** Terminal reason the wait exited. */
  readonly terminal: EmbeddingWaitTerminal;
  /** Last observed queue row status verbatim from the SELECT, or null if absent. */
  readonly status: 'pending' | 'in_progress' | 'completed' | 'failed' | null;
  readonly attemptCount: number | null;
  readonly lastError: string | null;
  readonly completedAt: Date | null;
  /** Wall-clock duration spent waiting (ms). */
  readonly elapsedMs: number;
  /** True iff the wait exited because `elapsedMs >= timeoutMs`. */
  readonly timedOut: boolean;
}

/** Optional overrides used by the integration test to shorten cycles. */
export interface EmbeddingWaitOptions {
  /** Override the fixed poll cadence. */
  readonly pollIntervalMs?: number;
  /** Override the default timeout when caller passes `timeoutMs = 0`. */
  readonly defaultTimeoutMs?: number;
  /** Cancellation signal — currently unused but exposed for future callers. */
  readonly signal?: AbortSignal;
  /** Override-able clock for tests; defaults to `Date.now()`. */
  readonly now?: () => number;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise<void>((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    const t = setTimeout(() => resolve(), ms);
    if (signal) {
      signal.addEventListener('abort', () => {
        clearTimeout(t);
        resolve();
      }, { once: true });
    }
  });
}

/**
 * Block until the `embedding_queue` row keyed by `recordId` reaches a
 * terminal state (`completed` / `failed`) or the row is absent (no
 * queue row exists for this version) or the timeout elapses.
 *
 * The wait is a bare `SELECT` — no transaction, no `FOR UPDATE`, no
 * `LISTEN/NOTIFY`. It does not contend with the worker's claim lock
 * and does not mutate any persistent state.
 */
export async function waitForQueueTerminal(
  storage: StorageProvider,
  recordId: string,
  timeoutMs: number,
  opts: EmbeddingWaitOptions = {},
): Promise<EmbeddingWaitOutcome> {
  const pollIntervalMs = opts.pollIntervalMs ?? POLL_INTERVAL_MS;
  const defaultTimeoutMs = opts.defaultTimeoutMs ?? DEFAULT_WAIT_TIMEOUT_MS;
  const effectiveTimeoutMs = timeoutMs > 0 ? timeoutMs : defaultTimeoutMs;
  const now = opts.now ?? Date.now;
  const signal = opts.signal;

  const start = now();

  // Initial poll, then loop. The initial poll is necessary because the
  // queue row may already be terminal at the moment the wait fires
  // (e.g. a worker completed it between the write response and this
  // observation; or the queue row has already moved through in_progress).
  for (;;) {
    if (signal?.aborted) {
      return {
        terminal: 'timeout',
        status: null,
        attemptCount: null,
        lastError: null,
        completedAt: null,
        elapsedMs: now() - start,
        timedOut: true,
      };
    }

    const rows = await storage.query<EmbeddingQueueRow>(
      `SELECT status, attempt_count, last_error, completed_at
         FROM embedding_queue
        WHERE record_id = $1`,
      [recordId],
    );
    const row = rows[0];

    if (!row) {
      // No queue row exists for this record_id. This is the P5A-04
      // exempt-kind path (`system` / `internal`) or a pre-P5A-04 row
      // without an enqueue. Documented no-op.
      return {
        terminal: 'absent',
        status: null,
        attemptCount: null,
        lastError: null,
        completedAt: null,
        elapsedMs: now() - start,
        timedOut: false,
      };
    }

    const status = row.status;
    if (status === 'completed' || status === 'failed') {
      return {
        terminal: status,
        status,
        attemptCount: row.attempt_count,
        lastError: row.last_error,
        completedAt: row.completed_at ? new Date(row.completed_at) : null,
        elapsedMs: now() - start,
        timedOut: false,
      };
    }

    // Intermediate state (`pending` / `in_progress`); keep polling.
    const elapsedMs = now() - start;
    if (elapsedMs >= effectiveTimeoutMs) {
      return {
        terminal: 'timeout',
        status,
        attemptCount: row.attempt_count,
        lastError: row.last_error,
        completedAt: row.completed_at ? new Date(row.completed_at) : null,
        elapsedMs,
        timedOut: true,
      };
    }

    const remaining = effectiveTimeoutMs - elapsedMs;
    await sleep(Math.min(pollIntervalMs, remaining), signal);
  }
}
