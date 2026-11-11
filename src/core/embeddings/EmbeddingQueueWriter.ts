/**
 * Generic embedding-queue enqueue helper.
 *
 * Single source of the P5-D1 "eligible record" gate
 * `record_kind ∈ {user, imported}`. P5A-04's
 * `RecordService.enqueueEmbeddingQueueRow` and P5A-08's JSONL
 * import reconciliation both call this function; the gate predicate
 * therefore lives in exactly one place, and a future change to the
 * eligible-kind set (e.g., a private never-embedded record class
 * per the long-term-planning note) is a one-file edit.
 *
 * Invariants preserved:
 * - **Gate byte-for-byte**: `if (params.recordKind !== 'user' &&
 *   params.recordKind !== 'imported') return;` matches P5A-04's
 *   negative-form filter at `src/core/storage/RecordService.ts:531`.
 * - **Canonical SQL**: `INSERT INTO embedding_queue (record_id,
 *   namespace, logical_id) VALUES ($1, $2, $3) ON CONFLICT (record_id)
 *   DO NOTHING` matches the P5A-02/P5A-04 canonical INSERT shape
 *   documented in `phases/05/persistence.md`. The FK
 *   `embedding_queue.record_id → record_versions(record_id) ON
 *   DELETE CASCADE` is satisfied because callers pass the same `tx`
 *   that wrote the matching `record_versions` row.
 * - **Idempotency**: `ON CONFLICT (record_id) DO NOTHING` makes the
 *   INSERT safe to repeat (P5-D5 / P5A-02 invariant). Calling this
 *   helper multiple times for the same `recordId` never raises.
 * - **No persistence outside the queue**: this helper does NOT write
 *   to `record_versions`; the worker (P5A-05) and the inline
 *   `EmbeddingWorker` owns provider outcomes after the queue row commits.
 */

import type { StorageProviderTx } from '../contracts/StorageProvider.js';

export interface EmbeddingQueueEnqueueParams {
  readonly recordId: string;
  readonly namespace: string;
  readonly logicalId: string;
  /**
   * Canonical record kind. Accepted values: `'user' | 'system' |
   * 'internal' | 'imported'`. Values other than `'user'` and
   * `'imported'` cause this helper to be a no-op (the P5-D1 gate).
   */
  readonly recordKind: string;
}

/**
 * Insert a queue row for a newly committed record version when (and
 * only when) the record is eligible per P5-D1.
 *
 * @param tx - The same storage transaction that wrote the matching
 *   `record_versions` row, so the FK is satisfied within the same
 *   commit.
 * @param params - The record identity and kind. `recordKind` must be
 *   one of `'user' | 'system' | 'internal' | 'imported'`; other
 *   values are treated as non-eligible (no-op) defensively, matching
 *   the P5-D1 strict reading (`system`/`internal` exempt).
 */
export async function enqueueEligibleEmbeddingQueueRow(
  tx: StorageProviderTx,
  params: EmbeddingQueueEnqueueParams,
): Promise<void> {
  // P5-D1 gate: only user/imported versions are durably queued;
  // system and internal records are exempt. The negative form keeps
  // the helper the single source of truth (P5A-04's
  // `enqueueEmbeddingQueueRow` body becomes a one-line forward to
  // this function; P5A-08's `JsonlTransferService` calls this
  // function directly).
  if (params.recordKind !== 'user' && params.recordKind !== 'imported') return;
  await tx.execute(
    `INSERT INTO embedding_queue (record_id, namespace, logical_id)
     VALUES ($1, $2, $3)
     ON CONFLICT (record_id) DO NOTHING`,
    [params.recordId, params.namespace, params.logicalId],
  );
}
