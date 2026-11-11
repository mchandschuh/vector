import type { StorageProviderTx } from '../contracts/StorageProvider.js';
import type { RecordKind, RecordVersion } from '../storage/RecordService.js';
import type { Relationship, RefType } from '../storage/RelationshipService.js';
import type { QualifiedLogicalRecordRef, QualifiedRecordVersionRef } from './references.js';
import type { RelationshipCategory, RelationshipDefinitionSource, RelationshipTypeDefinition } from './relationshipDefinition.js';
import type { AssertionQuery, DomainValidationTransaction, DomainValidationTransactionFactory, ModuleInstallationStatus, RelationshipAssertionSummary, RelationshipQuery } from './validation.js';

export interface ActiveRelationshipDefinition {
  readonly namespace: string;
  readonly definition: RelationshipTypeDefinition;
  readonly definitionRecordId: string;
  readonly definitionVersion: number;
  readonly source: RelationshipDefinitionSource;
}
export interface ActiveDefinitionOwner { readonly logicalId: string; readonly moduleId: string; readonly moduleVersion: string; }
export interface ActiveDefinitionProjectionWrite { readonly namespace: string; readonly definition: RelationshipTypeDefinition; readonly recordId: string; readonly version: number; readonly watermark: string; }

/** Transaction-bound reader for the active immutable-definition projection. */
export class PostgresActiveRelationshipDefinitionRepository {
  constructor(private readonly tx: StorageProviderTx) {}

  async findExact(namespace: string, predicate: string): Promise<ActiveRelationshipDefinition | null> {
    return this.find(namespace, 'predicate = $2', [namespace, predicate]);
  }

  async findDefault(namespace: string, category: RelationshipCategory): Promise<ActiveRelationshipDefinition | null> {
    return this.find(namespace, 'is_default = true AND category = $2', [namespace, category]);
  }

  /** Serializes and locks an exact/default selector before lifecycle mutation. */
  async lockSelectorOwner(namespace: string, definition: RelationshipTypeDefinition): Promise<ActiveDefinitionOwner | null> {
    const selector = definition.isDefault ? `default:${definition.category}` : `predicate:${definition.predicate}`;
    await this.tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`relationship-definition:${namespace}:${selector}`]);
    const rows = await this.tx.query<ActiveDefinitionOwnerRow>('SELECT definition_logical_id, module_id, module_version FROM active_relationship_definitions WHERE namespace = $1 AND ((is_default = true AND $2 = true AND category = $3) OR (predicate = $4 AND $4 IS NOT NULL)) FOR UPDATE', [namespace, definition.isDefault === true, definition.category, definition.predicate ?? null]);
    const row = rows[0];
    return row ? { logicalId: row.definition_logical_id, moduleId: row.module_id, moduleVersion: row.module_version } : null;
  }

  /** Replaces a projection from a selected immutable policy revision within this transaction. */
  async replace(write: ActiveDefinitionProjectionWrite): Promise<void> {
    const { namespace, definition, recordId, version, watermark } = write;
    await this.tx.execute('DELETE FROM active_relationship_definitions WHERE namespace = $1 AND (definition_logical_id = $2 OR (is_default = true AND $3 = true AND category = $4) OR (predicate = $5 AND $5 IS NOT NULL))', [namespace, definition.logicalId, definition.isDefault === true, definition.category, definition.predicate ?? null]);
    await this.tx.execute('INSERT INTO active_relationship_definitions (namespace, definition_logical_id, definition_record_id, definition_version, module_id, module_version, predicate, is_default, category, policy, projection_watermark) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)', [namespace, definition.logicalId, recordId, version, definition.ownerModuleId, definition.ownerModuleVersion, definition.predicate ?? null, definition.isDefault === true, definition.category, JSON.stringify(definition), watermark]);
  }

  private async find(namespace: string, selector: string, params: unknown[]): Promise<ActiveRelationshipDefinition | null> {
    const rows = await this.tx.query<DefinitionRow>(`SELECT namespace, definition_logical_id, definition_record_id, definition_version, module_id, module_version, policy FROM active_relationship_definitions WHERE namespace = $1 AND ${selector}`, params);
    const row = rows[0];
    if (!row) return null;
    const definition = row.policy as RelationshipTypeDefinition;
    return { namespace, definition, definitionRecordId: row.definition_record_id, definitionVersion: row.definition_version, source: { kind: namespace === 'default' && row.module_id === 'core' && definition.isDefault ? 'core-default' : definition.isDefault ? 'namespace-default' : 'namespace-exact', namespace, definitionLogicalId: row.definition_logical_id, definitionVersion: row.definition_version, moduleId: row.module_id, moduleVersion: row.module_version } };
  }
}

/** Read-only record lookup bound to the caller's active transaction. */
export class PostgresValidationRecordRepository {
  constructor(private readonly tx: StorageProviderTx) {}
  async get(ref: QualifiedLogicalRecordRef | QualifiedRecordVersionRef): Promise<RecordVersion | null> {
    const byVersion = 'recordId' in ref;
    const rows = await this.tx.query<RecordRow>(`SELECT record_id, logical_id, namespace, logical_type, record_kind, version, is_current, status, title, summary, content, payload, metadata, tags, schema_logical_id, schema_record_id, schema_version, schema_namespace, schema_resolution, change_reason, embedding_state, embedded_at, created_at, created_by, previous_version_id FROM record_versions WHERE namespace = $1 AND logical_id = $2 ${byVersion ? 'AND record_id = $3 AND version = $4' : 'AND is_current = true'}`, byVersion ? [ref.namespace, ref.logicalId, ref.recordId, ref.version] : [ref.namespace, ref.logicalId]);
    const row = rows[0]; return row ? toRecordVersion(row) : null;
  }
}

/** Read-only relationship query translator. Unrepresentable future provenance filters fail closed. */
export class PostgresValidationRelationshipRepository {
  constructor(private readonly tx: StorageProviderTx) {}
  async list(query: RelationshipQuery): Promise<readonly Relationship[]> {
    const namespaces = query.scope.kind === 'namespace' ? [query.scope.namespace] : [...query.scope.namespaces];
    if (!namespaces.length) return [];
    const params: unknown[] = [namespaces]; const clauses = ['namespace = ANY($1)'];
    const add = (sql: string, value: unknown) => { params.push(value); clauses.push(sql.replace('?', `$${params.length}`)); };
    if (query.predicate) add('relationship_type = ?', query.predicate);
    if (query.category) add('category = ?', query.category);
    if (query.systemManaged !== undefined) add('system_managed = ?', query.systemManaged);
    if (query.definitionLogicalId) add('definition_logical_id = ?', query.definitionLogicalId);
    if (query.ownerModuleId) add('module_id = ?', query.ownerModuleId);
    if (query.definitionVersion !== undefined || query.storageMode !== undefined || query.crossNamespace !== undefined) {
      throw new Error('Requested relationship query filter is not representable by the Slice A relationship provenance schema.');
    }
    this.endpointClause('from', query.source, add); this.endpointClause('to', query.target, add);
    if (query.limit !== undefined) { params.push(query.limit); }
    const rows = await this.tx.query<RelationshipRow>(`SELECT * FROM relationships WHERE ${clauses.join(' AND ')} ORDER BY created_at DESC, relationship_id DESC${query.limit !== undefined ? ` LIMIT $${params.length}` : ''}`, params);
    return rows.map(toRelationship);
  }
  private endpointClause(prefix: 'from' | 'to', endpoint: RelationshipQuery['source'], add: (sql: string, value: unknown) => void): void {
    if (!endpoint) return;
    add(`${prefix}_logical_id = ?`, endpoint.ref.logicalId);
    if (endpoint.match === 'version') add(`${prefix}_record_id = ?`, (endpoint.ref as QualifiedRecordVersionRef).recordId);
  }
}

export class PostgresDomainValidationTransactionFactory implements DomainValidationTransactionFactory {
  create(tx: StorageProviderTx): DomainValidationTransaction {
    const records = new PostgresValidationRecordRepository(tx); const relationships = new PostgresValidationRelationshipRepository(tx);
    return { getRecord: (ref) => records.get(ref), listRelationships: (query) => relationships.list(query), listAssertions: async (_query: AssertionQuery): Promise<readonly RelationshipAssertionSummary[]> => [], getModuleInstallation: async (namespace, moduleId): Promise<ModuleInstallationStatus | null> => { const rows = await tx.query<ModuleInstallationStatus>('SELECT module_version AS version, status FROM installed_modules WHERE namespace = $1 AND module_id = $2', [namespace, moduleId]); return rows[0] ?? null; } };
  }
}

interface DefinitionRow { namespace: string; definition_logical_id: string; definition_record_id: string; definition_version: number; module_id: string; module_version: string; policy: unknown; }
interface ActiveDefinitionOwnerRow { definition_logical_id: string; module_id: string; module_version: string; }
interface RecordRow { record_id: string; logical_id: string; namespace: string; logical_type: string; record_kind: string; version: number; is_current: boolean; status: RecordVersion['status']; title: string | null; summary: string | null; content: string | null; payload: Record<string, unknown> | null; metadata: Record<string, unknown>; tags: string[]; schema_logical_id: string | null; schema_record_id: string | null; schema_version: number | null; schema_namespace: string | null; schema_resolution: RecordVersion['schemaResolution']; change_reason: string | null; embedding_state: RecordVersion['embeddingState']; embedded_at: string | null; created_at: string; created_by: string; previous_version_id: string | null; }
interface RelationshipRow { relationship_id: string; namespace: string; category: Relationship['category']; relationship_type: string; from_ref_type: RefType; from_ref_id: string; to_ref_type: RefType; to_ref_id: string; system_managed: boolean; reason: string | null; metadata: Record<string, unknown>; created_at: string; created_by: string; }
function toRecordVersion(r: RecordRow): RecordVersion { return { recordId: r.record_id, logicalId: r.logical_id, namespace: r.namespace, logicalType: r.logical_type, recordKind: r.record_kind as RecordKind, version: r.version, isCurrent: r.is_current, status: r.status, title: r.title ?? undefined, summary: r.summary ?? undefined, content: r.content ?? undefined, payload: r.payload ?? undefined, metadata: r.metadata, tags: r.tags, validatedBySchemaLogicalId: r.schema_logical_id ?? undefined, validatedBySchemaRecordId: r.schema_record_id ?? undefined, validatedBySchemaVersion: r.schema_version ?? undefined, validatedBySchemaNamespace: r.schema_namespace ?? undefined, schemaResolution: r.schema_resolution, changeReason: r.change_reason ?? undefined, embeddingState: r.embedding_state, embeddedAt: r.embedded_at ?? undefined, createdAt: r.created_at, createdBy: r.created_by, previousVersionId: r.previous_version_id ?? undefined }; }
function toRelationship(r: RelationshipRow): Relationship { return { relationshipId: r.relationship_id, namespace: r.namespace, category: r.category, relationshipType: r.relationship_type, fromRefType: r.from_ref_type, fromRefId: r.from_ref_id, toRefType: r.to_ref_type, toRefId: r.to_ref_id, systemManaged: r.system_managed, reason: r.reason ?? undefined, metadata: r.metadata, createdAt: r.created_at, createdBy: r.created_by }; }
