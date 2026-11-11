import type { StorageProviderTx } from '../contracts/StorageProvider.js';
import type { RelationshipCategory } from '../relationships/relationshipDefinition.js';
import type { CarryPolicy } from '../relationships/relationshipDefinition.js';
import type { IncidentRelationshipSegment } from './RelationshipTransitionManifest.js';

export interface LockedIncidentRelationshipSegment extends IncidentRelationshipSegment {
  readonly representation: 'direct' | 'asserted';
  readonly relationshipType: string;
  readonly category: RelationshipCategory;
  readonly sourceRecordId: string;
  readonly targetRecordId: string;
  readonly sourceLogicalId: string;
  readonly targetLogicalId: string;
  readonly definitionLogicalId: string;
  readonly definitionRecordId: string;
  readonly definitionSource: string;
  readonly moduleId: string;
  readonly moduleVersion: string;
  readonly relationshipMetadata: Readonly<Record<string, unknown>>;
  readonly policyJson: Readonly<Record<string, unknown>>;
  readonly policyDigest: string;
  readonly canonicalRelationshipId: string;
}

/** Reads and locks only canonical segment snapshots; it never resolves current definitions. */
export class TemporalIncidentSegmentRepository {
  async listForRecordVersionInTransaction(tx: StorageProviderTx, namespace: string, recordId: string): Promise<readonly LockedIncidentRelationshipSegment[]> {
    const rows = await tx.query<{
      relationship_id: string; logical_relationship_id: string; relationship_type: string; category: RelationshipCategory;
      from_logical_id: string | null; to_logical_id: string | null; definition_logical_id: string | null;
      definition_source: string | null; module_id: string | null; metadata: Record<string, unknown>;
      segment_id: string; representation: 'direct' | 'asserted'; canonical_relationship_id: string;
      source_record_id: string; target_record_id: string; definition_record_id: string;
      policy_json: { carryPolicy?: unknown; effectivePolicyDigest?: unknown } & Record<string, unknown>; policy_digest: string;
      definition_policy: { ownerModuleVersion?: unknown } | null;
    }>(`SELECT COALESCE(r.relationship_id, a.assertion_id) AS relationship_id,
               COALESCE(r.logical_relationship_id, a.assertion_id) AS logical_relationship_id,
               COALESCE(r.relationship_type, a.predicate) AS relationship_type,
               COALESCE(r.category, a.category) AS category,
               COALESCE(r.from_logical_id, a.source_logical_id) AS from_logical_id,
               COALESCE(r.to_logical_id, a.target_logical_id) AS to_logical_id,
               COALESCE(r.definition_logical_id, a.definition_logical_id) AS definition_logical_id,
               COALESCE(r.definition_source, 'namespace-exact') AS definition_source,
               COALESCE(r.module_id, a.owner_module_id) AS module_id,
               COALESCE(r.metadata, a.metadata) AS metadata,
               s.segment_id, s.representation, s.canonical_relationship_id, s.source_record_id, s.target_record_id,
               s.definition_record_id, s.policy_json, s.policy_digest, definition.payload AS definition_policy
        FROM temporal_relationship_segments s
        LEFT JOIN relationships r ON s.representation = 'direct' AND r.relationship_id = s.canonical_relationship_id
        LEFT JOIN relationship_assertions a ON s.representation = 'asserted' AND a.assertion_id = s.assertion_id
        JOIN record_versions definition ON definition.record_id = s.definition_record_id
        WHERE s.namespace = $1
          AND (s.source_record_id = $2 OR s.target_record_id = $2)
          AND EXISTS (
            SELECT 1 FROM temporal_relationship_revisions effective
            WHERE effective.segment_id = s.segment_id AND effective.tx_to IS NULL
          )
        ORDER BY COALESCE(r.logical_relationship_id, a.assertion_id), COALESCE(r.relationship_id, a.assertion_id), s.segment_id FOR UPDATE OF s`, [namespace, recordId]);
    return rows.map((row) => {
      const effectivePolicy = row.policy_json?.carryPolicy;
      if (!isCarryPolicy(effectivePolicy)) throw new Error(`TEMPORAL_INCIDENT_POLICY_INVALID:${row.segment_id}`);
      const effectivePolicyDigest = row.policy_json?.effectivePolicyDigest;
      if (typeof effectivePolicyDigest !== 'string' || !effectivePolicyDigest.startsWith('sha256:')) throw new Error(`TEMPORAL_INCIDENT_POLICY_INVALID:${row.segment_id}`);
      const moduleVersion = row.definition_policy?.ownerModuleVersion;
      if (!row.from_logical_id || !row.to_logical_id || !row.definition_logical_id || !row.definition_source || !row.module_id || typeof moduleVersion !== 'string' || !moduleVersion.trim()) throw new Error(`TEMPORAL_INCIDENT_POLICY_INVALID:${row.segment_id}`);
      return {
        logicalRelationshipId: row.logical_relationship_id,
        relationshipId: row.relationship_id,
        relationshipType: row.relationship_type,
        category: row.category,
        segmentId: row.segment_id,
        representation: row.representation,
        canonicalRelationshipId: row.canonical_relationship_id,
        sourceRecordId: row.source_record_id,
        targetRecordId: row.target_record_id,
        sourceLogicalId: row.from_logical_id,
        targetLogicalId: row.to_logical_id,
        definitionLogicalId: row.definition_logical_id,
        definitionRecordId: row.definition_record_id,
        definitionSource: row.definition_source,
        moduleId: row.module_id,
        moduleVersion,
        relationshipMetadata: row.metadata,
        policyJson: row.policy_json,
        policyDigest: row.policy_digest,
        effectivePolicy,
        effectivePolicyDigest,
      };
    });
  }
}

function isCarryPolicy(value: unknown): value is CarryPolicy { return value === 'always' || value === 'untilInvalidated' || value === 'revalidate' || value === 'recompute' || value === 'never'; }