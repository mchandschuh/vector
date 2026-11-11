/**
 * Embedding requeue helper (P5A-09).
 *
 * Generic core service that re-queues every eligible current
 * `record_versions` row for recalculation under the currently
 * configured embedding provider/model — i.e., the operator-facing
 * re-embed-everything path documented in
 * `phases/05/decisions.md#P5-D6` ("Changing the configured
 * embedding provider or model is treated as an intentionally
 * disruptive operator action: it re-queues every eligible record
 * for recalculation under the new provider/model.").
 *
 * Invariants preserved:
 * - **Eligible set definition** — the requeue SELECT is
 *   `WHERE is_current = true AND status = 'active' AND record_kind
 *   IN ('user','imported')` against `record_versions`. Superseded
 *   / deleted / draft rows (status NOT IN 'active') and non-current
 *   rows (is_current = false) are NOT selected — only the current
 *   version contributes to retrieval (P5-D1 lifecycle is
 *   per-version).
 * - **Gate predicate byte-for-byte** — the P5-D1
 *   `record_kind ∈ {user, imported}` gate is enforced by
 *   `enqueueEligibleEmbeddingQueueRow`
 *   (`src/core/embeddings/EmbeddingQueueWriter.ts`, P5A-08), which
 *   is called per-row. P5A-09 does NOT inline a second gate
 *   predicate; the gate lives in one place per the P5A-08
 *   invariant.
 * - **Canonical SQL reuse** — the queue-row insert is the
 *   P5A-02/P5A-04/P5A-08 canonical
 *   `INSERT INTO embedding_queue (record_id, namespace,
 *   logical_id) VALUES ($1,$2,$3) ON CONFLICT (record_id) DO
 *   NOTHING` shape (mirrored in `phases/05/persistence.md` and
 *   `phases/05/interfaces.md`).
 * - **Migration reset** — before an eligible completed vector is requeued, its
 *   durable vector/identity moves to P5B-10's prior-vector fields and the current
 *   vector is cleared. Search can use the prior value while the replacement is pending.
 *   the SELECT still counts them as eligible (the audit-visible
 *   contract is "every eligible record is selected", not "every eligible
 *   record is freshly inserted").
 * - **No claim locks** — the requeue tx holds no `FOR UPDATE` /
 *   `LISTEN/NOTIFY`; the worker's `FOR UPDATE SKIP LOCKED` claim
 *   path (P5-D5) does not contend with the bulk SELECT-and-insert
 *   pattern. Concurrent requeue invocations are serialized by
 *   PostgreSQL row locks on the underlying `record_versions`
 *   reads, but no application-level lock is needed.
 * - **One transaction per call** — the bulk SELECT and the
 *   per-row inserts run inside one `storage.withTransaction`, so a
 *   rolled-back tx leaves no partial queue state.
 *
 * Out of scope (per the P5A-09 step file's explicit non-goals):
 * - Dual-vector retention during the re-embed window (`P5B-10`).
 * - Re-queueing terminal `'failed'` rows as a separate operator
 *   action (`P5B-10`).
 * - Re-queueing non-current (superseded) versions — they do not
 *   contribute to retrieval under P5-D1.
 * - Changing `record_versions.embedding` column dimensionality
 *   (`001_init.sql` remains `vector(1536)`).
 */

import type { StorageProvider } from '../contracts/StorageProvider.js';
import { enqueueEligibleEmbeddingQueueRow } from './EmbeddingQueueWriter.js';

export interface EmbeddingRequeueOptions {
  readonly storage: StorageProvider;
}

export interface EmbeddingRequeueRunOptions {
  /** Empty / undefined → global scope (re-queue across every namespace). */
  readonly namespaces?: readonly string[];
}

export interface EmbeddingRequeueResult {
  /** The SELECT row count for the eligible set. */
  readonly eligible: number;
  /** The de-duplicated namespaces the requeue ran against
   *  (always the input namespaces; empty array when global). */
  readonly namespaces: readonly string[];
}

const EMPTY_NAMESPACES: readonly string[] = Object.freeze([]);

export class EmbeddingRequeue {
  private readonly storage: StorageProvider;

  constructor(opts: EmbeddingRequeueOptions) {
    this.storage = opts.storage;
  }

  /**
   * Re-queue every eligible current `record_versions` row inside one
   * transaction. See the file header for the invariants.
   *
   * The optional `namespaces` filter narrows the eligible set to
   * rows whose `namespace` is in the supplied list (de-duplicated,
   * empty strings dropped). When omitted / empty, the requeue runs
   * against every namespace (global scope), matching
   * P5A-05/P5A-07's `--namespace` semantics for the worker and
   * status commands.
   */
  async requeueAllEligible(
    opts: EmbeddingRequeueRunOptions = {},
  ): Promise<EmbeddingRequeueResult> {
    const namespaces = (opts.namespaces && opts.namespaces.length > 0)
      ? Array.from(new Set(opts.namespaces.filter((n) => typeof n === 'string' && n.trim() !== '')))
      : EMPTY_NAMESPACES;

    const eligible = await this.storage.withTransaction(async (tx) => {
      const selectSql = namespaces.length > 0
        ? `SELECT record_id, namespace, logical_id, record_kind
             FROM record_versions
            WHERE is_current = true
              AND status = 'active'
              AND record_kind IN ('user', 'imported')
              AND namespace = ANY($1::text[])`
        : `SELECT record_id, namespace, logical_id, record_kind
             FROM record_versions
            WHERE is_current = true
              AND status = 'active'
              AND record_kind IN ('user', 'imported')`;
      const selectParams = namespaces.length > 0 ? [namespaces] : [];
      const rows = await tx.query<{
        record_id: string;
        namespace: string;
        logical_id: string;
        record_kind: string;
      }>(selectSql, selectParams);
      for (const row of rows) {
        await tx.execute(
          `UPDATE record_versions
              SET prior_embedding = embedding,
                  prior_embedding_provider = embedding_provider,
                  prior_embedding_model = embedding_model,
                  prior_embedding_dimensions = embedding_dimensions,
                  prior_embedding_text_hash = embedding_text_hash,
                  prior_embedded_at = embedded_at,
                  embedding = NULL,
                  embedding_text = NULL,
                  embedding_text_hash = NULL,
                  embedding_provider = NULL,
                  embedding_model = NULL,
                  embedding_dimensions = NULL,
                  embedding_state = 'pending',
                  embedded_at = NULL
            WHERE record_id = $1 AND embedding IS NOT NULL`,
          [row.record_id],
        );
        await tx.execute(
          `UPDATE embedding_queue
              SET status = 'pending', attempt_count = 0, next_attempt_at = NOW(), last_error = NULL,
                  claimed_by = NULL, claimed_at = NULL, completed_at = NULL
            WHERE record_id = $1 AND status IN ('completed', 'failed')`,
          [row.record_id],
        );
        await enqueueEligibleEmbeddingQueueRow(tx, {
          recordId: row.record_id,
          namespace: row.namespace,
          logicalId: row.logical_id,
          recordKind: row.record_kind,
        });
      }
      return rows.length;
    });

    return { eligible, namespaces };
  }
}
