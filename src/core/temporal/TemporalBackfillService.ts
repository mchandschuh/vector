import type { StorageProvider, StorageProviderTx } from '../contracts/StorageProvider.js';
import { policyDigest, TemporalPostgresRepository } from './TemporalPostgresRepository.js';
import type { ValidTime } from './values.js';
import { temporalInterval } from './values.js';

type Candidate = {
  source_kind: 'direct' | 'asserted'; source_id: string; namespace: string; predicate: string;
  category: 'logical' | 'evidentiary' | 'lineage'; source_record_id: string | null; target_record_id: string | null;
  definition_record_id: string | null; assertion_id: string | null; created_at: string;
  policy: { carryPolicy?: string } | null; metadata: Record<string, unknown> | null;
};

type ValidTimeParse = { ok: true; value: ValidTime } | { ok: false; reason: 'legacy-invalid-valid-time' };

const UNKNOWN_VALID_TIME: ValidTime = { kind: 'unknown', reason: 'legacy-no-valid-time', provenance: 'backfill' };

/** Core-only honest migration adapter. It never resolves an endpoint or policy from a current pointer/default. */
export class TemporalBackfillService {
  private readonly temporal: TemporalPostgresRepository;
  constructor(private readonly storage: Pick<StorageProvider, 'withTransaction'>) { this.temporal = new TemporalPostgresRepository(storage); }

  async backfillNamespace(namespace: string): Promise<{ created: number; repairs: number }> { return this.storage.withTransaction(async (tx) => {
    const rows = await tx.query<Candidate>(`SELECT 'direct' AS source_kind, r.relationship_id AS source_id, r.namespace, r.relationship_type AS predicate, r.category, r.from_record_id AS source_record_id, r.to_record_id AS target_record_id, r.definition_record_id, NULL::text AS assertion_id, r.created_at, ard.policy, r.metadata
      FROM relationships r LEFT JOIN active_relationship_definitions ard ON ard.namespace = r.namespace AND ard.definition_record_id = r.definition_record_id
      WHERE r.namespace = $1 AND NOT EXISTS (SELECT 1 FROM temporal_relationship_segments s WHERE s.representation = 'direct' AND s.canonical_relationship_id = r.relationship_id)
      UNION ALL SELECT 'asserted', a.assertion_id, a.namespace, a.predicate, a.category, a.source_record_id, a.target_record_id, a.definition_record_id, a.assertion_id, a.created_at, ard.policy, a.metadata
      FROM relationship_assertions a LEFT JOIN active_relationship_definitions ard ON ard.namespace = a.namespace AND ard.definition_record_id = a.definition_record_id
      WHERE a.namespace = $1 AND NOT EXISTS (SELECT 1 FROM temporal_relationship_segments s WHERE s.representation = 'asserted' AND s.canonical_relationship_id = a.assertion_id)`, [namespace]);
    let created = 0; let repairs = 0;
    for (const row of rows) {
      if (!row.source_record_id || !row.target_record_id || !row.definition_record_id || !row.policy || typeof row.policy.carryPolicy !== 'string') {
        await this.repair(tx, row, !row.source_record_id || !row.target_record_id ? 'legacy-unresolved-endpoint' : 'legacy-indeterminate-policy'); repairs++; continue;
      }
      const validTime = this.parseValidTime(row);
      if (!validTime.ok) { await this.repair(tx, row, validTime.reason); repairs++; continue; }
      const policy = { carryPolicy: row.policy.carryPolicy as 'always' | 'untilInvalidated' | 'revalidate' | 'recompute' | 'never' };
      const segmentId = `backfill_${row.source_kind}_${row.source_id}`; const revisionId = `backfill_revision_${row.source_kind}_${row.source_id}`;
      await this.temporal.createSegmentInTransaction(tx, { segmentId, canonicalRelationshipId: row.source_id, representation: row.source_kind === 'direct' ? 'direct' : 'asserted', assertionId: row.assertion_id ?? undefined, namespace: row.namespace, predicate: row.predicate, category: row.category, sourceRecordId: row.source_record_id, targetRecordId: row.target_record_id, definitionRecordId: row.definition_record_id, policy, policyDigest: policyDigest(policy) });
      await this.temporal.appendRevisionInTransaction(tx, { revisionId, segmentId, ordinal: 1, state: 'active', supportStatus: 'direct', validTime: validTime.value, txFrom: new Date(row.created_at).toISOString(), actor: { kind: 'service', id: 'temporal-backfill' } });
      created++;
    }
    return { created, repairs };
  }); }

  private parseValidTime(row: Candidate): ValidTimeParse {
    const metadata = row.metadata;
    if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return { ok: true, value: UNKNOWN_VALID_TIME };
    const hint = (metadata as Record<string, unknown>).temporalBackfillValidTime;
    if (hint === undefined) return { ok: true, value: UNKNOWN_VALID_TIME };
    if (!hint || typeof hint !== 'object' || Array.isArray(hint)) return { ok: false, reason: 'legacy-invalid-valid-time' };
    const from = (hint as Record<string, unknown>).from;
    const to = (hint as Record<string, unknown>).to;
    if (typeof from !== 'string') return { ok: false, reason: 'legacy-invalid-valid-time' };
    if (to !== undefined && typeof to !== 'string') return { ok: false, reason: 'legacy-invalid-valid-time' };
    try {
      return { ok: true, value: temporalInterval(from, to) };
    } catch {
      return { ok: false, reason: 'legacy-invalid-valid-time' };
    }
  }

  private async repair(tx: StorageProviderTx, row: Candidate, reason: string): Promise<void> { await tx.execute("INSERT INTO temporal_backfill_repairs (repair_id,namespace,source_kind,source_id,reason_code,details) VALUES ($1,$2,$3,$4,$5,$6::jsonb) ON CONFLICT (source_kind,source_id) DO NOTHING", [`repair_${row.source_kind}_${row.source_id}`,row.namespace,row.source_kind,row.source_id,reason,JSON.stringify({ definitionRecordId: row.definition_record_id, sourceRecordId: row.source_record_id, targetRecordId: row.target_record_id })]); }
}
