import type { StorageProvider, StorageProviderTx } from '../contracts/StorageProvider.js';
import { SchemaValidator, type SchemaValidationIssue } from './SchemaValidator.js';
import type { SchemaPayload } from './SchemaService.js';

export interface SchemaRevalidationFinding {
  readonly recordId: string;
  readonly logicalId: string;
  readonly recordVersion: number;
  readonly errors: readonly SchemaValidationIssue[];
}

export interface SchemaRevalidationReport {
  readonly reportId: string;
  readonly schemaLogicalId: string;
  readonly schemaRecordId?: string;
  readonly namespace: string;
  readonly targetLogicalType: string;
  readonly scanned: number;
  readonly valid: number;
  readonly invalid: number;
  readonly outcome: 'compatible' | 'incompatible';
  readonly findings: readonly SchemaRevalidationFinding[];
}

/** Raised before activation when a candidate schema would invalidate current governed records. */
export class SchemaCompatibilityError extends Error {
  readonly code = 'SCHEMA_VALIDATION_FAILED' as const;
  constructor(readonly report: SchemaRevalidationReport) {
    super(`Schema '${report.schemaLogicalId}' is incompatible with ${report.invalid} current governed record(s).`);
    this.name = 'SchemaCompatibilityError';
  }
  get details(): SchemaRevalidationReport { return this.report; }
}

/**
 * Produces durable, non-destructive quarantine findings for a proposed schema. It
 * never changes immutable record versions: callers keep the prior schema current when
 * this service reports incompatibility.
 */
export class SchemaRevalidationService {
  constructor(private readonly storage: StorageProvider, private readonly validator = new SchemaValidator()) {}

  async assertCompatible(input: SchemaCompatibilityInput): Promise<SchemaRevalidationReport> {
    // Standalone schema registration needs durable quarantine evidence even though the
    // caller must reject activation. Compound module installation uses the internal
    // transaction seam below and intentionally rolls the report back with the whole
    // rejected activation.
    const report = await this.storage.withTransaction(async (tx) => {
      try {
        return await this.assertCompatibleInTransaction(tx, input);
      } catch (error) {
        if (error instanceof SchemaCompatibilityError) return error.report;
        throw error;
      }
    });
    if (report.outcome === 'incompatible' && !input.allowIncompatibleWithPlan) throw new SchemaCompatibilityError(report);
    return report;
  }

  /** Evaluates and persists a candidate report within the caller-owned lifecycle transaction. */
  async assertCompatibleInTransaction(tx: StorageProviderTx, input: SchemaCompatibilityInput): Promise<SchemaRevalidationReport> {
    this.validator.assertCompilable(input.payload.jsonSchema);
    const rows = await tx.query<{
      record_id: string; logical_id: string; version: number; title: string | null;
      summary: string | null; content: string | null; payload: Record<string, unknown> | null;
      metadata: Record<string, unknown>; tags: string[];
    }>(`SELECT record_id, logical_id, version, title, summary, content, payload, metadata, tags
        FROM record_versions
       WHERE namespace = $1 AND logical_type = $2 AND is_current = true
         AND schema_logical_id = $3 AND schema_namespace = $1`, [input.namespace, input.payload.targetLogicalType, input.schemaLogicalId]);
    const findings: SchemaRevalidationFinding[] = [];
    for (const row of rows) {
      const result = this.validator.validate(input.payload.jsonSchema, {
        title: row.title ?? undefined, summary: row.summary ?? undefined, content: row.content ?? undefined,
        payload: row.payload ?? {}, metadata: row.metadata, tags: row.tags,
      });
      if (!result.valid) findings.push({ recordId: row.record_id, logicalId: row.logical_id, recordVersion: row.version, errors: result.errors });
    }
    const reportId = `schema_revalidation_${input.schemaLogicalId}_${Date.parse(input.reportedAt)}`;
    const report: SchemaRevalidationReport = {
      reportId, schemaLogicalId: input.schemaLogicalId, schemaRecordId: input.schemaRecordId,
      namespace: input.namespace, targetLogicalType: input.payload.targetLogicalType,
      scanned: rows.length, valid: rows.length - findings.length, invalid: findings.length,
      outcome: findings.length ? 'incompatible' : 'compatible', findings,
    };
    await tx.execute(`INSERT INTO schema_revalidation_reports (report_id, namespace, schema_logical_id, candidate_schema_record_id, target_logical_type, scanned_count, valid_count, invalid_count, outcome, reported_at)
                      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`, [report.reportId, report.namespace, report.schemaLogicalId, report.schemaRecordId ?? null, report.targetLogicalType, report.scanned, report.valid, report.invalid, report.outcome, input.reportedAt]);
    for (const finding of findings) await tx.execute(`INSERT INTO schema_revalidation_findings (report_id, record_id, logical_id, record_version, disposition, errors)
                                                        VALUES ($1,$2,$3,$4,'quarantined',$5)`, [report.reportId, finding.recordId, finding.logicalId, finding.recordVersion, JSON.stringify(finding.errors)]);
    if (report.outcome === 'incompatible' && !input.allowIncompatibleWithPlan) throw new SchemaCompatibilityError(report);
    return report;
  }
}

/** A named operator plan can authorize activation while retaining quarantine evidence. */
export interface SchemaCompatibilityInput {
  readonly schemaLogicalId: string;
  readonly schemaRecordId?: string;
  readonly namespace: string;
  readonly payload: SchemaPayload;
  readonly reportedAt: string;
  readonly allowIncompatibleWithPlan?: boolean;
}