import type { StorageProvider } from '../contracts/StorageProvider.js';
import type { TemporalConsistency, TemporalQueryScope, TemporalWatermark } from './contracts.js';

export interface TemporalQueryRow { readonly segmentId: string; readonly revisionId: string; readonly canonicalRelationshipId: string; readonly logicalRelationshipId: string; readonly predecessorRelationshipId?: string; readonly inheritedFromSegmentId?: string; readonly predicate: string; readonly state: string; readonly supportStatus: string; readonly sourceRecordId: string; readonly targetRecordId: string; readonly policyDigest: string; readonly effectivePolicyDigest: string; readonly validTimeKind: 'known' | 'unknown'; readonly validTimeReason?: string; readonly validTimeProvenance?: string; readonly ownerAvailability?: { readonly state: 'unavailable' | 'version-mismatch'; readonly moduleId: string; readonly expectedModuleVersion: string; readonly actualModuleVersion: string; }; }
export interface TemporalQueryCursor { readonly segmentId: string; readonly revisionOrdinal: number; readonly revisionId: string; readonly scope: { readonly validAt: string | null; readonly recordedAt: string; readonly consistency: TemporalConsistency; readonly includeIndeterminate: boolean; }; }
export interface TemporalProjectionLag {
  readonly reason: 'projection-read-model-unavailable' | 'projection-watermark-missing' | 'projection-watermark-failed' | 'projection-watermark-lagging';
  readonly expected: TemporalWatermark;
  readonly actual?: TemporalWatermark;
}
export interface TemporalQueryReceipt {
  readonly validAt?: string;
  readonly recordedAt: string;
  readonly declaredConsistency: TemporalConsistency;
  readonly actualConsistency: TemporalConsistency;
  readonly sourceWatermark: TemporalWatermark;
  readonly projectionLag?: TemporalProjectionLag;
}
export interface TemporalQueryResult {
  readonly matches: readonly TemporalQueryRow[];
  readonly indeterminate: readonly TemporalQueryRow[];
  readonly sourceSequence: string;
  readonly nextCursor?: string;
  readonly receipt: TemporalQueryReceipt;
}

const toError = (message: string): Error => new Error(`TEMPORAL_SCOPE_INVALID:${message}`);

const parseCursor = (cursor: string): TemporalQueryCursor => {
  try {
    const parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as Partial<TemporalQueryCursor>;
    if (!parsed || typeof parsed !== 'object') throw new Error('shape');
    if (typeof parsed.segmentId !== 'string' || !parsed.segmentId.trim()) throw new Error('segmentId');
    if (typeof parsed.revisionOrdinal !== 'number' || !Number.isInteger(parsed.revisionOrdinal) || parsed.revisionOrdinal < 1) throw new Error('revisionOrdinal');
    if (typeof parsed.revisionId !== 'string' || !parsed.revisionId.trim()) throw new Error('revisionId');
    const scope = parsed.scope;
    if (!scope || typeof scope !== 'object' || Array.isArray(scope)) throw new Error('scope');
    const queryScope = scope as Partial<TemporalQueryCursor['scope']>;
    if (queryScope.validAt !== null && (typeof queryScope.validAt !== 'string' || !queryScope.validAt.trim())) throw new Error('scope.validAt');
    if (typeof queryScope.recordedAt !== 'string' || !queryScope.recordedAt.trim()) throw new Error('scope.recordedAt');
    if (queryScope.consistency !== 'canonical' && queryScope.consistency !== 'projection') throw new Error('scope.consistency');
    if (typeof queryScope.includeIndeterminate !== 'boolean') throw new Error('scope.includeIndeterminate');
    return { segmentId: parsed.segmentId, revisionOrdinal: parsed.revisionOrdinal, revisionId: parsed.revisionId, scope: { validAt: queryScope.validAt, recordedAt: queryScope.recordedAt, consistency: queryScope.consistency, includeIndeterminate: queryScope.includeIndeterminate } };
  } catch {
    throw toError('cursor must be a valid temporal query cursor token.');
  }
};

const encodeCursor = (cursor: TemporalQueryCursor): string => Buffer.from(JSON.stringify(cursor), 'utf8').toString('base64url');

const numericSequence = (value: string): bigint => {
  if (!/^(?:0|[1-9][0-9]*)$/.test(value)) throw toError('sourceSequence must be a non-negative decimal string.');
  return BigInt(value);
};

/** Canonical-only bounded reader; public routing is introduced by P3-16. */
export class TemporalQueryService {
  constructor(private readonly storage: Pick<StorageProvider, 'query'>) {}
  async list(namespace: string, scope: TemporalQueryScope = {}, limit = 100, cursor?: string): Promise<TemporalQueryResult> {
    const scopedNamespace = namespace.trim();
    if (!scopedNamespace) throw new Error('TEMPORAL_SCOPE_INVALID');
    if (!Number.isInteger(limit) || limit < 1 || limit > 1000) throw new Error('TEMPORAL_SCOPE_INVALID');
    if (scope.recordedAt !== undefined && scope.validAt === undefined) throw new Error('TEMPORAL_SCOPE_INVALID');
    if (scope.consistency !== undefined && scope.consistency !== 'canonical' && scope.consistency !== 'projection') throw new Error('TEMPORAL_SCOPE_INVALID');
    if (scope.includeIndeterminate !== undefined && typeof scope.includeIndeterminate !== 'boolean') throw new Error('TEMPORAL_SCOPE_INVALID');
    if (scope.expectedWatermark && scope.expectedWatermark.namespace !== scopedNamespace) throw new Error('TEMPORAL_SCOPE_INVALID');

    const parsedCursor = cursor === undefined ? undefined : parseCursor(cursor);
    const declaredConsistency: TemporalConsistency = scope.consistency ?? 'canonical';
    const recordedAt = scope.recordedAt ?? parsedCursor?.scope.recordedAt ?? new Date().toISOString();
    const validAt = scope.validAt ?? parsedCursor?.scope.validAt ?? null;
    const resolvedScope = { validAt, recordedAt, consistency: declaredConsistency, includeIndeterminate: scope.includeIndeterminate === true };
    if (parsedCursor && (parsedCursor.scope.validAt !== resolvedScope.validAt || parsedCursor.scope.recordedAt !== resolvedScope.recordedAt || parsedCursor.scope.consistency !== resolvedScope.consistency || parsedCursor.scope.includeIndeterminate !== resolvedScope.includeIndeterminate)) {
      throw toError('cursor must be reused with the same valid-time cut, recorded-time cut, consistency, and indeterminate mode.');
    }

    if (scope.expectedWatermark) numericSequence(scope.expectedWatermark.sourceSequence);

    const canonicalRows = await this.storage.query<{ source_sequence: string }>('SELECT COALESCE(MAX(source_sequence), 0)::text AS source_sequence FROM relationship_lifecycle_events WHERE namespace = $1', [scopedNamespace]);
    const sourceSequence = canonicalRows[0]?.source_sequence ?? '0';
    numericSequence(sourceSequence);

    const rows = await this.storage.query<TemporalQueryRow & { revisionOrdinal: number }>(
      `SELECT
        s.segment_id AS "segmentId",
        r.revision_id AS "revisionId",
         s.canonical_relationship_id AS "canonicalRelationshipId",
         relationship.logical_relationship_id AS "logicalRelationshipId",
         relationship.predecessor_relationship_id AS "predecessorRelationshipId",
         s.inherited_from_segment_id AS "inheritedFromSegmentId",
        r.revision_ordinal AS "revisionOrdinal",
        s.predicate,
        r.state AS "state",
        r.support_status AS "supportStatus",
        s.source_record_id AS "sourceRecordId",
        s.target_record_id AS "targetRecordId",
        s.policy_digest AS "policyDigest",
        s.policy_json->>'effectivePolicyDigest' AS "effectivePolicyDigest",
        r.valid_time_kind AS "validTimeKind",
        r.valid_time_reason AS "validTimeReason",
        r.valid_time_provenance AS "validTimeProvenance",
        CASE WHEN installation.module_id IS NOT NULL AND installation.status <> 'active' THEN 'unavailable'
             WHEN installation.module_id IS NOT NULL AND installation.module_version <> definition.payload->>'ownerModuleVersion' THEN 'version-mismatch'
        END AS "ownerAvailabilityState",
        relationship.module_id AS "ownerModuleId",
        definition.payload->>'ownerModuleVersion' AS "expectedModuleVersion",
        installation.module_version AS "actualModuleVersion"
      FROM temporal_relationship_segments s
      JOIN temporal_relationship_revisions r ON r.segment_id = s.segment_id
      LEFT JOIN relationships relationship ON relationship.relationship_id = s.canonical_relationship_id AND relationship.namespace = s.namespace
      LEFT JOIN record_versions definition ON definition.record_id = s.definition_record_id
      LEFT JOIN installed_modules installation ON installation.namespace = s.namespace AND installation.module_id = relationship.module_id
      WHERE s.namespace = $1
        AND r.tx_from <= $2
        AND (r.tx_to IS NULL OR r.tx_to > $2)
        AND ($3::timestamptz IS NULL OR (r.valid_time_kind = 'known' AND r.valid_from <= $3 AND (r.valid_to IS NULL OR r.valid_to > $3)))
        AND (
          $4::text IS NULL
          OR s.segment_id > $4
          OR (s.segment_id = $4 AND r.revision_ordinal > $5)
          OR (s.segment_id = $4 AND r.revision_ordinal = $5 AND r.revision_id > $6)
        )
      ORDER BY s.segment_id, r.revision_ordinal, r.revision_id
      LIMIT $7`,
      [scopedNamespace, recordedAt, validAt, parsedCursor?.segmentId ?? null, parsedCursor?.revisionOrdinal ?? null, parsedCursor?.revisionId ?? null, limit + 1],
    );

    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const nextCursor = hasMore
      ? encodeCursor({ segmentId: page[page.length - 1]!.segmentId, revisionOrdinal: page[page.length - 1]!.revisionOrdinal, revisionId: page[page.length - 1]!.revisionId, scope: resolvedScope })
      : undefined;

    const indeterminate = validAt && scope.includeIndeterminate
      ? await this.storage.query<TemporalQueryRow>(
        `SELECT
          s.segment_id AS "segmentId",
          r.revision_id AS "revisionId",
          s.canonical_relationship_id AS "canonicalRelationshipId",
          relationship.logical_relationship_id AS "logicalRelationshipId",
          relationship.predecessor_relationship_id AS "predecessorRelationshipId",
          s.inherited_from_segment_id AS "inheritedFromSegmentId",
          s.predicate,
          r.state AS "state",
          r.support_status AS "supportStatus",
          s.source_record_id AS "sourceRecordId",
          s.target_record_id AS "targetRecordId",
          s.policy_digest AS "policyDigest",
          s.policy_json->>'effectivePolicyDigest' AS "effectivePolicyDigest",
          r.valid_time_kind AS "validTimeKind",
          r.valid_time_reason AS "validTimeReason",
          r.valid_time_provenance AS "validTimeProvenance",
          CASE WHEN installation.module_id IS NOT NULL AND installation.status <> 'active' THEN 'unavailable'
               WHEN installation.module_id IS NOT NULL AND installation.module_version <> definition.payload->>'ownerModuleVersion' THEN 'version-mismatch'
          END AS "ownerAvailabilityState",
          relationship.module_id AS "ownerModuleId",
          definition.payload->>'ownerModuleVersion' AS "expectedModuleVersion",
          installation.module_version AS "actualModuleVersion"
        FROM temporal_relationship_segments s
        JOIN temporal_relationship_revisions r ON r.segment_id = s.segment_id
        LEFT JOIN relationships relationship ON relationship.relationship_id = s.canonical_relationship_id AND relationship.namespace = s.namespace
        LEFT JOIN record_versions definition ON definition.record_id = s.definition_record_id
        LEFT JOIN installed_modules installation ON installation.namespace = s.namespace AND installation.module_id = relationship.module_id
        WHERE s.namespace = $1
          AND r.tx_from <= $2
          AND (r.tx_to IS NULL OR r.tx_to > $2)
          AND r.valid_time_kind = 'unknown'
        ORDER BY s.segment_id, r.revision_ordinal, r.revision_id
        LIMIT $3`,
        [scopedNamespace, recordedAt, limit],
      )
      : [];

    const sourceWatermark: TemporalWatermark = { namespace: scopedNamespace, sourceSequence };
    let actualConsistency: TemporalConsistency = 'canonical';
    let projectionLag: TemporalProjectionLag | undefined;

    if (declaredConsistency === 'projection') {
      const expected = scope.expectedWatermark ?? sourceWatermark;
      const expectedSequence = numericSequence(expected.sourceSequence);
      const rows = await this.storage.query<{ source_sequence: string; status: string }>(
        `SELECT source_sequence::text AS source_sequence, status
         FROM projection_watermarks
         WHERE namespace = $1 AND projection_name = 'temporal-read-model'
         ORDER BY updated_at DESC
         LIMIT 1`,
        [scopedNamespace],
      );
      const projection = rows[0];
      if (!projection) {
        projectionLag = { reason: 'projection-watermark-missing', expected };
      } else {
        const projectionWatermark: TemporalWatermark = { namespace: scopedNamespace, sourceSequence: projection.source_sequence };
        const projectionSequence = numericSequence(projection.source_sequence);
        if (projection.status === 'failed') {
          projectionLag = { reason: 'projection-watermark-failed', expected, actual: projectionWatermark };
        } else if (projectionSequence < expectedSequence) {
          projectionLag = { reason: 'projection-watermark-lagging', expected, actual: projectionWatermark };
        } else {
          projectionLag = { reason: 'projection-read-model-unavailable', expected, actual: projectionWatermark };
        }
      }
      actualConsistency = 'canonical';
    }

    return {
      matches: page.map(toQueryRow),
      indeterminate: indeterminate.map(toQueryRow),
      sourceSequence,
      ...(nextCursor ? { nextCursor } : {}),
      receipt: {
        ...(resolvedScope.validAt ? { validAt: resolvedScope.validAt } : {}),
        recordedAt,
        declaredConsistency,
        actualConsistency,
        sourceWatermark,
        ...(projectionLag ? { projectionLag } : {}),
      },
    };
  }
}
function toQueryRow({ revisionOrdinal: _unused, ownerAvailabilityState, ownerModuleId, expectedModuleVersion, actualModuleVersion, ...row }: TemporalQueryRow & { readonly revisionOrdinal?: number; readonly ownerAvailabilityState?: 'unavailable' | 'version-mismatch' | null; readonly ownerModuleId?: string | null; readonly expectedModuleVersion?: string | null; readonly actualModuleVersion?: string | null }): TemporalQueryRow {
  return {
    ...row,
    ...(ownerAvailabilityState && ownerModuleId && expectedModuleVersion && actualModuleVersion ? { ownerAvailability: { state: ownerAvailabilityState, moduleId: ownerModuleId, expectedModuleVersion, actualModuleVersion } } : {}),
  };
}
