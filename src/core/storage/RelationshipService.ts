/**
 * Relationship Service
 *
 * Provides CRUD operations for relationships between records.
 * Relationships can be of type: logical, evidentiary, or lineage.
 */

import type { Clock } from '../contracts/Clock.js';
import type { IdGenerator } from '../contracts/IdGenerator.js';
import type { StorageProvider, StorageProviderTx } from '../contracts/StorageProvider.js';
import type { RelationshipCategory } from '../relationships/relationshipDefinition.js';
import type { GraphChangeJournalEmitter } from '../journal/GraphChangeJournal.js';

export { RELATIONSHIP_CATEGORIES } from '../relationships/relationshipDefinition.js';
export type { RelationshipCategory } from '../relationships/relationshipDefinition.js';

/**
 * Valid reference types.
 */
export const REF_TYPES = ['record', 'version'] as const;
export type RefType = (typeof REF_TYPES)[number];

/**
 * Input for creating a relationship.
 */
export interface RelationshipInput {
  category: RelationshipCategory;
  relationshipType: string;
  fromRefType: RefType;
  fromRefId: string;
  toRefType: RefType;
  toRefId: string;
  reason?: string;
  metadata?: Record<string, unknown>;
}

/**
 * Captured direct-edge provenance supplied by the governed relationship pipeline.
 * Policy resolution remains outside this generic persistence service.
 *
 * @internal
 */
export interface DirectRelationshipInput extends RelationshipInput {
  /** Stable conceptual identity; omitted only for newly authored relationships. */
  readonly logicalRelationshipId?: string;
  /** Immediate immutable predecessor; core-only carry/re-specify composition supplies it. */
  readonly predecessorRelationshipId?: string;
  readonly fromLogicalId: string;
  readonly toLogicalId: string;
  readonly fromRecordId: string;
  readonly toRecordId: string;
  readonly definitionLogicalId: string;
  readonly definitionRecordId: string;
  readonly definitionSource: string;
  readonly moduleId: string;
  readonly endpointResolution: 'resolved';
}

/**
 * A relationship as returned from the service.
 */
export interface Relationship {
  relationshipId: string;
  namespace: string;
  category: RelationshipCategory;
  relationshipType: string;
  fromRefType: RefType;
  fromRefId: string;
  toRefType: RefType;
  toRefId: string;
  systemManaged: boolean;
  reason?: string;
  metadata: Record<string, unknown>;
  createdAt: string;
  createdBy: string;
  fromLogicalId?: string;
  toLogicalId?: string;
  fromRecordId?: string;
  toRecordId?: string;
  definitionLogicalId?: string;
  definitionRecordId?: string;
  definitionSource?: string;
  moduleId?: string;
  logicalRelationshipId?: string;
  predecessorRelationshipId?: string;
  endpointResolution?: string;
  endpointVersions?: RelationshipEndpointVersions;
  /** Read-only reverse-navigation label from the active canonical policy; never persisted as a second edge. */
  readonly inverseRelationshipType?: string;
}

/** Read-time comparison of immutable captured endpoint versions to current records. */
export interface RelationshipEndpointVersions {
  readonly source: RelationshipEndpointVersion;
  readonly target: RelationshipEndpointVersion;
}

export interface RelationshipEndpointVersion {
  readonly logicalId?: string;
  readonly capturedRecordId?: string;
  readonly currentRecordId?: string;
  readonly status: 'current' | 'version-stale' | 'unresolved-legacy';
}

/**
 * Relationship Service
 *
 * Handles relationship CRUD operations.
 */
export class RelationshipService {
  constructor(
    private readonly storage: StorageProvider,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly journal?: GraphChangeJournalEmitter
  ) {}

  /**
   * Create a new relationship.
   */
  async create(input: RelationshipInput, namespace: string, createdBy: string = 'cli'): Promise<Relationship> {
    return this.storage.withTransaction((tx) => this.createInTransaction(tx, input, namespace, createdBy));
  }

  /**
   * Internal write seam for a core compound operation that already owns `tx`.
   * Never call a public service façade from this method or its caller.
   *
   * @internal
   */
  async createInTransaction(tx: StorageProviderTx, input: RelationshipInput, namespace: string, createdBy: string = 'cli'): Promise<Relationship> {
    const relationshipId = this.ids.generateRelationshipId();
    const logicalRelationshipId = this.ids.generateLogicalRelationshipId();
    const now = this.clock.now();

    await tx.execute(
      `INSERT INTO relationships (
        relationship_id, namespace, category, relationship_type,
        from_ref_type, from_ref_id, to_ref_type, to_ref_id,
        system_managed, reason, metadata, logical_relationship_id,
        created_at, created_by
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
      [
        relationshipId,
        namespace,
        input.category,
        input.relationshipType,
        input.fromRefType,
        input.fromRefId,
        input.toRefType,
        input.toRefId,
        false, // system_managed
        input.reason || null,
        input.metadata ? JSON.stringify(input.metadata) : '{}',
        logicalRelationshipId,
        now,
        createdBy,
      ]
    );
    if (this.journal && input.fromRefType === 'record' && input.toRefType === 'record') await this.journal.appendInTransaction(tx, { namespace, transactionId: `relationship-create:${relationshipId}`, kind: 'relationship-created', relationship: { relationshipId, predicate: input.relationshipType, from: { namespace, logicalId: input.fromRefId, recordId: input.fromRefId, version: 1 }, to: { namespace, logicalId: input.toRefId, recordId: input.toRefId, version: 1 } } });

    return {
      relationshipId,
      namespace,
      category: input.category,
      relationshipType: input.relationshipType,
      fromRefType: input.fromRefType,
      fromRefId: input.fromRefId,
      toRefType: input.toRefType,
      toRefId: input.toRefId,
      systemManaged: false,
      reason: input.reason,
      metadata: input.metadata || {},
      createdAt: now,
      createdBy,
      logicalRelationshipId,
    };
  }

  /**
   * Persist a governed direct edge with immutable endpoint and policy provenance.
   * The caller owns endpoint/policy resolution and the surrounding transaction.
   *
   * @internal
   */
  async createDirectInTransaction(
    tx: StorageProviderTx,
    input: DirectRelationshipInput,
    namespace: string,
    createdBy: string = 'cli',
  ): Promise<Relationship> {
    const relationshipId = this.ids.generateRelationshipId();
    const logicalRelationshipId = input.logicalRelationshipId ?? this.ids.generateLogicalRelationshipId();
    const now = this.clock.now();
    const metadata = { ...(input.metadata ?? {}), definitionLogicalId: input.definitionLogicalId, definitionRecordId: input.definitionRecordId };

    await tx.execute(
      `INSERT INTO relationships (
        relationship_id, namespace, category, relationship_type,
        from_ref_type, from_ref_id, to_ref_type, to_ref_id,
        system_managed, reason, metadata, created_at, created_by,
        from_logical_id, to_logical_id, from_record_id, to_record_id,
        definition_logical_id, definition_record_id, definition_source, module_id,
        endpoint_resolution, logical_relationship_id, predecessor_relationship_id
      ) VALUES ($1,$2,$3,$4,'record',$5,'record',$6,false,$7,$8,$9,$10,$5,$6,$11,$12,$13,$14,$15,$16,$17,$18,$19)`,
      [relationshipId, namespace, input.category, input.relationshipType, input.fromLogicalId,
        input.toLogicalId, input.reason ?? null, JSON.stringify(metadata), now, createdBy,
        input.fromRecordId, input.toRecordId, input.definitionLogicalId,
        input.definitionRecordId, input.definitionSource, input.moduleId, input.endpointResolution, logicalRelationshipId, input.predecessorRelationshipId ?? null],
    );
    if (this.journal) await this.journal.appendInTransaction(tx, { namespace, transactionId: `relationship-create:${relationshipId}`, kind: 'relationship-created', relationship: { relationshipId, predicate: input.relationshipType, from: { namespace, logicalId: input.fromLogicalId, recordId: input.fromRecordId, version: 1 }, to: { namespace, logicalId: input.toLogicalId, recordId: input.toRecordId, version: 1 } } });

    return {
      relationshipId, namespace, category: input.category, relationshipType: input.relationshipType,
      fromRefType: 'record', fromRefId: input.fromLogicalId, toRefType: 'record', toRefId: input.toLogicalId,
      systemManaged: false, reason: input.reason, metadata, createdAt: now, createdBy,
      fromLogicalId: input.fromLogicalId, toLogicalId: input.toLogicalId,
      fromRecordId: input.fromRecordId, toRecordId: input.toRecordId,
      definitionLogicalId: input.definitionLogicalId, definitionRecordId: input.definitionRecordId,
      definitionSource: input.definitionSource, moduleId: input.moduleId,
      endpointResolution: input.endpointResolution,
      logicalRelationshipId, predecessorRelationshipId: input.predecessorRelationshipId,
    };
  }

  /**
   * Create a system-managed relationship (used internally).
   */
  async createSystemRelationship(
    input: Omit<RelationshipInput, 'metadata'>,
    namespace: string,
    metadata?: Record<string, unknown>
  ): Promise<Relationship> {
    return this.storage.withTransaction((tx) => this.createSystemRelationshipInTransaction(tx, input, namespace, metadata));
  }

  /**
   * Internal system-only write seam for record lifecycle composition with a
   * caller-owned transaction.
   *
   * @internal
   */
  async createSystemRelationshipInTransaction(
    tx: StorageProviderTx,
    input: Omit<RelationshipInput, 'metadata'>,
    namespace: string,
    metadata?: Record<string, unknown>
  ): Promise<Relationship> {
    const relationshipId = this.ids.generateRelationshipId();
    const logicalRelationshipId = this.ids.generateLogicalRelationshipId();
    const now = this.clock.now();

    await tx.execute(
      `INSERT INTO relationships (
        relationship_id, namespace, category, relationship_type,
        from_ref_type, from_ref_id, to_ref_type, to_ref_id,
        system_managed, reason, metadata,
        created_at, created_by, logical_relationship_id
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
      [
        relationshipId,
        namespace,
        input.category,
        input.relationshipType,
        input.fromRefType,
        input.fromRefId,
        input.toRefType,
        input.toRefId,
        true, // system_managed
        input.reason || null,
        metadata ? JSON.stringify(metadata) : '{}',
        now,
        'system',
        logicalRelationshipId,
      ]
    );
    if (this.journal && input.fromRefType === 'version' && input.toRefType === 'version') await this.journal.appendInTransaction(tx, { namespace, transactionId: `relationship-create:${relationshipId}`, kind: 'relationship-created', relationship: { relationshipId, predicate: input.relationshipType, from: { namespace, logicalId: input.fromRefId, recordId: input.fromRefId, version: 1 }, to: { namespace, logicalId: input.toRefId, recordId: input.toRefId, version: 1 } } });

    return {
      relationshipId,
      namespace,
      category: input.category,
      relationshipType: input.relationshipType,
      fromRefType: input.fromRefType,
      fromRefId: input.fromRefId,
      toRefType: input.toRefType,
      toRefId: input.toRefId,
      systemManaged: true,
      reason: input.reason,
      metadata: metadata || {},
      createdAt: now,
      createdBy: 'system',
      logicalRelationshipId,
    };
  }

  /**
   * Get a relationship by ID.
   */
  async getById(relationshipId: string, namespace: string): Promise<Relationship | null> {
    const results = await this.storage.query<{
       relationship_id: string;
       namespace: string;
      category: string;
      relationship_type: string;
      from_ref_type: string;
      from_ref_id: string;
      to_ref_type: string;
      to_ref_id: string;
      system_managed: boolean;
      reason: string | null;
      metadata: Record<string, unknown>;
      created_at: string;
      created_by: string;
      definition_logical_id: string | null;
      definition_record_id: string | null;
      definition_source: string | null;
      module_id: string | null;
      logical_relationship_id: string;
      predecessor_relationship_id: string | null;
      from_logical_id: string | null;
      from_record_id: string | null;
    }>(
      `SELECT * FROM relationships WHERE relationship_id = $1 AND namespace = $2`,
      [relationshipId, namespace]
    );

    if (results.length === 0) {
      return null;
    }

    const r = results[0];
    return {
      relationshipId: r.relationship_id,
      namespace: r.namespace,
      category: r.category as RelationshipCategory,
      relationshipType: r.relationship_type,
      fromRefType: r.from_ref_type as RefType,
      fromRefId: r.from_ref_id,
      toRefType: r.to_ref_type as RefType,
      toRefId: r.to_ref_id,
      systemManaged: r.system_managed,
      reason: r.reason || undefined,
      metadata: r.metadata,
      createdAt: r.created_at,
      createdBy: r.created_by,
      definitionLogicalId: r.definition_logical_id ?? undefined,
      definitionRecordId: r.definition_record_id ?? undefined,
      definitionSource: r.definition_source ?? undefined,
      moduleId: r.module_id ?? undefined,
      fromLogicalId: r.from_logical_id ?? undefined,
      fromRecordId: r.from_record_id ?? undefined,
      logicalRelationshipId: r.logical_relationship_id,
      predecessorRelationshipId: r.predecessor_relationship_id ?? undefined,
    };
  }

  /**
   * List all relationships for a record (both outgoing and incoming).
   */
  async listByRecord(logicalId: string, namespace: string): Promise<Relationship[]> {
    const results = await this.storage.query<{
      relationship_id: string;
       namespace: string;
      category: string;
      relationship_type: string;
      from_ref_type: string;
      from_ref_id: string;
      to_ref_type: string;
      to_ref_id: string;
      system_managed: boolean;
      reason: string | null;
      metadata: Record<string, unknown>;
      created_at: string;
      created_by: string; from_logical_id: string | null; to_logical_id: string | null;
      from_record_id: string | null; to_record_id: string | null; endpoint_resolution: string;
       definition_logical_id: string | null; definition_record_id: string | null; definition_source: string | null; module_id: string | null;
       logical_relationship_id: string; predecessor_relationship_id: string | null;
       from_current_record_id: string | null; to_current_record_id: string | null;
       inverse_relationship_type: string | null;
    }>(
       `SELECT r.*, source.current_record_id AS from_current_record_id,
               target.current_record_id AS to_current_record_id,
               definition.policy ->> 'inversePredicate' AS inverse_relationship_type
       FROM relationships r
       LEFT JOIN logical_records source ON source.namespace = r.namespace AND source.logical_id = r.from_logical_id
       LEFT JOIN logical_records target ON target.namespace = r.namespace AND target.logical_id = r.to_logical_id
        LEFT JOIN active_relationship_definitions definition ON definition.namespace = r.namespace
          AND definition.predicate = r.relationship_type AND definition.is_default = false
       WHERE r.namespace = $1 AND (r.from_ref_id = $2 OR r.to_ref_id = $2)
       ORDER BY r.created_at DESC`,
      [namespace, logicalId]
    );

    return results.map((r) => ({
      relationshipId: r.relationship_id,
      namespace: r.namespace,
      category: r.category as RelationshipCategory,
      relationshipType: r.relationship_type,
      fromRefType: r.from_ref_type as RefType,
      fromRefId: r.from_ref_id,
      toRefType: r.to_ref_type as RefType,
      toRefId: r.to_ref_id,
      systemManaged: r.system_managed,
      reason: r.reason || undefined,
      metadata: r.metadata,
      createdAt: r.created_at,
      createdBy: r.created_by,
      fromLogicalId: r.from_logical_id ?? undefined, toLogicalId: r.to_logical_id ?? undefined,
      fromRecordId: r.from_record_id ?? undefined, toRecordId: r.to_record_id ?? undefined,
       definitionLogicalId: r.definition_logical_id ?? undefined, definitionRecordId: r.definition_record_id ?? undefined,
       definitionSource: r.definition_source ?? undefined, moduleId: r.module_id ?? undefined,
      logicalRelationshipId: r.logical_relationship_id, predecessorRelationshipId: r.predecessor_relationship_id ?? undefined,
      endpointResolution: r.endpoint_resolution,
      endpointVersions: endpointVersions(r),
       inverseRelationshipType: r.inverse_relationship_type ?? undefined,
    }));
  }

  /**
   * List outgoing relationships (where the record is the source).
   */
  async listOutgoing(logicalId: string, namespace: string): Promise<Relationship[]> {
    const results = await this.storage.query<{
      relationship_id: string;
       namespace: string;
      category: string;
      relationship_type: string;
      from_ref_type: string;
      from_ref_id: string;
      to_ref_type: string;
      to_ref_id: string;
      system_managed: boolean;
      reason: string | null;
      metadata: Record<string, unknown>;
      created_at: string;
      created_by: string;
      definition_logical_id: string | null;
      definition_record_id: string | null;
      definition_source: string | null;
      module_id: string | null;
      logical_relationship_id: string;
      predecessor_relationship_id: string | null;
      from_logical_id: string | null;
      from_record_id: string | null;
    }>(
      `SELECT * FROM relationships 
       WHERE namespace = $1 AND from_ref_id = $2
       ORDER BY created_at DESC`,
      [namespace, logicalId]
    );

    return results.map((r) => ({
      relationshipId: r.relationship_id,
      namespace: r.namespace,
      category: r.category as RelationshipCategory,
      relationshipType: r.relationship_type,
      fromRefType: r.from_ref_type as RefType,
      fromRefId: r.from_ref_id,
      toRefType: r.to_ref_type as RefType,
      toRefId: r.to_ref_id,
      systemManaged: r.system_managed,
      reason: r.reason || undefined,
      metadata: r.metadata,
      createdAt: r.created_at,
      createdBy: r.created_by,
      definitionLogicalId: r.definition_logical_id ?? undefined,
      definitionRecordId: r.definition_record_id ?? undefined,
      definitionSource: r.definition_source ?? undefined,
      moduleId: r.module_id ?? undefined,
      fromLogicalId: r.from_logical_id ?? undefined,
      fromRecordId: r.from_record_id ?? undefined,
      logicalRelationshipId: r.logical_relationship_id,
      predecessorRelationshipId: r.predecessor_relationship_id ?? undefined,
    }));
  }

  /**
   * List incoming relationships (where the record is the target).
   */
  async listIncoming(logicalId: string, namespace: string): Promise<Relationship[]> {
    const results = await this.storage.query<{
      relationship_id: string;
       namespace: string;
      category: string;
      relationship_type: string;
      from_ref_type: string;
      from_ref_id: string;
      to_ref_type: string;
      to_ref_id: string;
      system_managed: boolean;
      reason: string | null;
      metadata: Record<string, unknown>;
      created_at: string;
      created_by: string;
      definition_logical_id: string | null;
      definition_record_id: string | null;
      definition_source: string | null;
      module_id: string | null;
      logical_relationship_id: string;
      predecessor_relationship_id: string | null;
      from_logical_id: string | null;
      from_record_id: string | null;
    }>(
      `SELECT * FROM relationships 
       WHERE namespace = $1 AND to_ref_id = $2
       ORDER BY created_at DESC`,
      [namespace, logicalId]
    );

    return results.map((r) => ({
      relationshipId: r.relationship_id,
      namespace: r.namespace,
      category: r.category as RelationshipCategory,
      relationshipType: r.relationship_type,
      fromRefType: r.from_ref_type as RefType,
      fromRefId: r.from_ref_id,
      toRefType: r.to_ref_type as RefType,
      toRefId: r.to_ref_id,
      systemManaged: r.system_managed,
      reason: r.reason || undefined,
      metadata: r.metadata,
      createdAt: r.created_at,
      createdBy: r.created_by,
      definitionLogicalId: r.definition_logical_id ?? undefined,
      definitionRecordId: r.definition_record_id ?? undefined,
      definitionSource: r.definition_source ?? undefined,
      moduleId: r.module_id ?? undefined,
      fromLogicalId: r.from_logical_id ?? undefined,
      fromRecordId: r.from_record_id ?? undefined,
      logicalRelationshipId: r.logical_relationship_id,
      predecessorRelationshipId: r.predecessor_relationship_id ?? undefined,
    }));
  }

  /**
   * Delete a relationship by ID.
   */
  async delete(relationshipId: string, namespace: string): Promise<void> {
    await this.storage.execute(
      `DELETE FROM relationships WHERE relationship_id = $1 AND namespace = $2`,
      [relationshipId, namespace]
    );
  }

  /**
   * Delete all relationships for a record.
   */
  async deleteByRecord(logicalId: string, namespace: string): Promise<number> {
    const result = await this.storage.execute(
      `DELETE FROM relationships WHERE namespace = $1 AND (from_ref_id = $2 OR to_ref_id = $2)`,
      [namespace, logicalId]
    );
    return result;
  }
}

function endpointVersions(row: { from_logical_id: string | null; to_logical_id: string | null; from_record_id: string | null; to_record_id: string | null; endpoint_resolution: string; from_current_record_id: string | null; to_current_record_id: string | null }): RelationshipEndpointVersions {
  return {
    source: endpointVersion(row.from_logical_id, row.from_record_id, row.from_current_record_id, row.endpoint_resolution),
    target: endpointVersion(row.to_logical_id, row.to_record_id, row.to_current_record_id, row.endpoint_resolution),
  };
}

function endpointVersion(logicalId: string | null, capturedRecordId: string | null, currentRecordId: string | null, resolution: string): RelationshipEndpointVersion {
  if (resolution !== 'resolved' || !logicalId || !capturedRecordId) return { logicalId: logicalId ?? undefined, capturedRecordId: capturedRecordId ?? undefined, currentRecordId: currentRecordId ?? undefined, status: 'unresolved-legacy' };
  return { logicalId, capturedRecordId, currentRecordId: currentRecordId ?? undefined, status: capturedRecordId === currentRecordId ? 'current' : 'version-stale' };
}
