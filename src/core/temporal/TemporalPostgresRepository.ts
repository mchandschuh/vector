import { createHash } from 'node:crypto';
import type { AssertionActor } from '../assertions/contracts.js';
import type { StorageProvider, StorageProviderTx } from '../contracts/StorageProvider.js';
import type { CarryPolicy } from '../relationships/relationshipDefinition.js';
import type { SupportStatus, TemporalState, ValidTime } from './values.js';

export interface TemporalSegmentWrite {
  readonly segmentId: string; readonly canonicalRelationshipId: string; readonly representation: 'direct' | 'asserted'; readonly assertionId?: string;
  readonly namespace: string; readonly predicate: string; readonly category: 'logical' | 'evidentiary' | 'lineage';
  readonly sourceRecordId: string; readonly targetRecordId: string; readonly definitionRecordId: string;
  readonly policy: { readonly carryPolicy: CarryPolicy; readonly dependencySelectors?: { readonly source?: readonly string[]; readonly target?: readonly string[]; } };
  readonly policyDigest: string; readonly inheritedFromSegmentId?: string; readonly supersedesSegmentId?: string;
}
export interface TemporalRevisionWrite {
  readonly revisionId: string; readonly segmentId: string; readonly ordinal: number; readonly state: TemporalState; readonly supportStatus: SupportStatus;
  readonly validTime: ValidTime; readonly txFrom: string; readonly actor: AssertionActor; readonly correctedFromRevisionId?: string;
}
export interface TemporalSegmentSupersession {
  readonly segmentId: string;
  readonly txTo: string;
}
export interface RecordTemporalRevisionWrite {
  readonly recordId: string;
  readonly revisionOrdinal: number;
  readonly validTime: ValidTime;
  readonly txFrom: string;
  readonly correctedFromRevisionOrdinal?: number;
}
export interface LifecycleEventWrite { readonly eventId: string; readonly namespace: string; readonly segmentId: string; readonly revisionId?: string; readonly kind: 'close' | 'supersede' | 'correct' | 'dispute' | 'transition'; readonly actor: AssertionActor; readonly createdAt: string; readonly correlationId?: string; readonly receipt?: Record<string, unknown>; }
export interface TemporalCorrectionWrite extends Omit<TemporalRevisionWrite, 'ordinal' | 'correctedFromRevisionId'> { readonly namespace: string; readonly expectedRevisionId: string; readonly eventId: string; readonly kind: 'correct' | 'close' | 'supersede' | 'dispute'; readonly createdAt: string; readonly correlationId?: string; }

/** Core-only canonical persistence adapter. Lifecycle orchestration is introduced by P3-06. */
export class TemporalPostgresRepository {
  constructor(private readonly storage: Pick<StorageProvider, 'withTransaction'>) {}
  async createSegment(input: TemporalSegmentWrite): Promise<void> { await this.storage.withTransaction((tx) => this.createSegmentInTransaction(tx, input)); }
  async createSegmentInTransaction(tx: StorageProviderTx, input: TemporalSegmentWrite): Promise<void> {
    if (policyDigest(input.policy) !== input.policyDigest) throw new Error('TEMPORAL_POLICY_PROVENANCE_INVALID');
    await tx.execute(`INSERT INTO temporal_relationship_segments (segment_id, canonical_relationship_id, representation, assertion_id, namespace, predicate, category, source_record_id, target_record_id, definition_record_id, policy_json, policy_digest, inherited_from_segment_id, supersedes_segment_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,$13,$14)`, [input.segmentId, input.canonicalRelationshipId, input.representation, input.assertionId ?? null, input.namespace, input.predicate, input.category, input.sourceRecordId, input.targetRecordId, input.definitionRecordId, canonicalJson(input.policy), input.policyDigest, input.inheritedFromSegmentId ?? null, input.supersedesSegmentId ?? null]);
  }
  async appendRevisionInTransaction(tx: StorageProviderTx, input: TemporalRevisionWrite): Promise<void> {
    const valid = validFields(input.validTime);
    await tx.execute(`INSERT INTO temporal_relationship_revisions (revision_id, segment_id, revision_ordinal, state, support_status, valid_time_kind, valid_from, valid_to, valid_time_reason, valid_time_provenance, tx_from, corrected_from_revision_id, lifecycle_actor) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb)`, [input.revisionId, input.segmentId, input.ordinal, input.state, input.supportStatus, valid.kind, valid.from, valid.to, valid.reason, valid.provenance, input.txFrom, input.correctedFromRevisionId ?? null, canonicalJson(input.actor)]);
  }
  /** Closes only the current recorded-time predecessor revision before its carried successor is appended. */
  async closeEffectiveRevisionInTransaction(tx: StorageProviderTx, input: TemporalSegmentSupersession): Promise<void> {
    const closed = await tx.execute('UPDATE temporal_relationship_revisions SET tx_to = $1 WHERE segment_id = $2 AND tx_to IS NULL', [input.txTo, input.segmentId]);
    if (closed !== 1) throw new Error(`TEMPORAL_PREDECESSOR_REVISION_INVALID:${input.segmentId}`);
  }
  async appendRecordTemporalRevisionInTransaction(tx: StorageProviderTx, input: RecordTemporalRevisionWrite): Promise<void> {
    const valid = validFields(input.validTime);
    await tx.execute(`INSERT INTO record_version_temporal_revisions (record_id, revision_ordinal, valid_time_kind, valid_from, valid_to, valid_time_reason, valid_time_provenance, tx_from, tx_to, corrected_from_revision_ordinal) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`, [input.recordId, input.revisionOrdinal, valid.kind, valid.from, valid.to, valid.reason, valid.provenance, input.txFrom, null, input.correctedFromRevisionOrdinal ?? null]);
  }
  /** Closes one effective revision by ID, then appends an immutable correction/replacement. */
  async correctInTransaction(tx: StorageProviderTx, input: TemporalCorrectionWrite): Promise<void> {
    await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`temporal-correction:${input.segmentId}`]);
    const closed = await tx.execute('UPDATE temporal_relationship_revisions SET tx_to = $1 WHERE revision_id = $2 AND segment_id = $3 AND tx_to IS NULL', [input.txFrom, input.expectedRevisionId, input.segmentId]);
    if (closed !== 1) throw new Error('TEMPORAL_STALE_REVISION');
    const rows = await tx.query<{ next_ordinal: number }>('SELECT COALESCE(MAX(revision_ordinal), 0) + 1 AS next_ordinal FROM temporal_relationship_revisions WHERE segment_id = $1', [input.segmentId]);
    await this.appendRevisionInTransaction(tx, { revisionId: input.revisionId, segmentId: input.segmentId, ordinal: Number(rows[0]?.next_ordinal ?? 1), state: input.state, supportStatus: input.supportStatus, validTime: input.validTime, txFrom: input.txFrom, actor: input.actor, correctedFromRevisionId: input.kind === 'correct' ? input.expectedRevisionId : undefined });
    await this.appendEventInTransaction(tx, { eventId: input.eventId, namespace: input.namespace, segmentId: input.segmentId, revisionId: input.revisionId, kind: input.kind, actor: input.actor, createdAt: input.createdAt, correlationId: input.correlationId, receipt: { expectedRevisionId: input.expectedRevisionId } });
  }
  async appendEventInTransaction(tx: StorageProviderTx, input: LifecycleEventWrite): Promise<string> {
    await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`temporal-source-sequence:${input.namespace}`]);
    const rows = await tx.query<{ source_sequence: string }>('SELECT COALESCE(MAX(source_sequence), 0) + 1 AS source_sequence FROM relationship_lifecycle_events WHERE namespace = $1', [input.namespace]);
    const sourceSequence = String(rows[0]?.source_sequence ?? '1');
    await tx.execute(`INSERT INTO relationship_lifecycle_events (event_id, namespace, source_sequence, segment_id, revision_id, event_kind, actor, correlation_id, receipt, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9::jsonb,$10)`, [input.eventId, input.namespace, sourceSequence, input.segmentId, input.revisionId ?? null, input.kind, canonicalJson(input.actor), input.correlationId ?? null, canonicalJson(input.receipt ?? {}), input.createdAt]);
    return sourceSequence;
  }
}
function validFields(value: ValidTime): { kind: 'known' | 'unknown'; from: string | null; to: string | null; reason: string | null; provenance: string | null } { return 'kind' in value ? { kind: 'unknown', from: null, to: null, reason: value.reason, provenance: value.provenance } : { kind: 'known', from: value.from, to: value.to ?? null, reason: null, provenance: null }; }
export function policyDigest(policy: TemporalSegmentWrite['policy']): string { return `sha256:${createHash('sha256').update(canonicalJson(policy)).digest('hex')}`; }
function canonicalJson(value: unknown): string { if (value === null || typeof value === 'boolean' || typeof value === 'string' || typeof value === 'number') return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`; if (typeof value === 'object') return `{${Object.entries(value as Record<string, unknown>).filter(([, item]) => item !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(',')}}`; throw new Error('Temporal policy must be JSON-compatible.'); }