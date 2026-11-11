/**
 * Record Service
 *
 * Provides record lifecycle operations: create, get, list, update, delete, restore, and history.
 * All operations work against the logical_records + record_versions schema.
 *
 * Validation rules:
 * - namespace is required
 * - logical_type is required
 * - content or payload is required (at least one)
 * - content length must be <= MAX_EMBEDDING_TEXT_LENGTH
 * - record_kind must be a valid enum value
 */

import type { Clock } from '../contracts/Clock.js';
import type { EmbeddingProvider } from '../contracts/EmbeddingProvider.js';
import { enqueueEligibleEmbeddingQueueRow } from '../embeddings/EmbeddingQueueWriter.js';
import { isRetryablePostgresError, VdbErrorCode } from '../contracts/ErrorMapper.js';
import type { IdGenerator } from '../contracts/IdGenerator.js';
import type { StorageProvider, StorageProviderTx } from '../contracts/StorageProvider.js';
import type { SchemaResolver } from '../schemas/SchemaResolver.js';
import { SchemaValidationError } from '../schemas/SchemaValidationError.js';
import { NamespaceNotFoundError } from '../namespaces/NamespaceService.js';
import { RelationshipService } from './RelationshipService.js';
import type { DomainValidationRunner } from '../relationships/validators.js';
import type { DomainValidationTransactionFactory } from '../relationships/validation.js';
import { DomainValidationError } from '../relationships/domainErrors.js';
import { PostgresDomainValidationTransactionFactory } from '../relationships/postgresRepositories.js';
import { TemporalLifecycleService, type RecordUpdateTemporalTransitionRequest, type TemporalTransitionRequest } from '../temporal/TemporalLifecycleService.js';
import { TemporalIncidentSegmentRepository } from '../temporal/TemporalIncidentSegmentRepository.js';
import { validateRelationshipTransitionManifest } from '../temporal/RelationshipTransitionManifest.js';
import { policyDigest, TemporalPostgresRepository } from '../temporal/TemporalPostgresRepository.js';
import { TemporalLifecycleTransactionCoordinator, type TemporalLifecycleTransitionWrite } from '../temporal/TemporalLifecycleTransactionCoordinator.js';
import { assertTemporalPolicyOwnersCompatibleInTransaction } from '../temporal/TemporalPolicyOwnerCompatibility.js';
import type { GraphChangeJournalEmitter } from '../journal/GraphChangeJournal.js';
import type { QualifiedRecordVersionRef } from '../relationships/references.js';

/**
 * Maximum allowed content length for embedding.
 * Exceeding this requires the client to chunk manually and create separate records.
 */
export const MAX_EMBEDDING_TEXT_LENGTH = 10_000;

/**
 * Valid record kinds.
 */
export const RECORD_KINDS = ['user', 'system', 'internal', 'imported'] as const;
export type RecordKind = (typeof RECORD_KINDS)[number];

/**
 * Input for creating a new record.
 */
export interface CreateRecordInput {
  /** Namespace (required, no default). */
  namespace: string;
  /** Logical type (e.g., 'decision', 'schema', 'note'). */
  logicalType: string;
  /** Record kind: user, system, internal, imported. */
  recordKind?: RecordKind;
  /** Human-readable title. */
  title?: string;
  /** Brief summary. */
  summary?: string;
  /** Main content text (required if no payload). */
  content?: string;
  /** Structured payload (required if no content). */
  payload?: Record<string, unknown>;
  /** Arbitrary metadata. */
  metadata?: Record<string, unknown>;
  /** Tags for categorization. */
  tags?: string[];
  /** Client-provided logical ID. If not provided, one is generated. */
  logicalId?: string;
}

/**
 * Allocate the exact identity that a compound mutation plan will use for a new
 * version. Allocation is process-local until createInTransaction persists it.
 */
export interface PreparedCreateRecordReference extends QualifiedRecordVersionRef { readonly logicalType: string; }

/**
 * Input for updating a record.
 */
export interface UpdateRecordInput {
  /** Require this current version before writing, to prevent stale updates. */
  expectedVersion?: number;
  /** New title. */
  title?: string;
  /** New summary. */
  summary?: string;
  /** New content (must also be <= MAX_EMBEDDING_TEXT_LENGTH). */
  content?: string;
  /** New payload. */
  payload?: Record<string, unknown>;
  /** New metadata. */
  metadata?: Record<string, unknown>;
  /** Replace tags. */
  tags?: string[];
  /** Reason for this update. */
  changeReason?: string;
  /**
   * Closed core-only marker for a requested automatic temporal carry. The current
   * release inventory fails this closed before it writes a successor.
   */
  temporalTransition?: TemporalTransitionRequest;
}

/**
 * A record version as returned from the service.
 */
export interface RecordVersion {
  recordId: string;
  logicalId: string;
  namespace: string;
  logicalType: string;
  recordKind: RecordKind;
  version: number;
  isCurrent: boolean;
  status: 'active' | 'deleted' | 'superseded' | 'draft';
  title?: string;
  summary?: string;
  content?: string;
  payload?: Record<string, unknown>;
  metadata: Record<string, unknown>;
  tags: string[];
  validatedBySchemaLogicalId?: string;
  validatedBySchemaRecordId?: string;
  validatedBySchemaVersion?: number;
  validatedBySchemaNamespace?: string;
  /** Immutable identity and optional module owner of the schema used for validation. */
  schemaProvenance?: SchemaProvenance;
  schemaResolution: 'local' | 'default-fallback' | 'none';
  changeReason?: string;
  embeddingState: 'pending' | 'completed' | 'failed';
  embeddedAt?: string;
  createdAt: string;
  createdBy: string;
  previousVersionId?: string;
}

/** Generic provenance for a schema that governed a record version. */
export interface SchemaProvenance {
  logicalId: string;
  recordId: string;
  version: number;
  namespace: string;
  moduleId?: string;
  moduleVersion?: string;
}

export const LINEAGE_EDGE_TYPES = ['previous-version', 'restored-from', 'split-from', 'merged-from'] as const;
export type LineageEdgeType = (typeof LINEAGE_EDGE_TYPES)[number];
export const DEFAULT_LINEAGE_DEPTH = 20;

export interface LineageNode {
  recordId: string;
  logicalId: string;
  version?: number;
  status?: 'active' | 'deleted' | 'superseded' | 'draft';
  isCurrent?: boolean;
  previousVersionId?: string;
  /** True when a filter intentionally removed the referenced predecessor. */
  previousVersionPruned?: boolean;
}

export interface LineageEdge { type: LineageEdgeType | string; from: string; to: string; }
export interface LineageOptions { depth?: number; activeOnly?: boolean; }
export interface LineageResult { logicalId: string; nodes: LineageNode[]; edges: LineageEdge[]; }

/**
 * A record as returned from the service (includes current version data).
 */
export interface RecordOutput {
  logicalId: string;
  namespace: string;
  logicalType: string;
  recordKind: RecordKind;
  currentVersion: number;
  title?: string;
  summary?: string;
  content?: string;
  payload?: Record<string, unknown>;
  metadata: Record<string, unknown>;
  tags: string[];
  validatedBySchemaLogicalId?: string;
  validatedBySchemaRecordId?: string;
  validatedBySchemaVersion?: number;
  validationStatus: 'validated' | 'unvalidated';
  schemaResolution: 'local' | 'default-fallback' | 'none';
  validatedBySchemaNamespace?: string;
  /** Present when this version was validated against a schema. */
  schemaProvenance?: SchemaProvenance;
  embeddingState: 'pending' | 'completed' | 'failed';
  embeddedAt?: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

/**
 * Result of a create operation.
 */
export interface CreateRecordResult {
  logicalId: string;
  recordId: string;
  namespace: string;
  logicalType: string;
  version: number;
  embeddingState: 'pending' | 'completed' | 'failed';
  createdAt: string;
  validatedBySchemaLogicalId?: string;
  validatedBySchemaRecordId?: string;
  validatedBySchemaVersion?: number;
  validationStatus: 'validated' | 'unvalidated';
  schemaResolution: 'local' | 'default-fallback' | 'none';
  validatedBySchemaNamespace?: string;
  /** Present when this write was validated against a schema. */
  schemaProvenance?: SchemaProvenance;
}

/**
 * Paginated list options.
 */
export interface ListOptions {
  namespace: string;
  logicalType?: string;
  limit?: number;
  offset?: number;
}

/**
 * Paginated list result.
 */
export interface ListResult {
  records: RecordOutput[];
  total: number;
  limit: number;
  offset: number;
}

/**
 * Record validation error.
 */
export class ValidationError extends Error {
  readonly code = VdbErrorCode.VALIDATION_FAILED;
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

/**
 * Record not found error.
 */
export class RecordNotFoundError extends Error {
  readonly code = VdbErrorCode.NOT_FOUND;
  constructor(logicalId: string) {
    super(`Record not found: ${logicalId}`);
    this.name = 'RecordNotFoundError';
  }
}

/**
 * Content too large error.
 */
export class ContentTooLargeError extends Error {
  readonly code = VdbErrorCode.VALIDATION_FAILED;
  constructor(size: number, max: number) {
    super(`Content exceeds maximum size (${size} > ${max} chars). Please chunk your content and create separate records. Use relationships to link related chunks.`);
    this.name = 'ContentTooLargeError';
  }
}

/**
 * Generic record error.
 */
export class RecordError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'RecordError';
    this.code = code;
  }
}

/** A retryable database race exhausted its bounded internal retry budget. */
export class ConcurrentModificationError extends RecordError {
  constructor() {
    super(VdbErrorCode.CONCURRENT_MODIFICATION, 'The record was modified concurrently; retry the operation.');
    this.name = 'ConcurrentModificationError';
  }
}

/** A record version referenced by immutable assertion provenance cannot be deleted. */
export class RetentionDependencyError extends RecordError {
  readonly details: { readonly namespace: string; readonly logicalId: string; readonly recordId: string; readonly dependencies: Readonly<Record<string, number>> };

  constructor(details: RetentionDependencyError['details']) {
    super(VdbErrorCode.RETENTION_DEPENDENCY_BLOCKED, `Record '${details.logicalId}' is retained because immutable assertion provenance depends on version '${details.recordId}'.`);
    this.name = 'RetentionDependencyError';
    this.details = details;
  }
}

/** @deprecated Use SchemaValidationError from core/schemas instead. */
export { SchemaValidationError as SchemaRecordValidationError } from '../schemas/SchemaValidationError.js';

/**
 * Record Service
 *
 * Handles record CRUD operations with versioning and queue-backed embedding enrollment.
 */
export class RecordService {
  constructor(
    private readonly storage: StorageProvider,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    // Retained in the positional constructor contract for callers that provide an
    // embedding provider; provider work is owned exclusively by EmbeddingWorker.
    _embeddings?: EmbeddingProvider,
    private readonly relationships?: RelationshipService,
    private readonly schemaResolver?: SchemaResolver,
    private readonly domainValidationRunner?: DomainValidationRunner,
    private readonly validationTransactions: DomainValidationTransactionFactory = new PostgresDomainValidationTransactionFactory(),
    private readonly journal?: GraphChangeJournalEmitter,
  ) {}

  private async validateAgainstSchema(
    logicalType: string,
    namespace: string,
    recordData: Record<string, unknown>
  ): Promise<{ schema?: { logicalId: string; recordId: string; version: number; namespace: string; metadata: Record<string, unknown> }; resolution: 'local' | 'default-fallback' | 'none' }> {
    if (!this.schemaResolver) {
      return { resolution: 'none' };
    }

    const validation = await this.schemaResolver.validateRecord(
      { targetLogicalType: logicalType, namespace },
      omitUndefined(recordData)
    );

    if (!validation.valid) {
      throw new SchemaValidationError({
        targetLogicalType: logicalType,
        namespace,
        schemaLogicalId: validation.schema?.logicalId,
        schemaVersion: validation.schema?.version,
        errors: validation.errors,
      });
    }

    return {
      resolution: validation.schemaResolution,
      schema: validation.schema
        ? {
          logicalId: validation.schema.logicalId,
          recordId: validation.schema.recordId,
          version: validation.schema.version,
          namespace: validation.schema.namespace,
          metadata: validation.schema.metadata,
        }
        : undefined,
    };
  }

  private schemaProvenance(schema: { logicalId: string; recordId: string; version: number; namespace: string; metadata?: Record<string, unknown> } | undefined): SchemaProvenance | undefined {
    if (!schema) return undefined;
    return {
      logicalId: schema.logicalId,
      recordId: schema.recordId,
      version: schema.version,
      namespace: schema.namespace,
      moduleId: typeof schema.metadata?.moduleId === 'string' ? schema.metadata.moduleId : undefined,
      moduleVersion: typeof schema.metadata?.moduleVersion === 'string' ? schema.metadata.moduleVersion : undefined,
    };
  }

  private async requireNamespace(namespace?: string, reader: Pick<StorageProviderTx, 'query'> = this.storage): Promise<string> {
    const normalized = namespace?.trim() || 'default';
    const rows = await reader.query<{ name: string }>(
      'SELECT name FROM namespaces WHERE name = $1',
      [normalized]
    );
    if (rows.length === 0) {
      throw new NamespaceNotFoundError(normalized);
    }
    return normalized;
  }

  /**
   * Canonical lock hierarchy for every record-version state mutation:
   * advisory record key -> logical-record owner row -> current version row.
   * The transaction-scoped advisory lock prevents a competing path from
   * acquiring version/index locks before it reaches the owner row.
   */
  private async lockRecordVersionOwner(
    tx: StorageProviderTx,
    logicalId: string,
    namespace: string,
  ): Promise<{ logical_id: string; namespace: string; current_record_id: string; latest_version: number }> {
    await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`record-version:${namespace}:${logicalId}`]);
    const rows = await tx.query<{
      logical_id: string;
      namespace: string;
      current_record_id: string;
      latest_version: number;
    }>(
      `SELECT logical_id, namespace, current_record_id, latest_version
       FROM logical_records
       WHERE logical_id = $1 AND namespace = $2
       FOR UPDATE`,
      [logicalId, namespace],
    );
    if (rows.length === 0) throw new RecordNotFoundError(logicalId);
    return rows[0];
  }

  private async withRecordWriteRetry<T>(
    work: (tx: StorageProviderTx) => Promise<T>,
  ): Promise<T> {
    // Replaying a PostgreSQL-aborted transaction is safe: CAS is rechecked
    // under the owner lock on the fresh attempt and becomes VERSION_CONFLICT
    // if another writer committed first.
    const attempts = 4;
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      try {
        return await this.storage.withTransaction(work);
      } catch (error) {
        if (!isRetryablePostgresError(error)) throw error;
        if (attempt + 1 === attempts) throw new ConcurrentModificationError();
        // Small bounded backoff. A fresh transaction is used for each attempt.
        await new Promise<void>((resolve) => setTimeout(resolve, 25 * (attempt + 1)));
      }
    }
    throw new ConcurrentModificationError();
  }

  /**
   * Validate create input.
   */
  private validateCreate(input: CreateRecordInput): void {
    // namespace required
    if (!input.namespace || input.namespace.trim() === '') {
      throw new ValidationError('namespace is required');
    }

    // logical_type required
    if (!input.logicalType || input.logicalType.trim() === '') {
      throw new ValidationError('logical_type is required');
    }

    // content or payload required
    if (!input.content && !input.payload) {
      throw new ValidationError('content or payload is required');
    }

    // content size limit
    if (input.content && input.content.length > MAX_EMBEDDING_TEXT_LENGTH) {
      throw new ContentTooLargeError(input.content.length, MAX_EMBEDDING_TEXT_LENGTH);
    }

    // record_kind must be valid
    if (input.recordKind && !RECORD_KINDS.includes(input.recordKind)) {
      throw new ValidationError(`record_kind must be one of: ${RECORD_KINDS.join(', ')}`);
    }
  }

  /**
   * Validate list options.
   */
  private validateListOptions(opts: ListOptions): void {
    if (opts.limit !== undefined && opts.limit < 1) {
      throw new ValidationError('limit must be >= 1');
    }
    if (opts.offset !== undefined && opts.offset < 0) {
      throw new ValidationError('offset must be >= 0');
    }
  }

  /**
   * Insert a queue row for a newly committed record version (P5-D1, P5A-04,
   * P5A-08).
   *
   * Called from inside the same transaction that writes the corresponding
   * record_versions row, so a rolled-back tx leaves no orphan queue row and
   * the FK embedding_queue.record_id → record_versions.record_id is
   * satisfied within the same commit. Gates strictly on
   * record_kind ∈ {user, imported}; system and internal records are exempt.
   *
   * The gate predicate and canonical INSERT SQL live in the shared helper
   * `src/core/embeddings/EmbeddingQueueWriter.ts` (P5A-08); this method is a
   * one-line forward so the three existing P5A-04 call sites (create /
   * update / temporal-update) keep their signatures unchanged.
   */
  private async enqueueEmbeddingQueueRow(
    tx: StorageProviderTx,
    params: { recordId: string; namespace: string; logicalId: string; recordKind: RecordKind },
  ): Promise<void> {
    await enqueueEligibleEmbeddingQueueRow(tx, params);
  }

  /**
   * Create a new record with version 1.
   */
  prepareCreateReference(input: CreateRecordInput): PreparedCreateRecordReference {
    this.validateCreate(input);
    const namespace = input.namespace.trim();
    const logicalType = input.logicalType.trim();
    const logicalId = input.logicalId || this.ids.generateLogicalId();
    return Object.freeze({ namespace, logicalId, logicalType, recordId: this.ids.generateRecordId(), version: 1 });
  }

  /**
   * Create a new record with version 1.
   */
  async create(input: CreateRecordInput): Promise<CreateRecordResult> {
    this.validateCreate(input);

    const namespace = input.namespace.trim();
    const logicalType = input.logicalType.trim();
    await this.requireNamespace(namespace);
    const now = this.clock.now();
    const normalizedInput = { ...input, namespace, logicalType, metadata: this.withSystemTimestamp(input.metadata, now) };
    const validation = await this.validateAgainstSchema(logicalType, namespace, {
      title: normalizedInput.title,
      summary: normalizedInput.summary,
      content: normalizedInput.content,
      payload: normalizedInput.payload,
      metadata: normalizedInput.metadata,
      tags: normalizedInput.tags,
    });
    return this.storage.withTransaction((tx) => this.createInTransaction(tx, input, namespace, logicalType, false, { now, validation }));
  }

  /**
   * Internal create seam for a caller-owned core unit of work.
   *
   * @internal
   */
  async createInTransaction(
    tx: StorageProviderTx,
    input: CreateRecordInput,
    namespace = input.namespace.trim(),
    logicalType = input.logicalType.trim(),
    validateNamespace = true,
    prepared?: { now?: string; validation?: Awaited<ReturnType<RecordService['validateAgainstSchema']>>; logicalId?: string; recordId?: string },
  ): Promise<CreateRecordResult> {
    this.validateCreate(input);
    if (validateNamespace) await this.requireNamespace(namespace, tx);
    const now = prepared?.now ?? this.clock.now();
    const normalizedInput: CreateRecordInput = {
      ...input,
      namespace,
      logicalType,
      metadata: this.withSystemTimestamp(input.metadata, now),
    };

    const validation = prepared?.validation ?? await this.validateAgainstSchema(logicalType, namespace, {
      title: normalizedInput.title,
      summary: normalizedInput.summary,
      content: normalizedInput.content,
      payload: normalizedInput.payload,
      metadata: normalizedInput.metadata,
      tags: normalizedInput.tags,
    });

    const logicalId = prepared?.logicalId ?? input.logicalId ?? this.ids.generateLogicalId();
    const recordId = prepared?.recordId ?? this.ids.generateRecordId();
    const recordKind = input.recordKind || 'user';

    // External embedding work is deliberately deferred until after the root
    // transaction commits. A caller-owned compound transaction therefore leaves
    // this version pending for its post-commit owner/worker.
    const embeddingState = 'pending' as const;

    // Insert logical record and first version in a transaction
    {
      // Insert logical_record
      await tx.execute(
        `INSERT INTO logical_records (logical_id, namespace, logical_type, record_kind, current_record_id, latest_version, created_at, created_by, updated_at)
         VALUES ($1, $2, $3, $4, $5, 1, $6, $7, $6)`,
        [logicalId, namespace, logicalType, recordKind, recordId, now, 'cli']
      );

      // Insert record_version
      await tx.execute(
        `INSERT INTO record_versions (
          record_id, logical_id, namespace, logical_type, record_kind, version,
          is_current, status, title, summary, content, payload, metadata, tags,
          schema_logical_id, schema_record_id, schema_version, schema_namespace, schema_resolution,
          evidence_mode, embedding, embedding_state, embedded_at, created_at, created_by
        ) VALUES (
          $1, $2, $3, $4, $5, 1, true, 'active', $6, $7, $8, $9, $10, $11,
          $12, $13, $14, $15, $16,
          'none-explicit', $17, $18, $19, $20, $21
        )`,
        [
          recordId,
          logicalId,
          namespace,
          logicalType,
          recordKind,
          normalizedInput.title || null,
          normalizedInput.summary || null,
          normalizedInput.content || null,
          normalizedInput.payload ? JSON.stringify(normalizedInput.payload) : null,
          JSON.stringify(normalizedInput.metadata),
          normalizedInput.tags || [],
          validation.schema?.logicalId || null,
          validation.schema?.recordId || null,
          validation.schema?.version || null,
          validation.schema?.namespace || null,
          validation.resolution,
          null,
          embeddingState,
          null,
          now,
          'cli',
        ]
      );
    }

    // P5A-04: enqueue a queue row for every eligible (user/imported) version
    // produced by this transaction. system/internal are skipped inside the helper.
    await this.enqueueEmbeddingQueueRow(tx, {
      recordId,
      namespace,
      logicalId,
      recordKind,
    });
    if (this.journal) await this.journal.appendInTransaction(tx, { namespace, transactionId: `record-create:${recordId}`, kind: 'record-created', recordRef: { namespace, logicalId, recordId, version: 1 } });

    return {
      logicalId,
      recordId,
      namespace,
      logicalType,
      version: 1,
      embeddingState,
      createdAt: now,
      validatedBySchemaLogicalId: validation.schema?.logicalId,
      validatedBySchemaRecordId: validation.schema?.recordId,
      validatedBySchemaVersion: validation.schema?.version,
      validatedBySchemaNamespace: validation.schema?.namespace,
      schemaProvenance: this.schemaProvenance(validation.schema),
      validationStatus: validation.schema ? 'validated' : 'unvalidated',
      schemaResolution: validation.resolution,
    };
  }

  /**
   * Get a record by logical ID. Returns the current version.
   */
  async get(logicalId: string, namespace = 'default'): Promise<RecordOutput> {
    if (!logicalId || logicalId.trim() === '') {
      throw new ValidationError('logical_id is required');
    }

    const resolvedNamespace = await this.requireNamespace(namespace);
    const records = await this.storage.query<{
      logical_id: string;
      namespace: string;
      logical_type: string;
      record_kind: string;
      current_record_id: string;
      latest_version: number;
      created_at: string;
      updated_at: string;
      created_by: string;
    }>(
      `SELECT logical_id, namespace, logical_type, record_kind, current_record_id,
              latest_version, created_at, updated_at, created_by
       FROM logical_records WHERE logical_id = $1 AND namespace = $2`,
      [logicalId, resolvedNamespace]
    );

    if (records.length === 0) {
      throw new RecordNotFoundError(logicalId);
    }

    const rec = records[0];

    // Get current version data
    const versions = await this.storage.query<{
      record_id: string;
      title: string | null;
      summary: string | null;
      content: string | null;
      payload: Record<string, unknown> | null;
      metadata: Record<string, unknown>;
      tags: string[];
      schema_logical_id: string | null;
      schema_record_id: string | null;
      schema_version: number | null;
      schema_namespace: string | null;
      schema_metadata: Record<string, unknown> | null;
      schema_resolution: 'local' | 'default-fallback' | 'none';
      embedding_state: string;
      embedded_at: string | null;
    }>(
      `SELECT rv.record_id, rv.title, rv.summary, rv.content, rv.payload, rv.metadata, rv.tags,
              rv.schema_logical_id, rv.schema_record_id, rv.schema_version, rv.schema_namespace, rv.schema_resolution,
              rv.embedding_state, rv.embedded_at, schema.metadata AS schema_metadata
       FROM record_versions rv
       LEFT JOIN record_versions schema ON schema.record_id = rv.schema_record_id AND schema.namespace = rv.schema_namespace
       WHERE rv.logical_id = $1 AND rv.namespace = $2 AND rv.record_id = $3 AND rv.is_current = true`,
      [logicalId, resolvedNamespace, rec.current_record_id]
    );

    if (versions.length === 0) {
      // This shouldn't happen if data is consistent, but handle it
      throw new RecordNotFoundError(logicalId);
    }

    const v = versions[0];

    return {
      logicalId: rec.logical_id,
      namespace: rec.namespace,
      logicalType: rec.logical_type,
      recordKind: rec.record_kind as RecordKind,
      currentVersion: rec.latest_version,
      title: v.title || undefined,
      summary: v.summary || undefined,
      content: v.content || undefined,
      payload: v.payload || undefined,
      metadata: v.metadata,
      tags: v.tags,
      validatedBySchemaLogicalId: v.schema_logical_id || undefined,
      validatedBySchemaRecordId: v.schema_record_id || undefined,
      validatedBySchemaVersion: v.schema_version || undefined,
      validatedBySchemaNamespace: v.schema_namespace || undefined,
      schemaProvenance: v.schema_logical_id && v.schema_record_id && v.schema_version && v.schema_namespace
        ? this.schemaProvenance({ logicalId: v.schema_logical_id, recordId: v.schema_record_id, version: v.schema_version, namespace: v.schema_namespace, metadata: v.schema_metadata ?? undefined })
        : undefined,
      validationStatus: v.schema_logical_id ? 'validated' : 'unvalidated',
      schemaResolution: v.schema_resolution,
      embeddingState: v.embedding_state as 'pending' | 'completed' | 'failed',
      embeddedAt: v.embedded_at || undefined,
      createdAt: rec.created_at,
      updatedAt: rec.updated_at,
      createdBy: rec.created_by,
    };
  }

  /**
   * List records in a namespace.
   */
  async list(opts: ListOptions): Promise<ListResult> {
    this.validateListOptions(opts);
    const namespace = await this.requireNamespace(opts.namespace);

    const limit = opts.limit || 20;
    const offset = opts.offset || 0;
    // Build query
    const params: unknown[] = []
    const conditions: string[] = [];

    let index = 1;
    params.push(namespace);
    conditions.push(`lr.namespace = $${index++}`);

    if (opts.logicalType) {
      params.push(opts.logicalType);
      conditions.push(`lr.logical_type = $${index++}`);
    }

    if (conditions.length == 0) {
      conditions.push('true');
    }

    const whereClause = conditions.join(' AND ');

    // Get total count
    const countResult = await this.storage.query<{ count: string }>(
      `SELECT COUNT(*) as count FROM logical_records lr WHERE ${whereClause}`,
      params
    );
    const total = parseInt(countResult[0]?.count || '0', 10);

    // Get records with current version
    const records = await this.storage.query<{
      logical_id: string;
      namespace: string;
      logical_type: string;
      record_kind: string;
      current_record_id: string;
      latest_version: number;
      title: string | null;
      summary: string | null;
      content: string | null;
      payload: Record<string, unknown> | null;
      metadata: Record<string, unknown>;
      tags: string[];
      schema_logical_id: string | null;
      schema_record_id: string | null;
      schema_version: number | null;
      schema_namespace: string | null;
      schema_metadata: Record<string, unknown> | null;
      schema_resolution: 'local' | 'default-fallback' | 'none';
      embedding_state: string;
      embedded_at: string | null;
      created_at: string;
      updated_at: string;
      created_by: string;
    }>(
      `SELECT lr.logical_id, lr.namespace, lr.logical_type, lr.record_kind,
              lr.current_record_id, lr.latest_version,
              rv.title, rv.summary, rv.content, rv.payload, rv.metadata, rv.tags,
              rv.schema_logical_id, rv.schema_record_id, rv.schema_version, rv.schema_namespace, rv.schema_resolution, schema.metadata AS schema_metadata,
              rv.embedding_state, rv.embedded_at,
              lr.created_at, lr.updated_at, lr.created_by
       FROM logical_records lr
       JOIN record_versions rv ON rv.logical_id = lr.logical_id AND rv.namespace = lr.namespace
         AND rv.record_id = lr.current_record_id AND rv.is_current = true
       LEFT JOIN record_versions schema ON schema.record_id = rv.schema_record_id AND schema.namespace = rv.schema_namespace
       WHERE ${whereClause}
       ORDER BY lr.updated_at DESC
       LIMIT ${limit} OFFSET ${offset}`,
      params
    );

    return {
      records: records.map((r) => ({
        logicalId: r.logical_id,
        namespace: r.namespace,
        logicalType: r.logical_type,
        recordKind: r.record_kind as RecordKind,
        currentVersion: r.latest_version,
        title: r.title || undefined,
        summary: r.summary || undefined,
        content: r.content || undefined,
        payload: r.payload || undefined,
        metadata: r.metadata,
        tags: r.tags,
        validatedBySchemaLogicalId: r.schema_logical_id || undefined,
        validatedBySchemaRecordId: r.schema_record_id || undefined,
        validatedBySchemaVersion: r.schema_version || undefined,
        validatedBySchemaNamespace: r.schema_namespace || undefined,
        schemaProvenance: r.schema_logical_id && r.schema_record_id && r.schema_version && r.schema_namespace
          ? this.schemaProvenance({ logicalId: r.schema_logical_id, recordId: r.schema_record_id, version: r.schema_version, namespace: r.schema_namespace, metadata: r.schema_metadata ?? undefined })
          : undefined,
        validationStatus: r.schema_logical_id ? 'validated' : 'unvalidated',
        schemaResolution: r.schema_resolution,
        embeddingState: r.embedding_state as 'pending' | 'completed' | 'failed',
        embeddedAt: r.embedded_at || undefined,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
        createdBy: r.created_by,
      })),
      total,
      limit,
      offset,
    };
  }

  /**
   * Update a record (creates a new version).
   */
  async update(logicalId: string, input: UpdateRecordInput, namespace = 'default'): Promise<CreateRecordResult> {
    // Validate logicalId
    if (!logicalId || logicalId.trim() === '') {
      throw new ValidationError('logical_id is required');
    }

    // Content size check
    if (input.content && input.content.length > MAX_EMBEDDING_TEXT_LENGTH) {
      throw new ContentTooLargeError(input.content.length, MAX_EMBEDDING_TEXT_LENGTH);
    }

    const resolvedNamespace = await this.requireNamespace(namespace);

    return this.withRecordWriteRetry((tx) => this.updateInTransaction(tx, logicalId, input, resolvedNamespace, false));
  }

  /**
   * Internal update seam for a caller-owned core unit of work. Retry ownership stays
   * with the public façade because a compound caller must decide whether its whole
   * unit of work is safe to replay.
   *
   * @internal
   */
  async updateInTransaction(
    tx: StorageProviderTx,
    logicalId: string,
    input: UpdateRecordInput,
    namespace = 'default',
    validateNamespace = true,
  ): Promise<CreateRecordResult> {
    if (!logicalId || logicalId.trim() === '') throw new ValidationError('logical_id is required');
    // This check deliberately precedes owner locking and every successor mutation.
    // A temporal request cannot fall through to the legacy Phase 02 version writer.
    if (input.temporalTransition) new TemporalLifecycleService().assertTransitionAllowed(input.temporalTransition);
    if (input.content && input.content.length > MAX_EMBEDDING_TEXT_LENGTH) {
      throw new ContentTooLargeError(input.content.length, MAX_EMBEDDING_TEXT_LENGTH);
    }
    const resolvedNamespace = validateNamespace ? await this.requireNamespace(namespace, tx) : namespace.trim();
    if (input.temporalTransition?.kind === 'record-update-transition') {
      return this.updateTemporalInTransaction(tx, logicalId, input, resolvedNamespace, input.temporalTransition);
    }

    const { result } = await (async () => {
      await this.lockRecordVersionOwner(tx, logicalId, resolvedNamespace);

      const records = await tx.query<{
      logical_id: string;
      namespace: string;
      logical_type: string;
      record_kind: string;
      current_record_id: string;
      latest_version: number;
      title: string | null;
      summary: string | null;
      content: string | null;
      payload: Record<string, unknown> | null;
      metadata: Record<string, unknown>;
      tags: string[];
      schema_logical_id: string | null;
      schema_record_id: string | null;
      schema_version: number | null;
      embedding_state: string;
      embedded_at: string | null;
    }>(
      `SELECT lr.logical_id, lr.namespace, lr.logical_type, lr.record_kind,
              lr.current_record_id, lr.latest_version,
              rv.title, rv.summary, rv.content, rv.payload, rv.metadata, rv.tags,
              rv.embedding_state, rv.embedded_at
       FROM logical_records lr
       JOIN record_versions rv ON rv.record_id = lr.current_record_id AND rv.namespace = lr.namespace
         AND rv.is_current = true
       WHERE lr.logical_id = $1 AND lr.namespace = $2`,
      [logicalId, resolvedNamespace]
    );

      if (records.length === 0) throw new RecordError(VdbErrorCode.NOT_FOUND, `Current version is missing: ${logicalId}`);

      const current = records[0];
      if (input.expectedVersion !== undefined && input.expectedVersion !== current.latest_version) {
        throw new RecordError(
          VdbErrorCode.VERSION_CONFLICT,
          `Version conflict: expected current version ${input.expectedVersion}, but found ${current.latest_version}`
        );
      }
      const newVersion = current.latest_version + 1;
      const newRecordId = this.ids.generateRecordId();
      const now = this.clock.now();

      // Keep lock duration bounded: expensive schema and embedding work occurs
      // after obtaining the serializing lock but before changing row state.

      const nextTitle = input.title ?? current.title ?? null;
    const nextSummary = input.summary ?? current.summary ?? null;
    const nextContent = input.content ?? current.content ?? null;
    const nextPayload = input.payload !== undefined ? input.payload : current.payload ?? null;
    const nextMetadataBase = input.metadata !== undefined ? input.metadata : current.metadata ?? {};
    const nextTags = input.tags !== undefined ? input.tags : current.tags ?? [];
      const nextMetadata = this.withSystemTimestamp(nextMetadataBase, now);

      if (!nextContent && !nextPayload) {
      throw new ValidationError('content or payload is required');
      }

      if (nextContent && nextContent.length > MAX_EMBEDDING_TEXT_LENGTH) {
      throw new ContentTooLargeError(nextContent.length, MAX_EMBEDDING_TEXT_LENGTH);
      }

      const validation = await this.validateAgainstSchema(current.logical_type, current.namespace, {
      title: nextTitle || undefined,
      summary: nextSummary || undefined,
      content: nextContent || undefined,
      payload: nextPayload || undefined,
      metadata: nextMetadata,
      tags: nextTags,
      });

      const embeddingState = 'pending' as const;

      // Mark current version as superseded
      await tx.execute(
        `UPDATE record_versions SET is_current = false, status = 'superseded'
         WHERE logical_id = $1 AND namespace = $2 AND record_id = $3`,
        [logicalId, resolvedNamespace, current.current_record_id]
      );

      // Insert new version
      await tx.execute(
        `INSERT INTO record_versions (
          record_id, logical_id, namespace, logical_type, record_kind, version,
          is_current, status, title, summary, content, payload, metadata, tags,
          schema_logical_id, schema_record_id, schema_version, schema_namespace, schema_resolution,
          evidence_mode, embedding, previous_version_id, change_reason, embedding_state, embedded_at,
          created_at, created_by
        ) VALUES (
          $1, $2, $3, $4, $5, $6, true, 'active', $7, $8, $9, $10, $11, $12,
          $13, $14, $15, $16, $17,
          'none-explicit', $18, $19, $20, $21, $22, $23, $24
        )`,
        [
          newRecordId,
          logicalId,
          current.namespace,
          current.logical_type,
          current.record_kind,
          newVersion,
          nextTitle,
          nextSummary,
          nextContent,
          nextPayload ? JSON.stringify(nextPayload) : null,
          JSON.stringify(nextMetadata),
          nextTags,
          validation.schema?.logicalId || null,
          validation.schema?.recordId || null,
          validation.schema?.version || null,
          validation.schema?.namespace || null,
          validation.resolution,
          null,
          current.current_record_id,
          input.changeReason || null,
          embeddingState,
          null,
          now,
          'cli',
        ]
      );

      // Update logical record
      await tx.execute(
        `UPDATE logical_records
         SET current_record_id = $1, latest_version = $2, updated_at = $3
         WHERE logical_id = $4 AND namespace = $5`,
        [newRecordId, newVersion, now, logicalId, resolvedNamespace]
      );
      // P5A-04: enqueue a queue row for the new version produced by this update.
      await this.enqueueEmbeddingQueueRow(tx, {
        recordId: newRecordId,
        namespace: resolvedNamespace,
        logicalId,
        recordKind: current.record_kind as RecordKind,
      });
      if (this.relationships) await this.relationships.createSystemRelationshipInTransaction(tx, {
        category: 'lineage', relationshipType: 'revisionOf', fromRefType: 'version', fromRefId: newRecordId,
        toRefType: 'version', toRefId: current.current_record_id, reason: `Version ${newVersion} supersedes version ${newVersion - 1}`,
      }, resolvedNamespace, { previousVersion: newVersion - 1, newVersion });
      if (this.journal) await this.journal.appendInTransaction(tx, { namespace: resolvedNamespace, transactionId: `record-version:${newRecordId}`, kind: 'record-version-created', recordRef: { namespace: resolvedNamespace, logicalId, recordId: newRecordId, version: newVersion } });
      return {
        result: {
          logicalId,
          recordId: newRecordId,
          namespace: current.namespace,
          logicalType: current.logical_type,
          version: newVersion,
          embeddingState,
          createdAt: now,
          validatedBySchemaLogicalId: validation.schema?.logicalId,
          validatedBySchemaRecordId: validation.schema?.recordId,
          validatedBySchemaVersion: validation.schema?.version,
          validatedBySchemaNamespace: validation.schema?.namespace,
          schemaProvenance: this.schemaProvenance(validation.schema),
          validationStatus: validation.schema ? 'validated' as const : 'unvalidated' as const,
          schemaResolution: validation.resolution,
        },
      };
    })();


    return result;
  }

  private async updateTemporalInTransaction(
    tx: StorageProviderTx,
    logicalId: string,
    input: UpdateRecordInput,
    namespace: string,
    transition: RecordUpdateTemporalTransitionRequest,
  ): Promise<CreateRecordResult> {
    await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`temporal-namespace:${namespace}`]);
    await this.lockRecordVersionOwner(tx, logicalId, namespace);
    const records = await tx.query<{
      logical_id: string;
      namespace: string;
      logical_type: string;
      record_kind: string;
      current_record_id: string;
      latest_version: number;
      title: string | null;
      summary: string | null;
      content: string | null;
      payload: Record<string, unknown> | null;
      metadata: Record<string, unknown>;
      tags: string[];
    }>(
      `SELECT lr.logical_id, lr.namespace, lr.logical_type, lr.record_kind,
              lr.current_record_id, lr.latest_version,
              rv.title, rv.summary, rv.content, rv.payload, rv.metadata, rv.tags
       FROM logical_records lr
       JOIN record_versions rv ON rv.record_id = lr.current_record_id AND rv.namespace = lr.namespace
         AND rv.is_current = true
       WHERE lr.logical_id = $1 AND lr.namespace = $2`,
      [logicalId, namespace],
    );
    if (records.length === 0) throw new RecordError(VdbErrorCode.NOT_FOUND, `Current version is missing: ${logicalId}`);
    const current = records[0];
    if (input.expectedVersion !== undefined && input.expectedVersion !== current.latest_version) {
      throw new RecordError(
        VdbErrorCode.VERSION_CONFLICT,
        `Version conflict: expected current version ${input.expectedVersion}, but found ${current.latest_version}`,
      );
    }

    const incidents = await new TemporalIncidentSegmentRepository().listForRecordVersionInTransaction(tx, namespace, current.current_record_id);
    const decisions = validateRelationshipTransitionManifest(incidents, transition.decisions);
    await assertTemporalPolicyOwnersCompatibleInTransaction(tx, namespace, incidents.map((incident) => ({ definitionLogicalId: incident.definitionLogicalId, definitionRecordId: incident.definitionRecordId, moduleId: incident.moduleId, moduleVersion: incident.moduleVersion })));
    await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`temporal-projection:${namespace}:${transition.projectionName}`]);

    const newVersion = current.latest_version + 1;
    const newRecordId = this.ids.generateRecordId();
    const now = this.clock.now();
    const nextTitle = input.title ?? current.title ?? null;
    const nextSummary = input.summary ?? current.summary ?? null;
    const nextContent = input.content ?? current.content ?? null;
    const nextPayload = input.payload !== undefined ? input.payload : current.payload ?? null;
    const nextMetadataBase = input.metadata !== undefined ? input.metadata : current.metadata ?? {};
    const nextTags = input.tags !== undefined ? input.tags : current.tags ?? [];
    const nextMetadata = this.withSystemTimestamp(nextMetadataBase, now);
    if (!nextContent && !nextPayload) throw new ValidationError('content or payload is required');
    if (nextContent && nextContent.length > MAX_EMBEDDING_TEXT_LENGTH) throw new ContentTooLargeError(nextContent.length, MAX_EMBEDDING_TEXT_LENGTH);
    const validation = await this.validateAgainstSchema(current.logical_type, current.namespace, {
      title: nextTitle || undefined,
      summary: nextSummary || undefined,
      content: nextContent || undefined,
      payload: nextPayload || undefined,
      metadata: nextMetadata,
      tags: nextTags,
    });

    const embeddingState = 'pending' as const;
    await tx.execute(
      `UPDATE record_versions SET is_current = false, status = 'superseded'
       WHERE logical_id = $1 AND namespace = $2 AND record_id = $3`,
      [logicalId, namespace, current.current_record_id],
    );
    await tx.execute(
      `INSERT INTO record_versions (
        record_id, logical_id, namespace, logical_type, record_kind, version,
        is_current, status, title, summary, content, payload, metadata, tags,
        schema_logical_id, schema_record_id, schema_version, schema_namespace, schema_resolution,
        evidence_mode, embedding, previous_version_id, change_reason, embedding_state, embedded_at,
        created_at, created_by
      ) VALUES (
        $1, $2, $3, $4, $5, $6, true, 'active', $7, $8, $9, $10, $11, $12,
        $13, $14, $15, $16, $17,
        'none-explicit', $18, $19, $20, $21, $22, $23, $24
      )`,
      [
        newRecordId,
        logicalId,
        current.namespace,
        current.logical_type,
        current.record_kind,
        newVersion,
        nextTitle,
        nextSummary,
        nextContent,
        nextPayload ? JSON.stringify(nextPayload) : null,
        JSON.stringify(nextMetadata),
        nextTags,
        validation.schema?.logicalId || null,
        validation.schema?.recordId || null,
        validation.schema?.version || null,
        validation.schema?.namespace || null,
        validation.resolution,
        null,
        current.current_record_id,
        input.changeReason || null,
        embeddingState,
        null,
        now,
        'cli',
      ],
    );
    await tx.execute(
      `UPDATE logical_records
       SET current_record_id = $1, latest_version = $2, updated_at = $3
       WHERE logical_id = $4 AND namespace = $5`,
      [newRecordId, newVersion, now, logicalId, namespace],
    );
    if (this.relationships) {
      await this.relationships.createSystemRelationshipInTransaction(
        tx,
        {
          category: 'lineage', relationshipType: 'revisionOf', fromRefType: 'version', fromRefId: newRecordId,
          toRefType: 'version', toRefId: current.current_record_id, reason: `Version ${newVersion} supersedes version ${newVersion - 1}`,
        },
        namespace,
        { previousVersion: newVersion - 1, newVersion },
      );
    }

    const temporalRepository = new TemporalPostgresRepository(this.storage);
    await temporalRepository.appendRecordTemporalRevisionInTransaction(tx, {
      recordId: newRecordId,
      revisionOrdinal: 1,
      validTime: transition.validTime,
      txFrom: now,
    });

    const relationshipWriter = this.relationships ?? new RelationshipService(this.storage, this.ids, this.clock);
    const incidentByLogicalRelationshipId = new Map(incidents.map((incident) => [incident.logicalRelationshipId, incident]));
    const transitions: TemporalLifecycleTransitionWrite[] = [];
    const queuedRecompute: Array<{ segmentId: string; policyDigest: string; logicalRelationshipId: string }> = [];
    for (const decision of decisions) {
      const incident = incidentByLogicalRelationshipId.get(decision.logicalRelationshipId);
      if (!incident) throw new Error(`TEMPORAL_INCIDENT_POLICY_INVALID:${decision.logicalRelationshipId}`);
      if (decision.action === 'do-not-carry') continue;
      if (decision.action === 'queue-recompute') {
        queuedRecompute.push({ logicalRelationshipId: incident.logicalRelationshipId, segmentId: incident.segmentId, policyDigest: incident.policyDigest });
        continue;
      }
      const successorSourceRecordId = incident.sourceRecordId === current.current_record_id ? newRecordId : incident.sourceRecordId;
      const successorTargetRecordId = incident.targetRecordId === current.current_record_id ? newRecordId : incident.targetRecordId;
      const relationship = await relationshipWriter.createDirectInTransaction(tx, {
        category: incident.category,
        relationshipType: incident.relationshipType,
        fromRefType: 'record',
        fromRefId: incident.sourceLogicalId,
        toRefType: 'record',
        toRefId: incident.targetLogicalId,
        reason: decision.action === 're-specify' ? (decision.reSpecification?.reason ?? input.changeReason ?? undefined) : input.changeReason,
        metadata: {
          ...incident.relationshipMetadata,
          ...(decision.action === 're-specify' ? decision.reSpecification?.metadata : {}),
          temporalTransition: {
            kind: 'record-update-transition',
            action: decision.action,
            predecessorRelationshipId: incident.relationshipId,
            predecessorSegmentId: incident.segmentId,
            baseRecordId: current.current_record_id,
            successorRecordId: newRecordId,
            correlationId: transition.correlationId,
            reason: decision.reason,
            effectivePolicyDigest: incident.effectivePolicyDigest,
          },
        },
        logicalRelationshipId: incident.logicalRelationshipId,
        predecessorRelationshipId: incident.relationshipId,
        fromLogicalId: incident.sourceLogicalId,
        toLogicalId: incident.targetLogicalId,
        fromRecordId: successorSourceRecordId,
        toRecordId: successorTargetRecordId,
        definitionLogicalId: incident.definitionLogicalId,
        definitionRecordId: incident.definitionRecordId,
        definitionSource: incident.definitionSource,
        moduleId: incident.moduleId,
        endpointResolution: 'resolved',
      }, namespace, transition.actor.id);
      const segmentId = this.ids.generate('seg_');
      const revisionId = this.ids.generate('trev_');
      const eventId = this.ids.generate('tev_');
      const policy = incident.policyJson as { carryPolicy: 'always' | 'untilInvalidated' | 'revalidate' | 'recompute' | 'never'; dependencySelectors?: { source?: readonly string[]; target?: readonly string[] } };
      transitions.push({
        predecessorSegmentId: incident.segmentId,
        segment: {
          segmentId,
          canonicalRelationshipId: relationship.relationshipId,
          representation: incident.representation,
          namespace,
          predicate: incident.relationshipType,
          category: incident.category,
          sourceRecordId: successorSourceRecordId,
          targetRecordId: successorTargetRecordId,
          definitionRecordId: incident.definitionRecordId,
          policy,
          policyDigest: incident.policyDigest.startsWith('sha256:') ? incident.policyDigest : policyDigest(policy),
          inheritedFromSegmentId: incident.segmentId,
        },
        revision: {
          revisionId,
          segmentId,
          ordinal: 1,
          state: 'active',
          supportStatus: decision.action === 'carry' ? 'inherited-verified' : 'direct',
          validTime: transition.validTime,
          txFrom: now,
          actor: transition.actor,
        },
        event: {
          eventId,
          namespace,
          segmentId,
          revisionId,
          kind: 'transition',
          actor: transition.actor,
          correlationId: transition.correlationId,
          createdAt: now,
          receipt: {
            kind: 'record-update-transition',
            action: decision.action,
            logicalRelationshipId: incident.logicalRelationshipId,
            predecessorRelationshipId: incident.relationshipId,
            predecessorSegmentId: incident.segmentId,
            baseRecordId: current.current_record_id,
            successorRecordId: newRecordId,
            effectivePolicyDigest: incident.effectivePolicyDigest,
          },
        },
      });
    }

    const coordinator = new TemporalLifecycleTransactionCoordinator(this.storage);
    await coordinator.executeManyInTransaction(tx, {
      writeCandidateRecord: async () => {},
      transitions,
      acknowledgeProjection: async (ackTx, sourceSequences) => {
        const sourceSequence = sourceSequences.length > 0
          ? maxSourceSequence(sourceSequences)
          : await this.currentLifecycleSourceSequenceInTransaction(ackTx, namespace);
        for (const queued of queuedRecompute) {
          const workId = this.ids.generate('pwork_');
          const idempotencyKey = `recompute:${newRecordId}:${queued.logicalRelationshipId}:${queued.segmentId}`;
          await ackTx.execute(
            'INSERT INTO projection_work (work_id,namespace,segment_id,policy_digest,source_sequence,work_kind,status,idempotency_key,created_at,completed_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
            [workId, namespace, queued.segmentId, queued.policyDigest, sourceSequence, 'recompute', 'pending', idempotencyKey, now, null],
          );
        }
        await ackTx.execute(
          "INSERT INTO projection_watermarks (namespace,projection_name,source_sequence,status,updated_at) VALUES ($1,$2,$3,'current',$4) ON CONFLICT (namespace,projection_name) DO UPDATE SET source_sequence=EXCLUDED.source_sequence,status=EXCLUDED.status,updated_at=EXCLUDED.updated_at",
          [namespace, transition.projectionName, sourceSequence, now],
        );
      },
    });

    // P5A-04: enqueue a queue row for the new version produced by this temporal update.
    await this.enqueueEmbeddingQueueRow(tx, {
      recordId: newRecordId,
      namespace,
      logicalId,
      recordKind: current.record_kind as RecordKind,
    });

    return {
      logicalId,
      recordId: newRecordId,
      namespace: current.namespace,
      logicalType: current.logical_type,
      version: newVersion,
      embeddingState,
      createdAt: now,
      validatedBySchemaLogicalId: validation.schema?.logicalId,
      validatedBySchemaRecordId: validation.schema?.recordId,
      validatedBySchemaVersion: validation.schema?.version,
      validatedBySchemaNamespace: validation.schema?.namespace,
      schemaProvenance: this.schemaProvenance(validation.schema),
      validationStatus: validation.schema ? 'validated' as const : 'unvalidated' as const,
      schemaResolution: validation.resolution,
    };
  }

  private async currentLifecycleSourceSequenceInTransaction(tx: StorageProviderTx, namespace: string): Promise<string> {
    const rows = await tx.query<{ source_sequence: string }>('SELECT COALESCE(MAX(source_sequence), 0) AS source_sequence FROM relationship_lifecycle_events WHERE namespace = $1', [namespace]);
    return String(rows[0]?.source_sequence ?? '0');
  }

  /**
   * Soft-delete a record (marks current version as deleted).
   */
  async delete(logicalId: string, namespace = 'default'): Promise<void> {
    if (!logicalId || logicalId.trim() === '') {
      throw new ValidationError('logical_id is required');
    }

    const resolvedNamespace = await this.requireNamespace(namespace);
    await this.withRecordWriteRetry((tx) => this.deleteInTransaction(tx, logicalId, resolvedNamespace, false));
  }

  /** @internal */
  async deleteInTransaction(tx: StorageProviderTx, logicalId: string, namespace = 'default', validateNamespace = true): Promise<void> {
    if (!logicalId || logicalId.trim() === '') throw new ValidationError('logical_id is required');
    const resolvedNamespace = validateNamespace ? await this.requireNamespace(namespace, tx) : namespace.trim();
    const owner = await this.lockRecordVersionOwner(tx, logicalId, resolvedNamespace);
    const dependencies = await tx.query<{ dependency: string; count: number }>(
      `SELECT dependency, count(*)::int AS count FROM (
         SELECT 'assertion_source' AS dependency FROM relationship_assertions WHERE source_namespace = $1 AND source_logical_id = $2 AND source_record_id = $3
         UNION ALL SELECT 'assertion_target' FROM relationship_assertions WHERE target_namespace = $1 AND target_logical_id = $2 AND target_record_id = $3
         UNION ALL SELECT 'assertion_evidence' FROM assertion_evidence_refs WHERE evidence_namespace = $1 AND evidence_logical_id = $2 AND evidence_record_id = $3
       ) retained GROUP BY dependency ORDER BY dependency`,
      [resolvedNamespace, logicalId, owner.current_record_id],
    );
    if (dependencies.length > 0) {
      throw new RetentionDependencyError({ namespace: resolvedNamespace, logicalId, recordId: owner.current_record_id, dependencies: Object.fromEntries(dependencies.map(({ dependency, count }) => [dependency, count])) });
    }
    await this.validateRecordLifecycle(tx, 'record-delete', logicalId, resolvedNamespace, owner.current_record_id);
    await tx.execute(
      `UPDATE record_versions SET is_current = false
       WHERE logical_id = $1 AND namespace = $2 AND record_id = $3`,
      [logicalId, resolvedNamespace, owner.current_record_id]
    );
  }

  /**
   * Restore a deleted record (marks most recent active version as current).
   */
  async restore(logicalId: string, namespace = 'default'): Promise<void> {
    if (!logicalId || logicalId.trim() === '') {
      throw new ValidationError('logical_id is required');
    }

    const resolvedNamespace = await this.requireNamespace(namespace);
    await this.withRecordWriteRetry((tx) => this.restoreInTransaction(tx, logicalId, resolvedNamespace, false));
  }

  /** @internal */
  async restoreInTransaction(tx: StorageProviderTx, logicalId: string, namespace = 'default', validateNamespace = true): Promise<void> {
    if (!logicalId || logicalId.trim() === '') throw new ValidationError('logical_id is required');
    const resolvedNamespace = validateNamespace ? await this.requireNamespace(namespace, tx) : namespace.trim();
    const now = this.clock.now();
    const owner = await this.lockRecordVersionOwner(tx, logicalId, resolvedNamespace);
      // Select the candidate after the canonical owner lock so a concurrent
      // update/delete cannot change the restoration decision underneath us.
      const versions = await tx.query<{ record_id: string }>(
        `SELECT record_id FROM record_versions
         WHERE logical_id = $1 AND namespace = $2 AND status = 'active'
         ORDER BY version DESC LIMIT 1`,
        [logicalId, resolvedNamespace]
      );
      if (versions.length === 0) {
        throw new RecordError(VdbErrorCode.NOT_FOUND, 'No active version to restore');
      }
      await this.validateRecordLifecycle(tx, 'record-restore', logicalId, resolvedNamespace, owner.current_record_id, versions[0].record_id);
      // Mark current as not current
      await tx.execute(
        `UPDATE record_versions SET is_current = false WHERE logical_id = $1 AND namespace = $2`,
        [logicalId, resolvedNamespace]
      );

      // Restore the version
      await tx.execute(
        `UPDATE record_versions SET is_current = true, status = 'active'
         WHERE logical_id = $1 AND namespace = $2 AND record_id = $3`,
        [logicalId, resolvedNamespace, versions[0].record_id]
      );

      // Update logical record's current_record_id
      await tx.execute(
        `UPDATE logical_records SET current_record_id = $1, updated_at = $2
         WHERE logical_id = $3 AND namespace = $4`,
        [versions[0].record_id, now, logicalId, resolvedNamespace]
      );
  }

  private async validateRecordLifecycle(tx: StorageProviderTx, operation: 'record-delete' | 'record-restore', logicalId: string, namespace: string, currentRecordId: string, candidateRecordId = currentRecordId): Promise<void> {
    if (!this.domainValidationRunner) return;
    const view = this.validationTransactions.create(tx);
    const refs = await tx.query<{ record_id: string; version: number }>('SELECT record_id, version FROM record_versions WHERE namespace = $1 AND logical_id = $2 AND record_id = ANY($3)', [namespace, logicalId, [...new Set([currentRecordId, candidateRecordId])]]);
    const versionByRecordId = new Map(refs.map((ref) => [ref.record_id, ref.version]));
    const currentVersion = versionByRecordId.get(currentRecordId); const candidateVersion = versionByRecordId.get(candidateRecordId);
    if (currentVersion === undefined || candidateVersion === undefined) throw new RecordNotFoundError(logicalId);
    const current = await view.getRecord({ namespace, logicalId, recordId: currentRecordId, version: currentVersion });
    const candidate = candidateRecordId === currentRecordId ? current : await view.getRecord({ namespace, logicalId, recordId: candidateRecordId, version: candidateVersion });
    if (!current || !candidate) throw new RecordNotFoundError(logicalId);
    const result = await this.domainValidationRunner.validateMutation(view, { operation, actorId: 'cli', namespace, dryRun: false, record: { logical: { namespace, logicalId }, current: { namespace, logicalId, recordId: current.recordId, version: current.version }, candidate: { namespace, logicalId, recordId: candidate.recordId, version: candidate.version }, logicalType: current.logicalType, status: candidate.status, changedFields: [] } });
    if (result.hasBlockingViolations) throw new DomainValidationError({ violations: result.violations, executedValidatorIds: result.executedValidatorIds, operation });
  }

  /**
   * Get version history for a record.
   */
  async getHistory(logicalId: string, namespace = 'default'): Promise<RecordVersion[]> {
    if (!logicalId || logicalId.trim() === '') {
      throw new ValidationError('logical_id is required');
    }

    const resolvedNamespace = await this.requireNamespace(namespace);
    const records = await this.storage.query<{ latest_version: number }>(
      `SELECT latest_version FROM logical_records WHERE logical_id = $1 AND namespace = $2`,
      [logicalId, resolvedNamespace]
    );

    if (records.length === 0) {
      throw new RecordNotFoundError(logicalId);
    }

    const versions = await this.storage.query<{
      record_id: string;
      logical_id: string;
      namespace: string;
      logical_type: string;
      record_kind: string;
      version: number;
      is_current: boolean;
      status: string;
      title: string | null;
      summary: string | null;
      content: string | null;
      payload: Record<string, unknown> | null;
      metadata: Record<string, unknown>;
      tags: string[];
      schema_logical_id: string | null;
      schema_record_id: string | null;
      schema_version: number | null;
      schema_namespace: string | null;
      schema_metadata: Record<string, unknown> | null;
      schema_resolution: 'local' | 'default-fallback' | 'none';
      change_reason: string | null;
      embedding_state: string;
      embedded_at: string | null;
      created_at: string;
      created_by: string;
    }>(
      `SELECT rv.*, schema.metadata AS schema_metadata
       FROM record_versions rv
       LEFT JOIN record_versions schema ON schema.record_id = rv.schema_record_id AND schema.namespace = rv.schema_namespace
       WHERE rv.logical_id = $1 AND rv.namespace = $2
       ORDER BY rv.version DESC`,
      [logicalId, resolvedNamespace]
    );

    return versions.map((v) => ({
      recordId: v.record_id,
      logicalId: v.logical_id,
      namespace: v.namespace,
      logicalType: v.logical_type,
      recordKind: v.record_kind as RecordKind,
      version: v.version,
      isCurrent: v.is_current,
      status: v.status as 'active' | 'deleted' | 'superseded' | 'draft',
      title: v.title || undefined,
      summary: v.summary || undefined,
      content: v.content || undefined,
      payload: v.payload || undefined,
      metadata: v.metadata,
      tags: v.tags,
      validatedBySchemaLogicalId: v.schema_logical_id || undefined,
      validatedBySchemaRecordId: v.schema_record_id || undefined,
      validatedBySchemaVersion: v.schema_version || undefined,
      validatedBySchemaNamespace: v.schema_namespace || undefined,
      schemaProvenance: v.schema_logical_id && v.schema_record_id && v.schema_version && v.schema_namespace
        ? this.schemaProvenance({ logicalId: v.schema_logical_id, recordId: v.schema_record_id, version: v.schema_version, namespace: v.schema_namespace, metadata: v.schema_metadata ?? undefined })
        : undefined,
      schemaResolution: v.schema_resolution,
      changeReason: v.change_reason || undefined,
      embeddingState: v.embedding_state as 'pending' | 'completed' | 'failed',
      embeddedAt: v.embedded_at || undefined,
      createdAt: v.created_at,
      createdBy: v.created_by,
      previousVersionId: (v as { previous_version_id?: string | null }).previous_version_id || undefined,
    }));
  }

  /** Return a bounded, cycle-safe graph of version and explicit lineage edges. */
  async getLineage(logicalId: string, options: LineageOptions = {}, namespace = 'default'): Promise<LineageResult> {
    if (!logicalId?.trim()) throw new ValidationError('logical_id is required');
    const depth = options.depth ?? DEFAULT_LINEAGE_DEPTH;
    if (!Number.isInteger(depth) || depth < 1) throw new ValidationError('depth must be >= 1');
    const resolvedNamespace = await this.requireNamespace(namespace);
    const seed = await this.getHistory(logicalId, resolvedNamespace);
    const nodes = new Map<string, LineageNode>();
    const addVersion = (v: RecordVersion) => nodes.set(v.recordId, { recordId: v.recordId, logicalId: v.logicalId, version: v.version, status: v.status, isCurrent: v.isCurrent, previousVersionId: v.previousVersionId });
    seed.forEach(addVersion);
    const edges = new Map<string, LineageEdge>();
    let frontier = new Set<string>([logicalId, ...seed.map((v) => v.recordId)]);
    const visited = new Set<string>();
    const normalize = (type: string) => type === 'previous_version' ? 'previous-version' : type;
    for (let hop = 0; hop < depth && frontier.size; hop++) {
      const refs = [...frontier].filter((ref) => !visited.has(ref));
      refs.forEach((ref) => visited.add(ref));
      if (!refs.length) break;
      const relationships = await this.storage.query<{ relationship_type: string; from_ref_id: string; to_ref_id: string; created_at: string }>(
        `SELECT relationship_type, from_ref_id, to_ref_id, created_at FROM relationships WHERE namespace = $1 AND category = 'lineage' AND (from_ref_id = ANY($2) OR to_ref_id = ANY($2))`,
        [resolvedNamespace, refs]
      );
      const discovered = new Set<string>();
      for (const row of relationships) {
        discovered.add(row.from_ref_id); discovered.add(row.to_ref_id);
      }
      const unknownIds = [...discovered].filter((id) => !nodes.has(id));
      if (unknownIds.length) {
        const rows = await this.storage.query<{ record_id: string; logical_id: string; version: number; status: string; is_current: boolean; previous_version_id: string | null }>(
          `SELECT record_id, logical_id, version, status, is_current, previous_version_id FROM record_versions WHERE namespace = $1 AND record_id = ANY($2)`, [resolvedNamespace, unknownIds]
        );
        for (const row of rows) nodes.set(row.record_id, { recordId: row.record_id, logicalId: row.logical_id, version: row.version, status: row.status as LineageNode['status'], isCurrent: row.is_current, previousVersionId: row.previous_version_id || undefined });
      }
      // A legacy/user logical-ID endpoint is anchored to the version current when the
      // relationship was created. It must not silently drift to a later current version.
      const logicalRefs = [...discovered].filter((id) => !nodes.has(id));
      const logicalVersions = logicalRefs.length
        ? await this.storage.query<{ record_id: string; logical_id: string; version: number; status: string; is_current: boolean; previous_version_id: string | null; created_at: string }>(
          `SELECT record_id, logical_id, version, status, is_current, previous_version_id, created_at FROM record_versions WHERE namespace = $1 AND logical_id = ANY($2) ORDER BY logical_id, version DESC`, [resolvedNamespace, logicalRefs]
        )
        : [];
      const versionsByLogicalId = new Map<string, typeof logicalVersions>();
      for (const version of logicalVersions) versionsByLogicalId.set(version.logical_id, [...(versionsByLogicalId.get(version.logical_id) ?? []), version]);
      const resolveEndpoint = (ref: string, createdAt: string): string | undefined => {
        if (nodes.has(ref)) return ref;
        // Pre-canonical rows did not record enough information to recover an exact
        // source version. Preserve their historic display behavior only for the
        // requested root; all newly written lineage uses physical version IDs.
        if (ref === logicalId) return seed.find((node) => node.isCurrent)?.recordId;
        const candidate = versionsByLogicalId.get(ref)?.find((version) => new Date(version.created_at) <= new Date(createdAt));
        if (!candidate) return undefined;
        nodes.set(candidate.record_id, { recordId: candidate.record_id, logicalId: candidate.logical_id, version: candidate.version, status: candidate.status as LineageNode['status'], isCurrent: candidate.is_current, previousVersionId: candidate.previous_version_id || undefined });
        return candidate.record_id;
      };
      for (const row of relationships) {
        const from = resolveEndpoint(row.from_ref_id, row.created_at);
        const to = resolveEndpoint(row.to_ref_id, row.created_at);
        if (!from || !to) continue; // Never emit an edge whose endpoint is absent from nodes.
        const type = normalize(row.relationship_type);
        edges.set(`${type}\u0000${from}\u0000${to}`, { type, from, to });
      }
      frontier = new Set([...discovered].filter((id) => !visited.has(id)));
    }
    const activeIds = new Set([...nodes.values()].filter((node) => !options.activeOnly || node.status === 'active').map((node) => node.recordId));
    const visibleNodes = [...nodes.values()]
      .filter((node) => activeIds.has(node.recordId))
      .map((node) => node.previousVersionId && !activeIds.has(node.previousVersionId)
        ? { ...node, previousVersionId: undefined, previousVersionPruned: true }
        : node)
      .sort((a, b) => (a.version ?? Number.MAX_SAFE_INTEGER) - (b.version ?? Number.MAX_SAFE_INTEGER) || a.recordId.localeCompare(b.recordId));
    return {
      logicalId,
      nodes: visibleNodes,
      edges: [...edges.values()].filter((edge) => activeIds.has(edge.from) && activeIds.has(edge.to)),
    };
  }

  private withSystemTimestamp(metadata: Record<string, unknown> | undefined, now: string): Record<string, unknown> {
    return { ...(metadata ?? {}), timestamp: now };
  }
}

function omitUndefined<T extends Record<string, unknown>>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, child]) => child !== undefined)) as T;
}

function maxSourceSequence(values: readonly string[]): string {
  if (values.length === 0) return '0';
  let max = BigInt(values[0] ?? '0');
  for (let index = 1; index < values.length; index += 1) {
    const value = BigInt(values[index] ?? '0');
    if (value > max) max = value;
  }
  return max.toString();
}
