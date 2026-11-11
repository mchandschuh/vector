import { classifyPostgresError, isRetryablePostgresError, VdbErrorCode } from '../contracts/ErrorMapper.js';
import type { Clock } from '../contracts/Clock.js';
import type { IdGenerator } from '../contracts/IdGenerator.js';
import type { StorageProvider, StorageProviderTx } from '../contracts/StorageProvider.js';
import { NamespaceNotFoundError } from '../namespaces/NamespaceService.js';
import { SchemaValidator } from './SchemaValidator.js';
import { SchemaRevalidationService } from './SchemaRevalidationService.js';
import type { TemporalTransitionRequest } from '../temporal/TemporalLifecycleService.js';
import { TemporalLifecycleService } from '../temporal/TemporalLifecycleService.js';

const DEFAULT_SCHEMA_DIALECT = 'https://json-schema.org/draft/2020-12/schema';
const SCHEMA_META_LOGICAL_ID = 'schema_schema';
const DEFAULT_SCHEMA_NAMESPACE = 'default';

export interface SchemaPayload {
  targetLogicalType: string;
  schemaFormat: 'json-schema';
  schemaDialect: string;
  jsonSchema: Record<string, unknown>;
  embedding?: {
    template?: string;
    excludeFields?: string[];
    maxChars?: number;
  };
}

export interface SchemaRecord {
  logicalId: string;
  recordId: string;
  namespace: string;
  version: number;
  isCurrent: boolean;
  status: 'active' | 'deleted' | 'superseded' | 'draft';
  title?: string;
  summary?: string;
  content?: string;
  payload: SchemaPayload;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt?: string;
  createdBy: string;
}

export interface RegisterSchemaInput {
  namespace: string;
  targetLogicalType: string;
  jsonSchema: Record<string, unknown>;
  logicalId?: string;
  title?: string;
  summary?: string;
  content?: string;
  schemaDialect?: string;
  metadata?: Record<string, unknown>;
  embedding?: SchemaPayload['embedding'];
  /** Internal protected-bootstrap bridge for replacing the pre-self-hosting meta-schema. */
  bootstrapMetaSchema?: boolean;
  /** Core-only marker; schema successors are unavailable until lifecycle composition exists. */
  temporalTransition?: TemporalTransitionRequest;
}

export interface RegisterSchemaResult {
  logicalId: string;
  recordId: string;
  namespace: string;
  targetLogicalType: string;
  version: number;
  createdAt: string;
}

export interface SchemaRevalidationReportRecord {
  reportId: string;
  schemaLogicalId: string;
  candidateSchemaRecordId?: string;
  namespace: string;
  targetLogicalType: string;
  scanned: number;
  valid: number;
  invalid: number;
  outcome: 'compatible' | 'incompatible';
  reportedAt: string;
  findings: Array<{
    recordId: string;
    logicalId: string;
    recordVersion: number;
    disposition: 'quarantined';
    errors: unknown;
  }>;
}

export class SchemaNotFoundError extends Error {
  readonly code = VdbErrorCode.SCHEMA_NOT_FOUND;

  constructor(message: string) {
    super(message);
    this.name = 'SchemaNotFoundError';
  }
}

export class SchemaServiceValidationError extends Error {
  readonly code = VdbErrorCode.SCHEMA_VALIDATION_FAILED;

  constructor(message: string) {
    super(message);
    this.name = 'SchemaServiceValidationError';
  }
}

/** A distinct logical ID attempted to claim an already governed schema target. */
export class SchemaTargetBindingExistsError extends Error {
  readonly code = VdbErrorCode.ALREADY_EXISTS;
  readonly details: { namespace: string; targetLogicalType: string; conflict: 'CURRENT_SCHEMA_TARGET_BINDING' };

  constructor(namespace: string, targetLogicalType: string) {
    super(`A current schema already governs '${targetLogicalType}' in namespace '${namespace}'.`);
    this.name = 'SchemaTargetBindingExistsError';
    this.details = { namespace, targetLogicalType, conflict: 'CURRENT_SCHEMA_TARGET_BINDING' };
  }
}

export class SchemaModuleCompatibilityError extends Error {
  readonly code = VdbErrorCode.SCHEMA_VALIDATION_FAILED;
  constructor(readonly details: { readonly schemaLogicalId: string; readonly schemaNamespace: string; readonly requestedNamespace: string; readonly moduleId: string; readonly schemaModuleVersion?: string; readonly installationModuleVersion?: string; readonly reason: 'module-not-active' | 'module-version-mismatch' | 'module-schema-cannot-fallback' }) {
    super(`Module-owned schema '${details.schemaLogicalId}' is not eligible for resolution in namespace '${details.requestedNamespace}'.`);
    this.name = 'SchemaModuleCompatibilityError';
  }
}

export class SchemaService {
  constructor(
    private readonly storage: StorageProvider,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly revalidation = new SchemaRevalidationService(storage)
  ) {}

  private readonly validator = new SchemaValidator();

  private isSchemaTargetUniqueViolation(error: unknown): boolean {
    const postgres = classifyPostgresError(error);
    return postgres?.kind === 'unique' && postgres.constraint === 'uq_current_managed_schema_target_per_namespace';
  }

  private async withSchemaTargetWriteRetry<T>(
    namespace: string,
    targetLogicalType: string,
    work: (tx: StorageProviderTx) => Promise<T>,
  ): Promise<T> {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      try {
        return await this.storage.withTransaction(async (tx) => {
          await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`schema-target:${namespace}:${targetLogicalType}`]);
          return work(tx);
        });
      } catch (error) {
        if (this.isSchemaTargetUniqueViolation(error)) {
          throw new SchemaTargetBindingExistsError(namespace, targetLogicalType);
        }
        if (!isRetryablePostgresError(error)) throw error;
        if (attempt === 3) {
          const concurrent = new Error('Schema target was modified concurrently; retry the operation.') as Error & { code: string };
          concurrent.code = VdbErrorCode.CONCURRENT_MODIFICATION;
          throw concurrent;
        }
        await new Promise<void>((resolve) => setTimeout(resolve, 25 * (attempt + 1)));
      }
    }
    throw new Error('Unreachable schema target retry state.');
  }

  private async requireNamespace(namespace?: string): Promise<string> {
    const normalized = namespace?.trim() || 'default';
    const rows = await this.storage.query<{ name: string }>(
      'SELECT name FROM namespaces WHERE name = $1',
      [normalized]
    );
    if (rows.length === 0) {
      throw new NamespaceNotFoundError(normalized);
    }
    return normalized;
  }

  async register(input: RegisterSchemaInput): Promise<RegisterSchemaResult> {
    if (input.temporalTransition) new TemporalLifecycleService().assertTransitionAllowed(input.temporalTransition);
    this.validateRegisterInput(input);

    const namespace = input.namespace.trim();
    await this.requireNamespace(namespace);
    const targetLogicalType = input.targetLogicalType.trim();
    if (input.schemaDialect && input.schemaDialect !== DEFAULT_SCHEMA_DIALECT) {
      throw new SchemaServiceValidationError(`Unsupported schema dialect: ${input.schemaDialect}`);
    }
    if (input.jsonSchema.$schema && input.jsonSchema.$schema !== DEFAULT_SCHEMA_DIALECT) {
      throw new SchemaServiceValidationError(`Schema $schema must be ${DEFAULT_SCHEMA_DIALECT}`);
    }
    try {
      this.validator.assertCompilable(input.jsonSchema);
    } catch (error) {
      throw new SchemaServiceValidationError(`Invalid JSON Schema: ${error instanceof Error ? error.message : String(error)}`);
    }
    const now = this.clock.now();
    const payload = this.buildPayload(input);
    const metadata = this.withSystemTimestamp(input.metadata, now);
    await this.assertSchemaRecordConformsToMetaSchema({
      logicalId: input.logicalId?.trim(),
      namespace,
      allowLegacyMetaSchemaBridge: input.bootstrapMetaSchema === true,
      title: input.title ?? `${targetLogicalType} schema`,
      summary: input.summary,
      content: input.content ?? `Schema for ${targetLogicalType} records`,
      payload,
      metadata,
    });

    const explicit = input.logicalId?.trim();
    // This preflight is for compatibility reporting only. The selector lock
    // below remains the sole authority for deciding the durable binding.
    const preflight = explicit
      ? await this.findByLogicalId(explicit, namespace)
      : await this.findCurrentByTargetType(targetLogicalType, namespace);
    const candidateLogicalId = explicit || preflight?.logicalId || `schema_${targetLogicalType.replace(/[^a-zA-Z0-9_]/g, '_')}_${this.ids.generate()}`;
    const candidateRecordId = this.ids.generateRecordId();
    await this.revalidation.assertCompatible({ schemaLogicalId: candidateLogicalId, schemaRecordId: candidateRecordId, namespace, payload, reportedAt: now });

    return this.withSchemaTargetWriteRetry(namespace, targetLogicalType, async (tx) => {
      const existing = await this.findCurrentByTargetTypeInTransaction(tx, targetLogicalType, namespace);
      if (existing && explicit && explicit !== existing.logicalId) {
        throw new SchemaTargetBindingExistsError(namespace, targetLogicalType);
      }

      const logicalId = existing?.logicalId ?? candidateLogicalId;
      const recordId = candidateRecordId;
      const version = (existing?.latestVersion ?? 0) + 1;
      if (existing) {
        await this.markCurrentSuperseded(tx, existing.logicalId, existing.currentRecordId);
      } else {
        await tx.execute(
          `INSERT INTO logical_records (
            logical_id, namespace, logical_type, record_kind, current_record_id,
            latest_version, created_at, created_by, updated_at
          ) VALUES ($1, $2, 'schema', 'system', $3, 1, $4, $5, $4)`,
          [logicalId, namespace, recordId, now, 'cli']
        );
      }
      await this.insertSchemaVersion(tx, {
        recordId, logicalId, namespace, version,
        previousVersionId: existing?.currentRecordId ?? null,
        title: input.title ?? `${targetLogicalType} schema`, summary: input.summary,
        content: input.content ?? `Schema for ${targetLogicalType} records`, payload, metadata, now,
      });
      if (existing) {
        await tx.execute(
          `UPDATE logical_records
           SET current_record_id = $1, latest_version = $2, updated_at = $3
           WHERE logical_id = $4 AND namespace = $5`,
          [recordId, version, now, logicalId, namespace]
        );
      }
      return { logicalId, recordId, namespace, targetLogicalType, version, createdAt: now };
    });
  }

  async list(namespace = 'default'): Promise<SchemaRecord[]> {
    const resolvedNamespace = await this.requireNamespace(namespace);
    const params: unknown[] = [];
    const where: string[] = [`lr.logical_type = 'schema'`, 'rv.is_current = true'];

    params.push(resolvedNamespace);
    where.push(`lr.namespace = $${params.length}`);

    const rows = await this.storage.query<{
      logical_id: string;
      current_record_id: string;
      namespace: string;
      latest_version: number;
      updated_at: string;
      created_at: string;
      created_by: string;
      is_current: boolean;
      status: string;
      title: string | null;
      summary: string | null;
      content: string | null;
      payload: Record<string, unknown> | null;
      metadata: Record<string, unknown>;
    }>(
      `SELECT
         lr.logical_id,
         lr.current_record_id,
         lr.namespace,
         lr.latest_version,
         lr.updated_at,
         lr.created_at,
         lr.created_by,
         rv.is_current,
         rv.status,
         rv.title,
         rv.summary,
         rv.content,
         rv.payload,
         rv.metadata
       FROM logical_records lr
       JOIN record_versions rv ON rv.record_id = lr.current_record_id AND rv.namespace = lr.namespace
       WHERE ${where.join(' AND ')}
       ORDER BY lr.namespace ASC, lr.logical_id ASC`,
      params
    );

    return rows.map((row) => this.mapCurrentRow(row));
  }

  async get(logicalId: string, namespace = 'default'): Promise<SchemaRecord> {
    if (!logicalId || logicalId.trim() === '') {
      throw new SchemaServiceValidationError('schema logical_id is required');
    }

    const resolvedNamespace = await this.requireNamespace(namespace);
    const rows = await this.storage.query<{
      logical_id: string;
      current_record_id: string;
      namespace: string;
      latest_version: number;
      updated_at: string;
      created_at: string;
      created_by: string;
      is_current: boolean;
      status: string;
      title: string | null;
      summary: string | null;
      content: string | null;
      payload: Record<string, unknown> | null;
      metadata: Record<string, unknown>;
    }>(
      `SELECT
         lr.logical_id,
         lr.current_record_id,
         lr.namespace,
         lr.latest_version,
         lr.updated_at,
         lr.created_at,
         lr.created_by,
         rv.is_current,
         rv.status,
         rv.title,
         rv.summary,
         rv.content,
         rv.payload,
         rv.metadata
       FROM logical_records lr
       JOIN record_versions rv ON rv.record_id = lr.current_record_id AND rv.namespace = lr.namespace
        WHERE lr.logical_id = $1 AND lr.namespace = $2 AND lr.logical_type = 'schema' AND rv.is_current = true`,
       [logicalId.trim(), resolvedNamespace]
    );

    if (rows.length === 0) {
      throw new SchemaNotFoundError(`Schema not found: ${logicalId}`);
    }

    return this.mapCurrentRow(rows[0]);
  }

  async getByTargetType(targetLogicalType: string, namespace?: string): Promise<SchemaRecord | null> {
    if (!targetLogicalType || targetLogicalType.trim() === '') {
      throw new SchemaServiceValidationError('targetLogicalType is required');
    }

    const resolvedNamespace = namespace?.trim() ? await this.requireNamespace(namespace) : undefined;
    const params: unknown[] = [targetLogicalType.trim()];
    const where: string[] = [
      `lr.logical_type = 'schema'`,
      `rv.is_current = true`,
      `rv.payload->>'targetLogicalType' = $1`,
    ];

    if (resolvedNamespace) {
      params.push(resolvedNamespace);
      where.push(`lr.namespace = $${params.length}`);
    }

    const rows = await this.storage.query<{
      logical_id: string;
      current_record_id: string;
      namespace: string;
      latest_version: number;
      updated_at: string;
      created_at: string;
      created_by: string;
      is_current: boolean;
      status: string;
      title: string | null;
      summary: string | null;
      content: string | null;
      payload: Record<string, unknown> | null;
      metadata: Record<string, unknown>;
    }>(
      `SELECT
         lr.logical_id,
         lr.current_record_id,
         lr.namespace,
         lr.latest_version,
         lr.updated_at,
         lr.created_at,
         lr.created_by,
         rv.is_current,
         rv.status,
         rv.title,
         rv.summary,
         rv.content,
         rv.payload,
         rv.metadata
       FROM logical_records lr
       JOIN record_versions rv ON rv.record_id = lr.current_record_id AND rv.namespace = lr.namespace
       WHERE ${where.join(' AND ')}
       ORDER BY lr.updated_at DESC
       LIMIT 1`,
      params
    );

    if (rows.length === 0) {
      return null;
    }

    return this.mapCurrentRow(rows[0]);
  }

  /** Module-owned schemas require an exactly matching active installation in the requested namespace. */
  async assertEligibleForResolution(schema: SchemaRecord, requestedNamespace: string, resolution: 'local' | 'default-fallback'): Promise<void> {
    const moduleId = typeof schema.metadata.moduleId === 'string' ? schema.metadata.moduleId : undefined;
    if (!moduleId) return;
    const schemaModuleVersion = typeof schema.metadata.moduleVersion === 'string' ? schema.metadata.moduleVersion : undefined;
    if (resolution === 'default-fallback') throw new SchemaModuleCompatibilityError({ schemaLogicalId: schema.logicalId, schemaNamespace: schema.namespace, requestedNamespace, moduleId, schemaModuleVersion, reason: 'module-schema-cannot-fallback' });
    const rows = await this.storage.query<{ module_version: string }>('SELECT module_version FROM installed_modules WHERE namespace = $1 AND module_id = $2 AND status = $3', [requestedNamespace, moduleId, 'active']);
    const installationModuleVersion = rows[0]?.module_version;
    if (!installationModuleVersion) throw new SchemaModuleCompatibilityError({ schemaLogicalId: schema.logicalId, schemaNamespace: schema.namespace, requestedNamespace, moduleId, schemaModuleVersion, reason: 'module-not-active' });
    if (schemaModuleVersion && schemaModuleVersion !== installationModuleVersion) throw new SchemaModuleCompatibilityError({ schemaLogicalId: schema.logicalId, schemaNamespace: schema.namespace, requestedNamespace, moduleId, schemaModuleVersion, installationModuleVersion, reason: 'module-version-mismatch' });
  }

  async getHistory(schemaLogicalId: string, namespace = 'default'): Promise<SchemaRecord[]> {
    if (!schemaLogicalId || schemaLogicalId.trim() === '') {
      throw new SchemaServiceValidationError('schema logical_id is required');
    }

    const resolvedNamespace = await this.requireNamespace(namespace);
    const versions = await this.storage.query<{
      record_id: string;
      logical_id: string;
      namespace: string;
      version: number;
      is_current: boolean;
      status: string;
      title: string | null;
      summary: string | null;
      content: string | null;
      payload: Record<string, unknown> | null;
      metadata: Record<string, unknown>;
      created_at: string;
      created_by: string;
    }>(
      `SELECT
         record_id,
         logical_id,
         namespace,
         version,
         is_current,
         status,
         title,
         summary,
         content,
         payload,
         metadata,
         created_at,
         created_by
       FROM record_versions
        WHERE logical_id = $1 AND namespace = $2 AND logical_type = 'schema'
       ORDER BY version DESC`,
       [schemaLogicalId.trim(), resolvedNamespace]
    );

    if (versions.length === 0) {
      throw new SchemaNotFoundError(`Schema not found: ${schemaLogicalId}`);
    }

    return versions.map((row) => ({
      logicalId: row.logical_id,
      recordId: row.record_id,
      namespace: row.namespace,
      version: row.version,
      isCurrent: row.is_current,
      status: row.status as SchemaRecord['status'],
      title: row.title || undefined,
      summary: row.summary || undefined,
      content: row.content || undefined,
      payload: this.normalizePayload(row.payload),
      metadata: this.normalizeObject(row.metadata),
      createdAt: row.created_at,
      createdBy: row.created_by,
    }));
  }

  /** Reads durable compatibility evidence without exposing storage-table details to CLI callers. */
  async getLatestRevalidationReport(schemaLogicalId: string, namespace = 'default'): Promise<SchemaRevalidationReportRecord | null> {
    const resolvedNamespace = await this.requireNamespace(namespace);
    const reports = await this.storage.query<{
      report_id: string; schema_logical_id: string; candidate_schema_record_id: string | null;
      namespace: string; target_logical_type: string; scanned_count: number; valid_count: number;
      invalid_count: number; outcome: 'compatible' | 'incompatible'; reported_at: string;
    }>(`SELECT report_id, schema_logical_id, candidate_schema_record_id, namespace, target_logical_type,
               scanned_count, valid_count, invalid_count, outcome, reported_at
          FROM schema_revalidation_reports
         WHERE namespace = $1 AND schema_logical_id = $2
         ORDER BY reported_at DESC, report_id DESC
         LIMIT 1`, [resolvedNamespace, schemaLogicalId.trim()]);
    const report = reports[0];
    if (!report) return null;
    const findings = await this.storage.query<{
      record_id: string; logical_id: string; record_version: number; disposition: 'quarantined'; errors: unknown;
    }>(`SELECT record_id, logical_id, record_version, disposition, errors
          FROM schema_revalidation_findings
         WHERE report_id = $1
         ORDER BY logical_id ASC, record_id ASC`, [report.report_id]);
    return {
      reportId: report.report_id,
      schemaLogicalId: report.schema_logical_id,
      candidateSchemaRecordId: report.candidate_schema_record_id ?? undefined,
      namespace: report.namespace,
      targetLogicalType: report.target_logical_type,
      scanned: report.scanned_count,
      valid: report.valid_count,
      invalid: report.invalid_count,
      outcome: report.outcome,
      reportedAt: report.reported_at,
      findings: findings.map((finding) => ({
        recordId: finding.record_id,
        logicalId: finding.logical_id,
        recordVersion: finding.record_version,
        disposition: finding.disposition,
        errors: finding.errors,
      })),
    };
  }

  async restore(schemaLogicalId: string, version: number, namespace = 'default'): Promise<RegisterSchemaResult> {
    if (!schemaLogicalId || schemaLogicalId.trim() === '') {
      throw new SchemaServiceValidationError('schema logical_id is required');
    }

    if (!Number.isInteger(version) || version < 1) {
      throw new SchemaServiceValidationError('version must be >= 1');
    }

    const resolvedNamespace = await this.requireNamespace(namespace);
    const logicalRows = await this.storage.query<{
      logical_id: string;
      namespace: string;
      current_record_id: string;
      latest_version: number;
    }>(
      `SELECT logical_id, namespace, current_record_id, latest_version
       FROM logical_records
        WHERE logical_id = $1 AND namespace = $2 AND logical_type = 'schema'`,
       [schemaLogicalId.trim(), resolvedNamespace]
    );

    if (logicalRows.length === 0) {
      throw new SchemaNotFoundError(`Schema not found: ${schemaLogicalId}`);
    }

    const current = logicalRows[0];

    const targetRows = await this.storage.query<{
      record_id: string;
      title: string | null;
      summary: string | null;
      content: string | null;
      payload: Record<string, unknown> | null;
      metadata: Record<string, unknown>;
    }>(
      `SELECT record_id, title, summary, content, payload, metadata
       FROM record_versions
        WHERE logical_id = $1 AND namespace = $2 AND logical_type = 'schema' AND version = $3`,
       [schemaLogicalId.trim(), resolvedNamespace, version]
    );

    if (targetRows.length === 0) {
      throw new SchemaNotFoundError(`Schema version not found: ${schemaLogicalId}@v${version}`);
    }

    const target = targetRows[0];
    const payload = this.normalizePayload(target.payload);
    try {
      this.validator.assertCompilable(payload.jsonSchema);
    } catch (error) {
      throw new SchemaServiceValidationError(`Cannot restore invalid JSON Schema: ${error instanceof Error ? error.message : String(error)}`);
    }
    const now = this.clock.now();
    const recordId = this.ids.generateRecordId();
    const nextVersion = current.latest_version + 1;
    const metadata = this.withSystemTimestamp({
      ...this.normalizeObject(target.metadata),
      restoredFromVersion: version,
      restoredFromRecordId: target.record_id,
    }, now);
    await this.assertSchemaRecordConformsToMetaSchema({
      logicalId: current.logical_id,
      namespace: current.namespace,
      title: target.title || `${payload.targetLogicalType} schema`,
      summary: target.summary || undefined,
      content: target.content || `Schema for ${payload.targetLogicalType} records`,
      payload,
      metadata,
    });
    await this.revalidation.assertCompatible({ schemaLogicalId: current.logical_id, schemaRecordId: recordId, namespace: current.namespace, payload, reportedAt: now });

    await this.storage.withTransaction(async (tx) => {
      await this.markCurrentSuperseded(tx, current.logical_id, current.current_record_id);
      await this.insertSchemaVersion(tx, {
        recordId,
        logicalId: current.logical_id,
        namespace: current.namespace,
        version: nextVersion,
        previousVersionId: current.current_record_id,
        title: target.title || `${payload.targetLogicalType} schema`,
        summary: target.summary || undefined,
        content: target.content || `Schema for ${payload.targetLogicalType} records`,
        payload,
        metadata,
        now,
        changeReason: `restore schema from version ${version}`,
      });

      await tx.execute(
        `UPDATE logical_records
         SET current_record_id = $1, latest_version = $2, updated_at = $3
           WHERE logical_id = $4 AND namespace = $5`,
         [recordId, nextVersion, now, current.logical_id, resolvedNamespace]
      );
    });

    return {
      logicalId: current.logical_id,
      recordId,
      namespace: current.namespace,
      targetLogicalType: payload.targetLogicalType,
      version: nextVersion,
      createdAt: now,
    };
  }

  private validateRegisterInput(input: RegisterSchemaInput): void {
    if (!input.namespace || input.namespace.trim() === '') {
      throw new SchemaServiceValidationError('namespace is required');
    }
    if (!input.targetLogicalType || input.targetLogicalType.trim() === '') {
      throw new SchemaServiceValidationError('targetLogicalType is required');
    }
    if (!input.jsonSchema || typeof input.jsonSchema !== 'object' || Array.isArray(input.jsonSchema)) {
      throw new SchemaServiceValidationError('jsonSchema must be an object');
    }
  }

  private buildPayload(input: RegisterSchemaInput): SchemaPayload {
    return {
      targetLogicalType: input.targetLogicalType.trim(),
      schemaFormat: 'json-schema',
      schemaDialect: input.schemaDialect || DEFAULT_SCHEMA_DIALECT,
      jsonSchema: input.jsonSchema,
      embedding: input.embedding,
    };
  }

  /**
   * Schema records are records too: their published meta-schema is authoritative
   * for both the embedded schema and the durable envelope used by record writes.
   * The first protected `schema_schema` candidate is the intentional circular
   * base case and therefore validates its own materialized envelope.
   */
  private async assertSchemaRecordConformsToMetaSchema(candidate: {
    logicalId?: string;
    namespace: string;
    allowLegacyMetaSchemaBridge?: boolean;
    title: string;
    summary?: string;
    content: string;
    payload: SchemaPayload;
    metadata: Record<string, unknown>;
  }): Promise<void> {
    const metaSchemas: Record<string, unknown>[] = [];
    if (candidate.logicalId === SCHEMA_META_LOGICAL_ID && candidate.namespace === DEFAULT_SCHEMA_NAMESPACE) {
      // A replacement must remain compatible with the currently authoritative
      // meta-schema; only the first protected bootstrap has no prior authority.
      try {
        const current = await this.get(SCHEMA_META_LOGICAL_ID, DEFAULT_SCHEMA_NAMESPACE);
        const currentEnvelope: Record<string, unknown> = {
          title: current.title,
          content: current.content,
          payload: current.payload,
          metadata: current.metadata,
        };
        if (current.summary !== undefined) currentEnvelope.summary = current.summary;
        const currentSelfValidation = this.validator.validate(current.payload.jsonSchema, currentEnvelope);
        if (currentSelfValidation.valid || !candidate.allowLegacyMetaSchemaBridge) {
          metaSchemas.push(current.payload.jsonSchema);
        }
      } catch (error) {
        if (!(error instanceof SchemaNotFoundError)) throw error;
      }
      metaSchemas.push(candidate.payload.jsonSchema);
    } else {
      let metaRecord: SchemaRecord;
      try {
        metaRecord = await this.get(SCHEMA_META_LOGICAL_ID, DEFAULT_SCHEMA_NAMESPACE);
      } catch (error) {
        if (error instanceof SchemaNotFoundError) {
          throw new SchemaServiceValidationError('Schema meta-schema is unavailable; initialize protected core schemas before registering schemas.');
        }
        throw error;
      }
      metaSchemas.push(metaRecord.payload.jsonSchema);
    }

    const envelope: Record<string, unknown> = {
      title: candidate.title,
      content: candidate.content,
      payload: candidate.payload,
      metadata: candidate.metadata,
    };
    if (candidate.summary !== undefined) envelope.summary = candidate.summary;
    for (const metaSchema of metaSchemas) {
      const result = this.validator.validate(metaSchema, envelope);
      if (!result.valid) {
        throw new SchemaServiceValidationError(`Schema record does not satisfy schema meta-schema: ${result.errors.map((issue) => `${issue.path} ${issue.message}`).join('; ')}`);
      }
    }
  }

  private withSystemTimestamp(metadata: Record<string, unknown> | undefined, now: string): Record<string, unknown> {
    return { ...(metadata ?? {}), timestamp: now };
  }

  private async markCurrentSuperseded(
    tx: StorageProviderTx,
    logicalId: string,
    currentRecordId: string
  ): Promise<void> {
    await tx.execute(
      `UPDATE record_versions
       SET is_current = false, status = 'superseded'
       WHERE logical_id = $1 AND record_id = $2`,
      [logicalId, currentRecordId]
    );
  }

  private async insertSchemaVersion(
    tx: StorageProviderTx,
    args: {
      recordId: string;
      logicalId: string;
      namespace: string;
      version: number;
      previousVersionId: string | null;
      title?: string;
      summary?: string;
      content?: string;
      payload: SchemaPayload;
      metadata: Record<string, unknown>;
      now: string;
      changeReason?: string;
    }
  ): Promise<void> {
    await tx.execute(
      `INSERT INTO record_versions (
        record_id, logical_id, namespace, logical_type, record_kind, version,
        is_current, status, title, summary, content, payload, metadata, tags,
        schema_logical_id, schema_record_id, schema_version,
        previous_version_id, change_reason,
        evidence_mode, embedding_state, embedded_at, created_at, created_by
      ) VALUES (
        $1, $2, $3, 'schema', 'system', $4,
        true, 'active', $5, $6, $7, $8, $9, '{}',
        NULL, NULL, NULL,
        $10, $11,
        'none-explicit', 'pending', NULL, $12, 'cli'
      )`,
      [
        args.recordId,
        args.logicalId,
        args.namespace,
        args.version,
        args.title || null,
        args.summary || null,
        args.content || null,
        JSON.stringify(args.payload),
        JSON.stringify(args.metadata),
        args.previousVersionId,
        args.changeReason || null,
        args.now,
      ]
    );
  }

  private async findByLogicalId(logicalId: string, namespace: string): Promise<{
    logicalId: string;
    currentRecordId: string;
    latestVersion: number;
  } | null> {
    const rows = await this.storage.query<{
      logical_id: string;
      current_record_id: string;
      latest_version: number;
    }>(
      `SELECT logical_id, current_record_id, latest_version
       FROM logical_records
       WHERE logical_id = $1 AND namespace = $2 AND logical_type = 'schema'`,
       [logicalId, namespace]
    );

    if (rows.length === 0) {
      return null;
    }

    return {
      logicalId: rows[0].logical_id,
      currentRecordId: rows[0].current_record_id,
      latestVersion: rows[0].latest_version,
    };
  }

  private async findCurrentByTargetType(targetLogicalType: string, namespace: string): Promise<{
    logicalId: string;
    currentRecordId: string;
    latestVersion: number;
  } | null> {
    const rows = await this.storage.query<{
      logical_id: string;
      current_record_id: string;
      latest_version: number;
    }>(
      `SELECT lr.logical_id, lr.current_record_id, lr.latest_version
       FROM logical_records lr
       JOIN record_versions rv ON rv.record_id = lr.current_record_id AND rv.namespace = lr.namespace
       WHERE lr.logical_type = 'schema'
         AND lr.namespace = $1
         AND rv.is_current = true
         AND rv.payload->>'targetLogicalType' = $2
       LIMIT 1`,
      [namespace, targetLogicalType]
    );

    if (rows.length === 0) {
      return null;
    }

    return {
      logicalId: rows[0].logical_id,
      currentRecordId: rows[0].current_record_id,
      latestVersion: rows[0].latest_version,
    };
  }

  /** Selector decision made only after the schema-target advisory lock. */
  private async findCurrentByTargetTypeInTransaction(
    tx: StorageProviderTx,
    targetLogicalType: string,
    namespace: string,
  ): Promise<{ logicalId: string; currentRecordId: string; latestVersion: number } | null> {
    const rows = await tx.query<{
      logical_id: string;
      current_record_id: string;
      latest_version: number;
    }>(
      `SELECT lr.logical_id, lr.current_record_id, lr.latest_version
       FROM logical_records lr
       JOIN record_versions rv ON rv.record_id = lr.current_record_id AND rv.namespace = lr.namespace
       WHERE lr.logical_type = 'schema'
         AND lr.namespace = $1
         AND rv.is_current = true
         AND rv.payload->>'targetLogicalType' = $2
       FOR UPDATE OF lr`,
      [namespace, targetLogicalType],
    );
    const row = rows[0];
    return row
      ? { logicalId: row.logical_id, currentRecordId: row.current_record_id, latestVersion: row.latest_version }
      : null;
  }

  private mapCurrentRow(row: {
    logical_id: string;
    current_record_id: string;
    namespace: string;
    latest_version: number;
    updated_at: string;
    created_at: string;
    created_by: string;
    is_current: boolean;
    status: string;
    title: string | null;
    summary: string | null;
    content: string | null;
    payload: Record<string, unknown> | null;
    metadata: Record<string, unknown>;
  }): SchemaRecord {
    return {
      logicalId: row.logical_id,
      recordId: row.current_record_id,
      namespace: row.namespace,
      version: row.latest_version,
      isCurrent: row.is_current,
      status: row.status as SchemaRecord['status'],
      title: row.title || undefined,
      summary: row.summary || undefined,
      content: row.content || undefined,
      payload: this.normalizePayload(row.payload),
      metadata: this.normalizeObject(row.metadata),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      createdBy: row.created_by,
    };
  }

  private normalizePayload(value: unknown): SchemaPayload {
    const payload = this.normalizeObject(value);
    const targetLogicalType = String(payload.targetLogicalType || 'unknown');
    const schemaDialect = String(payload.schemaDialect || DEFAULT_SCHEMA_DIALECT);
    const jsonSchema = this.normalizeObject(payload.jsonSchema);

    return {
      targetLogicalType,
      schemaFormat: 'json-schema',
      schemaDialect,
      jsonSchema,
      embedding: payload.embedding as SchemaPayload['embedding'],
    };
  }

  private normalizeObject(value: unknown): Record<string, unknown> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return {};
    }
    return value as Record<string, unknown>;
  }
}
