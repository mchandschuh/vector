import type { StorageProvider, StorageProviderTx } from '../contracts/StorageProvider.js';
import type { ProjectionVerificationReport, TemporalWatermark } from './contracts.js';

const PROJECTION_DEFINITION_VERSION = 'temporal-current-v1';

interface ProjectionRow {
  readonly segment_id: string;
  readonly revision_id: string;
}

export interface TemporalProjectionRebuildReceipt {
  readonly namespace: string;
  readonly projectionName: string;
  readonly sourceWatermark: TemporalWatermark;
  readonly projectedSegmentIds: readonly string[];
  readonly idempotent: boolean;
}

/**
 * Rebuilds a disposable current projection from canonical temporal history.
 * This service never inserts, updates, or deletes canonical relationship facts.
 */
export class TemporalProjectionService {
  constructor(private readonly storage: Pick<StorageProvider, 'withTransaction'>) {}

  async rebuild(
    namespace: string,
    projectionName = 'temporal-read-model',
    throughWatermark?: string,
    updatedAt = new Date().toISOString(),
  ): Promise<TemporalProjectionRebuildReceipt> {
    return this.storage.withTransaction(async (tx) => {
      const scoped = requireText(namespace, 'namespace');
      const projection = requireText(projectionName, 'projectionName');
      await lock(tx, scoped, projection);
      const canonicalSequence = await canonicalWatermark(tx, scoped);
      const selectedSequence = selectWatermark(canonicalSequence, throughWatermark);
      const expected = await currentCanonicalRows(tx, scoped);

      const before = await tx.query<ProjectionRow>(
        `SELECT segment_id, revision_id
         FROM temporal_relationship_projection_rows
         WHERE namespace = $1 AND projection_name = $2
         ORDER BY segment_id`,
        [scoped, projection],
      );
      const idempotent = sameRows(before, expected);

      // Projection rows are derived state. Replacing them is deliberately isolated
      // from the canonical segment/revision/event tables above.
      await tx.execute(
        'DELETE FROM temporal_relationship_projection_rows WHERE namespace = $1 AND projection_name = $2',
        [scoped, projection],
      );
      for (const row of expected) {
        await tx.execute(
          `INSERT INTO temporal_relationship_projection_rows
             (namespace,projection_name,segment_id,revision_id,source_sequence,projection_definition_version,projected_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [scoped, projection, row.segment_id, row.revision_id, selectedSequence, PROJECTION_DEFINITION_VERSION, updatedAt],
        );
      }
      await tx.execute(
        `INSERT INTO projection_watermarks (namespace,projection_name,source_sequence,status,updated_at)
         VALUES ($1,$2,$3,'current',$4)
         ON CONFLICT (namespace,projection_name) DO UPDATE
           SET source_sequence = EXCLUDED.source_sequence, status = EXCLUDED.status, updated_at = EXCLUDED.updated_at`,
        [scoped, projection, selectedSequence, updatedAt],
      );
      await tx.execute(
        `UPDATE projection_work
         SET status = 'completed', completed_at = $3
         WHERE namespace = $1 AND work_kind = 'rebuild' AND status IN ('pending', 'running') AND source_sequence <= $2`,
        [scoped, selectedSequence, updatedAt],
      );
      return {
        namespace: scoped,
        projectionName: projection,
        sourceWatermark: { namespace: scoped, sourceSequence: selectedSequence },
        projectedSegmentIds: expected.map((row) => row.segment_id),
        idempotent,
      };
    });
  }

  async verify(
    namespace: string,
    projectionName = 'temporal-read-model',
    expectedWatermark?: string,
  ): Promise<ProjectionVerificationReport> {
    return this.storage.withTransaction(async (tx) => {
      const scoped = requireText(namespace, 'namespace');
      const projection = requireText(projectionName, 'projectionName');
      await lock(tx, scoped, projection);
      const canonicalSequence = await canonicalWatermark(tx, scoped);
      const selectedSequence = selectWatermark(canonicalSequence, expectedWatermark);
      const [expected, actual, watermarks] = await Promise.all([
        currentCanonicalRows(tx, scoped),
        tx.query<ProjectionRow>(
          `SELECT segment_id, revision_id
           FROM temporal_relationship_projection_rows
           WHERE namespace = $1 AND projection_name = $2
           ORDER BY segment_id`,
          [scoped, projection],
        ),
        tx.query<{ source_sequence: string }>(
          `SELECT source_sequence::text AS source_sequence
           FROM projection_watermarks
           WHERE namespace = $1 AND projection_name = $2`,
          [scoped, projection],
        ),
      ]);
      const expectedBySegment = new Map(expected.map((row) => [row.segment_id, row.revision_id]));
      const actualBySegment = new Map(actual.map((row) => [row.segment_id, row.revision_id]));
      const missingSegmentIds = [...expectedBySegment]
        .filter(([segmentId, revisionId]) => actualBySegment.get(segmentId) !== revisionId)
        .map(([segmentId]) => segmentId)
        .sort();
      const unexpectedSegmentIds = [...actualBySegment]
        .filter(([segmentId, revisionId]) => expectedBySegment.get(segmentId) !== revisionId)
        .map(([segmentId]) => segmentId)
        .sort();
      const projectionSequence = decimal(String(watermarks[0]?.source_sequence ?? '0'), 'projection source watermark');
      const consistent = sameSequence(projectionSequence, selectedSequence)
        && missingSegmentIds.length === 0
        && unexpectedSegmentIds.length === 0;
      return {
        namespace: scoped,
        ...(expectedWatermark === undefined ? {} : { requestedWatermark: { namespace: scoped, sourceSequence: selectedSequence } }),
        canonicalWatermark: { namespace: scoped, sourceSequence: selectedSequence },
        projectionWatermark: { namespace: scoped, sourceSequence: projectionSequence },
        consistent,
        missingSegmentIds,
        unexpectedSegmentIds,
        recovery: consistent
          ? 'Projection matches canonical history at the named source watermark.'
          : 'Run temporal projection rebuild; canonical temporal history remains the forensic source of truth.',
      };
    });
  }
}

async function lock(tx: StorageProviderTx, namespace: string, projectionName: string): Promise<void> {
  await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`temporal-projection:${namespace}:${projectionName}`]);
}

async function canonicalWatermark(tx: StorageProviderTx, namespace: string): Promise<string> {
  const rows = await tx.query<{ source_sequence: string }>(
    'SELECT COALESCE(MAX(source_sequence), 0)::text AS source_sequence FROM relationship_lifecycle_events WHERE namespace = $1',
    [namespace],
  );
  return decimal(String(rows[0]?.source_sequence ?? '0'), 'canonical source watermark');
}

async function currentCanonicalRows(tx: StorageProviderTx, namespace: string): Promise<ProjectionRow[]> {
  return tx.query<ProjectionRow>(
    `SELECT s.segment_id, r.revision_id
     FROM temporal_relationship_segments s
     JOIN temporal_relationship_revisions r ON r.segment_id = s.segment_id
     WHERE s.namespace = $1
       AND r.tx_to IS NULL
       AND r.valid_time_kind = 'known'
       AND r.state IN ('active', 'pending-revalidation', 'disputed')
     ORDER BY s.segment_id`,
    [namespace],
  );
}

function selectWatermark(canonical: string, requested: string | undefined): string {
  if (requested === undefined) return canonical;
  const value = decimal(requested, 'throughWatermark');
  if (BigInt(value) > BigInt(canonical)) {
    throw new Error('TEMPORAL_SCOPE_INVALID: requested projection watermark is ahead of canonical history.');
  }
  return value;
}

function decimal(value: string, label: string): string {
  if (!/^(?:0|[1-9][0-9]*)$/u.test(value)) {
    throw new Error(`TEMPORAL_SCOPE_INVALID: ${label} must be a non-negative decimal source sequence.`);
  }
  return value;
}

function sameSequence(left: string, right: string): boolean {
  return BigInt(left) === BigInt(right);
}

function requireText(value: string, label: string): string {
  const trimmed = value.trim();
  if (!trimmed) throw new Error(`TEMPORAL_SCOPE_INVALID: ${label} is required.`);
  return trimmed;
}

function sameRows(left: readonly ProjectionRow[], right: readonly ProjectionRow[]): boolean {
  return left.length === right.length
    && left.every((row, index) => row.segment_id === right[index]?.segment_id && row.revision_id === right[index]?.revision_id);
}