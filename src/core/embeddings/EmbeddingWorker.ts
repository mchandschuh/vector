/**
 * Embedding worker (P5A-05).
 *
 * Generic core service that processes the `embedding_queue` table
 * introduced by P5A-02. Implements the claim → embed → write-outcome
 * loop with bounded retry + exponential backoff per
 * `phases/05/decisions.md#P5-D4`, and concurrent-worker safety per
 * `phases/05/decisions.md#P5-D5` via `SELECT … FOR UPDATE SKIP LOCKED`.
 *
 * The full command contract (grammar, scope semantics, transaction
 * shape) is in `.docs/workflows/sdlc/phases/05/commands.md`.
 */

import { randomUUID } from 'node:crypto';

import type { StorageProvider } from '../contracts/StorageProvider.js';
import type {
  EmbeddingProvider,
  EmbeddingRequest,
  EmbeddingResult,
  EmbeddingModelInfo,
} from '../contracts/EmbeddingProvider.js';
import { embeddingTextHash } from './EmbeddingIdentity.js';

/**
 * P5-D4 backoff schedule. Canonical constants (closed by P5A-02's
 * Design step) live in `phases/05/persistence.md` and are mirrored at
 * the top of `034_embedding_queue.sql`.
 */
export interface EmbeddingWorkerBackoff {
  readonly baseDelayMs: number;
  readonly multiplier: number;
  readonly maxAttempts: number;
}

export const CANONICAL_BACKOFF: EmbeddingWorkerBackoff = Object.freeze({
  baseDelayMs: 5000,
  multiplier: 2.0,
  maxAttempts: 5,
});

/** Per-attempt backoff delays (ms) used by the test's timing assertions. */
export const PER_ATTEMPT_DELAY_MS: readonly number[] = Object.freeze([
  5_000, 10_000, 20_000, 40_000, 80_000,
]);

/**
 * Keep provider failures useful for retry diagnosis without persisting credentials,
 * authorization headers, or an unbounded provider response body.
 */
export function sanitizeEmbeddingError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  const redacted = raw
    .replace(/authorization\s*[:=]\s*(?:bearer\s+)?[^\s,;]+/gi, 'authorization=[REDACTED]')
    .replace(/bearer\s+[^\s,;]+/gi, 'Bearer [REDACTED]')
    .replace(/(api[_-]?key|token|password|secret)\s*[:=]\s*[^\s,;]+/gi, '$1=[REDACTED]');
  return redacted.length > 1000 ? `${redacted.slice(0, 1000)}…` : redacted;
}

/** Maximum embedding text length (mirror of RecordService constant). */
export const MAX_EMBEDDING_TEXT_LENGTH = 10_000;

export interface EmbeddingWorkerOptions {
  readonly storage: StorageProvider;
  readonly embeddings: EmbeddingProvider;
  readonly backoff?: EmbeddingWorkerBackoff;
  /** Override the per-process worker identity (defaults to `randomUUID()`). */
  readonly workerId?: string;
}

export interface EmbeddingWorkerRunOptions {
  /** `undefined`/empty → global scope (claim rows from every namespace). */
  readonly namespaces?: readonly string[];
  /** When provided, claim only these record IDs; an empty list claims nothing. */
  readonly recordIds?: readonly string[];
  /** Default 10 — rows claimed per inner loop iteration. */
  readonly batchSize?: number;
  /** Default 1 — per-iteration `LIMIT $1` passed to the claim query. */
  readonly claimLimit?: number;
  /** Default Infinity — total upper bound on rows processed per invocation. */
  readonly maxRecords?: number;
  /** Default false — if true, exit after the first empty claim. */
  readonly once?: boolean;
  /** Sleep ms after an empty claim before retrying (default 1000). */
  readonly emptyClaimSleepMs?: number;
  /** Max consecutive empty claims before giving up when `once` is false (default 2). */
  readonly maxEmptyClaims?: number;
}

export interface EmbeddingWorkerRunSummary {
  readonly workerId: string;
  readonly namespaces: readonly string[];
  readonly processed: number;
  readonly completed: number;
  readonly retryQueued: number;
  readonly failed: number;
  readonly emptyClaims: number;
}

/** Shape returned by `claimBatch` (public for tests + future status command). */
export interface ClaimedEmbeddingRow {
  readonly recordId: string;
  readonly namespace: string;
  readonly logicalId: string;
  readonly attemptCount: number;
}

/**
 * The fields the worker reads from `record_versions` to build the
 * embedding text. Includes `namespace` and `logical_id` so the
 * mockable `EmbeddingProvider` in the integration test can match
 * per-row behavior from the embedding input.
 */
export interface EmbeddableRecordRow {
  readonly record_kind: 'user' | 'system' | 'internal' | 'imported';
  readonly namespace: string;
  readonly logical_id: string;
  readonly title: string | null;
  readonly summary: string | null;
  readonly content: string | null;
  readonly payload: unknown;
  readonly tags: string[] | null;
}

interface EmbeddingWorkResult {
  readonly result: EmbeddingResult;
  /** Exact canonical text submitted to the provider for `result`. */
  readonly text: string;
}

const EMPTY_NAMESPACES: readonly string[] = Object.freeze([]);

/**
 * Worker that drains the `embedding_queue` table under P5-D4 / P5-D5.
 *
 * Public surface:
 *   - `run(opts)` — the bounded-retry loop, the only entry point the
 *     command module calls.
 *   - `claimBatch(opts)` / `markComplete(opts)` / `markRetry(opts)` /
 *     `markFailed(opts)` / `releaseLease(opts)` — single-tx helpers
 *     exposed for tests and for a future status/requeue command
 *     (P5A-07).
 */
export class EmbeddingWorker {
  private readonly storage: StorageProvider;
  private readonly embeddings: EmbeddingProvider;
  private readonly backoff: EmbeddingWorkerBackoff;
  private readonly workerId: string;

  constructor(opts: EmbeddingWorkerOptions) {
    this.storage = opts.storage;
    this.embeddings = opts.embeddings;
    this.backoff = opts.backoff ?? CANONICAL_BACKOFF;
    this.workerId = opts.workerId ?? randomUUID();
  }

  /** The per-process worker identity used for `claimed_by` and lease-release guards. */
  getWorkerId(): string {
    return this.workerId;
  }

  /** The configured backoff schedule (canonical or override). */
  getBackoff(): EmbeddingWorkerBackoff {
    return this.backoff;
  }

  /**
   * Run the bounded-retry worker loop until `maxRecords` is reached,
   * no claimable rows remain (and `once` is set or the consecutive-
   * empty-claim threshold is reached), or an explicit error escapes
   * the loop.
   *
   * The `FOR UPDATE SKIP LOCKED` lock is held only across the short
   * claim transaction (not across the embedding network call), so
   * concurrent workers can claim different rows in parallel.
   */
  async run(opts: EmbeddingWorkerRunOptions = {}): Promise<EmbeddingWorkerRunSummary> {
    const namespaces = (opts.namespaces && opts.namespaces.length > 0)
      ? Array.from(new Set(opts.namespaces.filter((n) => n.trim() !== '')))
      : EMPTY_NAMESPACES;
    const batchSize = Math.max(1, opts.batchSize ?? 10);
    const claimLimit = Math.max(1, opts.claimLimit ?? 1);
    const maxRecords = opts.maxRecords ?? Number.POSITIVE_INFINITY;
    const once = opts.once ?? false;
    const emptyClaimSleepMs = opts.emptyClaimSleepMs ?? 1000;
    const maxEmptyClaims = opts.maxEmptyClaims ?? 2;

    let processed = 0;
    let completed = 0;
    let retryQueued = 0;
    let failed = 0;
    let emptyClaims = 0;

    while (processed < maxRecords) {
      const rows = await this.claimBatch({
        namespaces,
        recordIds: opts.recordIds,
        limit: claimLimit,
        workerId: this.workerId,
      });

      if (rows.length === 0) {
        emptyClaims += 1;
        if (once || emptyClaims >= maxEmptyClaims) break;
        await sleep(emptyClaimSleepMs);
        continue;
      }

      emptyClaims = 0;

      // Process up to `batchSize` rows in this iteration. The claim
      // already returned at most `claimLimit` rows; if `batchSize` is
      // smaller than `claimLimit` we accept that the surplus is
      // released back via the stale-lease fence at the next loop
      // boundary. The default (batchSize=10, claimLimit=1) makes this
      // a non-issue.
      const slice = rows.slice(0, batchSize);
      for (const row of slice) {
        if (processed >= maxRecords) break;
        try {
          const work = await this.embedOneRow(row);
          if (await this.markComplete({ workerId: this.workerId, row, ...work })) {
            completed += 1;
          }
        } catch (err) {
          const message = sanitizeEmbeddingError(err);
          const nextAttempt = row.attemptCount + 1;
          if (nextAttempt < this.backoff.maxAttempts) {
            if (await this.markRetry({
              workerId: this.workerId,
              row,
              attemptCount: row.attemptCount,
              error: message,
            })) {
              retryQueued += 1;
            }
          } else {
            if (await this.markFailed({
              workerId: this.workerId,
              row,
              attemptCount: row.attemptCount,
              error: message,
            })) {
              failed += 1;
            }
          }
        } finally {
          processed += 1;
        }
      }
    }

    return {
      workerId: this.workerId,
      namespaces,
      processed,
      completed,
      retryQueued,
      failed,
      emptyClaims,
    };
  }

  /**
   * Run the canonical claim transaction (P5A-02 / P5-D5). Returns
   * the rows the caller now owns the lease on (`claimed_by =
   * workerId`, `status = 'in_progress'`).
   *
   * Public for tests and for a future status/requeue command (P5A-07).
   */
  async claimBatch(opts: {
    namespaces?: readonly string[];
    recordIds?: readonly string[];
    limit: number;
    workerId: string;
  }): Promise<readonly ClaimedEmbeddingRow[]> {
    const namespaces = (opts.namespaces && opts.namespaces.length > 0)
      ? Array.from(new Set(opts.namespaces.filter((n) => n.trim() !== '')))
      : EMPTY_NAMESPACES;
    const recordIds = opts.recordIds === undefined
      ? undefined
      : Array.from(new Set(opts.recordIds.filter((recordId) => recordId.trim() !== '')));
    return this.storage.withTransaction(async (tx) => {
      const conditions = [
        "status IN ('pending')",
        'next_attempt_at <= NOW()',
        "(claimed_at IS NULL OR claimed_at < NOW() - INTERVAL '5 minutes')",
      ];
      const selectParams: unknown[] = [opts.limit];
      if (namespaces.length > 0) {
        conditions.push(`namespace = ANY($${selectParams.length + 1}::text[])`);
        selectParams.push(namespaces);
      }
      if (recordIds !== undefined) {
        conditions.push(`record_id = ANY($${selectParams.length + 1}::text[])`);
        selectParams.push(recordIds);
      }
      const selectSql = `SELECT record_id, namespace, logical_id, attempt_count
           FROM embedding_queue
          WHERE ${conditions.join(' AND ')}
          ORDER BY next_attempt_at, enqueued_at
          LIMIT $1
          FOR UPDATE SKIP LOCKED`;
      const rows = await tx.query<{
        record_id: string;
        namespace: string;
        logical_id: string;
        attempt_count: number;
      }>(selectSql, selectParams);
      if (rows.length === 0) return [] as readonly ClaimedEmbeddingRow[];
      const claimed: ClaimedEmbeddingRow[] = rows.map((r) => ({
        recordId: r.record_id,
        namespace: r.namespace,
        logicalId: r.logical_id,
        attemptCount: r.attempt_count,
      }));
      const ids = claimed.map((r) => r.recordId);
      await tx.execute(
        `UPDATE embedding_queue
            SET status = 'in_progress',
                claimed_by = $1,
                claimed_at = NOW()
          WHERE record_id = ANY($2::text[])`,
        [opts.workerId, ids],
      );
      return claimed;
    });
  }

  /**
   * Persist a successful provider result and complete its owned queue row atomically.
   *
   * The queue lease is the concurrency authority: the version is written only after
   * this worker locks and verifies its `in_progress` queue row. This intentionally
   * does not require `record_versions.embedding_state = 'pending'`, because the
   * transitional public write path can have completed an inline embedding while its
   * durable queue row remains pending. In both cases, a completed queue row means
   * the exact version has a durable embedding.
   */
  async markComplete(opts: {
    workerId: string;
    row: ClaimedEmbeddingRow;
    result: EmbeddingResult;
    text: string;
  }): Promise<boolean> {
    return this.storage.withTransaction(async (tx) => {
      const owned = await tx.query<{ record_id: string }>(
        `SELECT record_id FROM embedding_queue
          WHERE record_id = $1 AND namespace = $2 AND logical_id = $3
            AND status = 'in_progress' AND claimed_by = $4
          FOR UPDATE`,
        [opts.row.recordId, opts.row.namespace, opts.row.logicalId, opts.workerId],
      );
      if (owned.length !== 1) return false;

      const written = await tx.execute(
        `UPDATE record_versions
            SET embedding = $1,
                embedding_text = $2,
                embedding_text_hash = $3,
                embedding_provider = $4,
                embedding_model = $5,
                embedding_dimensions = $6,
                embedding_state = 'completed',
                embedded_at = $7
          WHERE record_id = $8 AND namespace = $9 AND logical_id = $10`,
        [
          `[${opts.result.vector.join(',')}]`,
          opts.text,
          embeddingTextHash(opts.text),
          opts.result.provider,
          opts.result.model,
          opts.result.dimensions,
          opts.result.embeddedAt,
          opts.row.recordId,
          opts.row.namespace,
          opts.row.logicalId,
        ],
      );
      if (written !== 1) {
        throw new Error(`record_versions row missing for claimed record_id=${opts.row.recordId}`);
      }

      const completed = await tx.execute(
        `UPDATE embedding_queue
            SET status = 'completed',
                completed_at = NOW(),
                last_error = NULL,
                claimed_by = NULL,
                claimed_at = NULL
          WHERE record_id = $1 AND namespace = $2 AND logical_id = $3
            AND status = 'in_progress' AND claimed_by = $4`,
        [opts.row.recordId, opts.row.namespace, opts.row.logicalId, opts.workerId],
      );
      if (completed !== 1) {
        throw new Error(`lost embedding queue lease while completing record_id=${opts.row.recordId}`);
      }
      return true;
    });
  }

  /**
   * Mark a claimed row for retry with bounded backoff. If
   * `attemptCount + 1` reaches `maxAttempts`, the row is moved to
   * terminal `failed` (per P5-D4). Public for tests.
   */
  async markRetry(opts: {
    workerId: string;
    row: ClaimedEmbeddingRow;
    attemptCount: number;
    error: string;
  }): Promise<boolean> {
    const { attemptCount } = opts;
    const error = sanitizeEmbeddingError(opts.error);
    const nextAttempt = attemptCount + 1;
    const maxAttempts = this.backoff.maxAttempts;
    const baseDelayMs = this.backoff.baseDelayMs;
    const multiplier = this.backoff.multiplier;
    // Canonical formula: delay_n = base × multiplier^(attempt_n - 1).
    const delayMs = baseDelayMs * Math.pow(multiplier, attemptCount);
    if (nextAttempt >= maxAttempts) {
      return this.markFailed({ workerId: opts.workerId, row: opts.row, attemptCount, error });
    }
    return this.storage.withTransaction(async (tx) => {
      const released = await tx.execute(
        `UPDATE embedding_queue
            SET status = 'pending',
                attempt_count = attempt_count + 1,
                next_attempt_at = NOW() + ($1::int * INTERVAL '1 millisecond'),
                last_error = $2,
                claimed_by = NULL,
                claimed_at = NULL
          WHERE record_id = $3 AND namespace = $4 AND logical_id = $5
            AND status = 'in_progress' AND claimed_by = $6`,
        [Math.round(delayMs), error, opts.row.recordId, opts.row.namespace, opts.row.logicalId, opts.workerId],
      );
      return released === 1;
    });
  }

  /** Mark a claimed row as terminal `failed` (P5-D4). Public for tests. */
  async markFailed(opts: {
    workerId: string;
    row: ClaimedEmbeddingRow;
    attemptCount: number;
    error: string;
  }): Promise<boolean> {
    const error = sanitizeEmbeddingError(opts.error);
    return this.storage.withTransaction(async (tx) => {
      const owned = await tx.query<{ record_id: string }>(
        `SELECT record_id FROM embedding_queue
          WHERE record_id = $1 AND namespace = $2 AND logical_id = $3
            AND status = 'in_progress' AND claimed_by = $4
          FOR UPDATE`,
        [opts.row.recordId, opts.row.namespace, opts.row.logicalId, opts.workerId],
      );
      if (owned.length !== 1) return false;

      const written = await tx.execute(
        `UPDATE record_versions SET embedding_state = 'failed'
          WHERE record_id = $1 AND namespace = $2 AND logical_id = $3`,
        [opts.row.recordId, opts.row.namespace, opts.row.logicalId],
      );
      if (written !== 1) {
        throw new Error(`record_versions row missing for claimed record_id=${opts.row.recordId}`);
      }
      const failed = await tx.execute(
        `UPDATE embedding_queue
            SET status = 'failed',
                attempt_count = attempt_count + 1,
                last_error = $1,
                claimed_by = NULL,
                claimed_at = NULL
          WHERE record_id = $2 AND namespace = $3 AND logical_id = $4
            AND status = 'in_progress' AND claimed_by = $5`,
        [error, opts.row.recordId, opts.row.namespace, opts.row.logicalId, opts.workerId],
      );
      if (failed !== 1) {
        throw new Error(`lost embedding queue lease while failing record_id=${opts.row.recordId}`);
      }
      return true;
    });
  }

  /** Release a stale lease (P5A-02 companion query). Public for tests. */
  async releaseLease(opts: { workerId: string; recordId: string }): Promise<void> {
    await this.storage.execute(
      `UPDATE embedding_queue
          SET status = 'pending',
              claimed_by = NULL,
              claimed_at = NULL
        WHERE record_id = $1 AND claimed_by = $2`,
      [opts.recordId, opts.workerId],
    );
  }

  /** Embed a single claimed row's text via the configured provider. */
  async embedOneRow(row: ClaimedEmbeddingRow): Promise<EmbeddingWorkResult> {
    const rvRows = await this.storage.query<EmbeddableRecordRow>(
      `SELECT record_kind, namespace, logical_id, title, summary, content, payload, tags
         FROM record_versions
        WHERE record_id = $1 AND logical_id = $2 AND namespace = $3`,
      [row.recordId, row.logicalId, row.namespace],
    );
    const rv = rvRows[0];
    if (!rv) {
      throw new Error(`record_versions row missing for claimed record_id=${row.recordId}`);
    }
    const text = buildEmbeddingTextForWorker(rv);
    const info = await this.embeddings.modelInfo();
    return { result: await this.embeddings.embed({ model: info.model, input: text }), text };
  }

  /** Embed a pre-built text (test-friendly shortcut). */
  async embedText(text: string): Promise<EmbeddingResult> {
    const info = await this.embeddings.modelInfo();
    const req: EmbeddingRequest = { model: info.model, input: text };
    return this.embeddings.embed(req);
  }

  /** Read the model info (test-friendly shortcut). */
  async modelInfo(): Promise<EmbeddingModelInfo> {
    return this.embeddings.modelInfo();
  }
}

/**
 * Worker-local embedding-text builder. Byte-equivalent to
 * `RecordService.buildEmbeddingText` (P5A-03, lines 488–515). The
 * duplication is deliberate because the RecordService version is
 * `private`; consolidating into a shared private helper is a future
 * cleanup step (NOT P5A-05's scope). See commands.md §"Embedding text
 * builder".
 *
 * The first two sections are `namespace:` and `logical_id:` so the
 * integration test's mock `EmbeddingProvider` can match per-row
 * behavior from the embedding input without test-only hooks.
 */
export function buildEmbeddingTextForWorker(record: EmbeddableRecordRow): string {
  const sections: string[] = [];
  sections.push(`namespace: ${record.namespace}`);
  sections.push(`logical_id: ${record.logical_id}`);
  if (typeof record.title === 'string' && record.title.trim() !== '') {
    sections.push(`Title: ${record.title}`);
  }
  if (typeof record.summary === 'string' && record.summary.trim() !== '') {
    sections.push(`Summary: ${record.summary}`);
  }
  if (typeof record.content === 'string' && record.content.trim() !== '') {
    sections.push(`Content: ${record.content}`);
  }
  if (
    record.payload !== null
    && record.payload !== undefined
    && typeof record.payload === 'object'
    && !Array.isArray(record.payload)
    && Object.keys(record.payload as Record<string, unknown>).length > 0
  ) {
    sections.push(`Payload: ${JSON.stringify(record.payload)}`);
  }
  if (Array.isArray(record.tags) && record.tags.length > 0) {
    sections.push(`Tags: ${record.tags.join(',')}`);
  }
  const joined = sections.join('\n');
  return joined.length > MAX_EMBEDDING_TEXT_LENGTH
    ? joined.slice(0, MAX_EMBEDDING_TEXT_LENGTH)
    : joined;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
