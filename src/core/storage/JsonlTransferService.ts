import type { StorageProvider, StorageProviderTx } from '../contracts/StorageProvider.js';
import { policyDigest } from '../temporal/TemporalPostgresRepository.js';
import { projectionConsistencyReceipt, type ProjectionConsistencyReceipt } from '../temporal/ProjectionConsistencyPolicy.js';
import { JSONL_TRANSFER_MIGRATION_INVENTORY } from './postgres/migrationInventory.js';
import { enqueueEligibleEmbeddingQueueRow } from '../embeddings/EmbeddingQueueWriter.js';
import type { EmbeddingProvider } from '../contracts/EmbeddingProvider.js';

/** Phase 2 JSONL remains the default for backward-compatible export/import. */
export const JSONL_TRANSFER_FORMAT = 'vector.phase2.jsonl';
export const JSONL_TRANSFER_VERSION = 2;
export const TEMPORAL_JSONL_TRANSFER_FORMAT = 'vector.phase3.temporal.jsonl';
export const TEMPORAL_JSONL_TRANSFER_VERSION = 3;
/** Storage migrations represented by the complete Phase 2 JSONL payload. */
export const JSONL_TRANSFER_STORAGE_MIGRATIONS = JSONL_TRANSFER_MIGRATION_INVENTORY;
type TransferKind = 'header' | 'record' | 'record-temporal-revision' | 'module' | 'definition' | 'relationship' | 'assertion' | 'segment' | 'segment-revision' | 'lifecycle-event' | 'projection-work' | 'projection-watermark';
interface TransferLine { kind: TransferKind; format?: string; version?: number; namespace?: string; value?: Record<string, unknown>; }
interface TransferDocument { temporal: boolean; namespace: string; records: Record<string, unknown>[]; recordTemporalRevisions: Record<string, unknown>[]; modules: Record<string, unknown>[]; definitions: Record<string, unknown>[]; relationships: Record<string, unknown>[]; assertions: Record<string, unknown>[]; segments: Record<string, unknown>[]; segmentRevisions: Record<string, unknown>[]; lifecycleEvents: Record<string, unknown>[]; projectionWork: Record<string, unknown>[]; projectionWatermarks: Record<string, unknown>[]; }
export interface JsonlExportResult { readonly namespace: string; readonly lines: readonly string[]; readonly counts: Readonly<Record<string, number>>; }
export interface JsonlImportResult { readonly namespace: string; readonly records: number; readonly modules: number; readonly definitions: number; readonly relationships: number; readonly assertions: number; readonly temporal?: boolean; readonly projectionConsistency?: ProjectionConsistencyReceipt; }
export interface JsonlImportInput { readonly lines: readonly string[]; }

export class TransferValidationError extends Error {
  readonly code = 'TRANSFER_VALIDATION_FAILED' as const;
  constructor(message: string) { super(message); this.name = 'TransferValidationError'; }
}

/**
 * Generic physical transfer boundary for Phase 2. Export uses stable row ordering.
 * Import deliberately accepts only a complete file and uses one transaction: malformed
 * or invalid files produce no writes; duplicate target identities fail and roll back.
 */
export class JsonlTransferService {
  constructor(
    private readonly storage: StorageProvider,
    /**
     * Optional embedding provider used for the P5A-08 post-import
     * mandatory-embedding reconciliation. When omitted (the
     * pre-P5A-08 default), the import retains the legacy pass-through
     * behavior for `embedding_state` / `embedding_provider` /
     * `embedding_model` and no queue rows are inserted. The
     * `ContextFactory` (production wiring) passes the configured
     * provider; tests that don't care about reconciliation simply
     * omit the argument.
     */
    private readonly embeddings?: EmbeddingProvider,
  ) {}

  async export(input: { namespace: string; temporal?: boolean }): Promise<JsonlExportResult> {
    const namespace = required(input.namespace, 'namespace');
    if (input.temporal) return this.exportTemporal(namespace);
     const [records, modules, definitions, relationships, assertions] = await Promise.all([
      this.storage.query<{ row: Record<string, unknown> }>(`SELECT to_jsonb(rv) AS row FROM record_versions rv WHERE rv.namespace = $1 ORDER BY rv.logical_id, rv.version`, [namespace]),
      this.storage.query<{ row: Record<string, unknown> }>(`SELECT to_jsonb(im) AS row FROM installed_modules im WHERE im.namespace = $1 ORDER BY im.module_id`, [namespace]),
      this.storage.query<{ row: Record<string, unknown> }>(`SELECT to_jsonb(ard) AS row FROM active_relationship_definitions ard WHERE ard.namespace = $1 ORDER BY ard.definition_logical_id`, [namespace]),
      this.storage.query<{ row: Record<string, unknown> }>(`SELECT to_jsonb(r) AS row FROM relationships r WHERE r.namespace = $1 AND r.endpoint_resolution IN ('resolved', 'historical') ORDER BY r.relationship_id`, [namespace]),
       this.storage.query<{ row: Record<string, unknown> }>(`SELECT (to_jsonb(a) - 'ingestion_sequence') || jsonb_build_object('evidence_refs', COALESCE((SELECT jsonb_agg(to_jsonb(e) ORDER BY e.ordinal) FROM assertion_evidence_refs e WHERE e.assertion_id = a.assertion_id), '[]'::jsonb)) AS row FROM relationship_assertions a WHERE a.namespace = $1 ORDER BY a.assertion_id`, [namespace]),
    ]);
    // SQL supplies the canonical order; sorting again keeps output deterministic for
    // storage adapters that do not preserve a query's row order in test/dry-run mode.
    const rows = (kind: TransferKind, values: readonly { row: Record<string, unknown> }[]) => values
      .map(({ row }) => row)
      .sort((left, right) => stableRowKey(left).localeCompare(stableRowKey(right)))
      .map((row) => JSON.stringify({ kind, value: row }));
     const lines = [JSON.stringify({ kind: 'header', format: JSONL_TRANSFER_FORMAT, version: JSONL_TRANSFER_VERSION, namespace }), ...rows('record', records), ...rows('module', modules), ...rows('definition', definitions), ...rows('relationship', relationships), ...rows('assertion', assertions)];
     return { namespace, lines, counts: { records: records.length, modules: modules.length, definitions: definitions.length, relationships: relationships.length, assertions: assertions.length } };
  }

  async import(input: JsonlImportInput): Promise<JsonlImportResult> {
    const document = parseDocument(input.lines);
    if (document.temporal) return this.importTemporal(document);
    // Availability is intentionally checked before opening a write transaction.
    await this.assertSourcesAvailable(this.storage, document);
    // P5A-08: resolve the currently configured embedding provider/model once
    // before opening the write transaction so we don't hold row locks during
    // a network `modelInfo()` call. When no provider is configured
    // (`modelInfo()` rejects) both currentProvider and currentModel stay
    // null — the reconciliation step below treats "absent" as a mismatch
    // trigger so eligible rows are still queued for the doctor hard error to
    // surface later (per P5-D1).
    const currentEmbedding = await this.resolveCurrentEmbedding();
    return this.storage.withTransaction(async (tx) => {
      await this.assertNamespace(tx, document.namespace);
      await this.assertSourcesAvailable(tx, document);
      await this.validateProvenance(tx, document);
      for (const record of document.records) await this.insertRecord(tx, record);
      // P5A-08: post-import mandatory-embedding reconciliation. Runs inside
      // the same transaction so the FK `embedding_queue.record_id →
      // record_versions.record_id` is satisfied within the same commit; an
      // enqueue failure rolls the import back, preserving partial-import
      // integrity. Import never blocks on the enqueue decision (the loop
      // inserts idempotent rows and does not await the worker).
      if (this.embeddings) {
        await this.reconcileImportedEmbeddingQueue(tx, document.records, currentEmbedding);
      }
      for (const module of document.modules) await this.insertModule(tx, module);
      for (const definition of document.definitions) await this.insertDefinition(tx, definition);
      for (const relationship of document.relationships) await this.insertRelationship(tx, relationship);
       for (const assertion of document.assertions) await this.insertAssertion(tx, assertion);
       return { namespace: document.namespace, records: document.records.length, modules: document.modules.length, definitions: document.definitions.length, relationships: document.relationships.length, assertions: document.assertions.length };
    });
  }

  private async exportTemporal(namespace: string): Promise<JsonlExportResult> {
    const query = <T>(sql: string) => this.storage.query<{ row: T }>(sql, [namespace]);
    const [records, recordTemporalRevisions, modules, definitions, relationships, assertions, segments, segmentRevisions, lifecycleEvents, projectionWork, projectionWatermarks] = await Promise.all([
      query<Record<string, unknown>>('SELECT to_jsonb(rv) AS row FROM record_versions rv WHERE rv.namespace = $1 ORDER BY rv.logical_id, rv.version'),
      query<Record<string, unknown>>("SELECT to_jsonb(rtr) || jsonb_build_object('namespace', rv.namespace) AS row FROM record_version_temporal_revisions rtr JOIN record_versions rv ON rv.record_id = rtr.record_id WHERE rv.namespace = $1 ORDER BY rtr.record_id, rtr.revision_ordinal"),
      query<Record<string, unknown>>('SELECT to_jsonb(im) AS row FROM installed_modules im WHERE im.namespace = $1 ORDER BY im.module_id'),
      query<Record<string, unknown>>('SELECT to_jsonb(ard) AS row FROM active_relationship_definitions ard WHERE ard.namespace = $1 ORDER BY ard.definition_logical_id'),
      query<Record<string, unknown>>("SELECT to_jsonb(r) AS row FROM relationships r WHERE r.namespace = $1 AND r.endpoint_resolution IN ('resolved', 'historical') ORDER BY r.relationship_id"),
      query<Record<string, unknown>>("SELECT (to_jsonb(a) - 'ingestion_sequence') || jsonb_build_object('evidence_refs', COALESCE((SELECT jsonb_agg(to_jsonb(e) ORDER BY e.ordinal) FROM assertion_evidence_refs e WHERE e.assertion_id = a.assertion_id), '[]'::jsonb)) AS row FROM relationship_assertions a WHERE a.namespace = $1 ORDER BY a.assertion_id"),
      query<Record<string, unknown>>('SELECT to_jsonb(s) AS row FROM temporal_relationship_segments s WHERE s.namespace = $1 ORDER BY s.segment_id'),
      query<Record<string, unknown>>("SELECT to_jsonb(r) || jsonb_build_object('namespace', s.namespace) AS row FROM temporal_relationship_revisions r JOIN temporal_relationship_segments s ON s.segment_id = r.segment_id WHERE s.namespace = $1 ORDER BY r.segment_id, r.revision_ordinal"),
      query<Record<string, unknown>>('SELECT to_jsonb(e) AS row FROM relationship_lifecycle_events e WHERE e.namespace = $1 ORDER BY e.source_sequence'),
      query<Record<string, unknown>>('SELECT to_jsonb(w) AS row FROM projection_work w WHERE w.namespace = $1 ORDER BY w.source_sequence, w.work_id'),
      query<Record<string, unknown>>('SELECT to_jsonb(w) AS row FROM projection_watermarks w WHERE w.namespace = $1 ORDER BY w.projection_name'),
    ]);
    const rows = (kind: TransferKind, values: readonly { row: Record<string, unknown> }[]) => values.map(({ row }) => JSON.stringify({ kind, value: row }));
    const entries: Array<[TransferKind, readonly { row: Record<string, unknown> }[]]> = [['record', records], ['record-temporal-revision', recordTemporalRevisions], ['module', modules], ['definition', definitions], ['relationship', relationships], ['assertion', assertions], ['segment', segments], ['segment-revision', segmentRevisions], ['lifecycle-event', lifecycleEvents], ['projection-work', projectionWork], ['projection-watermark', projectionWatermarks]];
    const lines = [JSON.stringify({ kind: 'header', format: TEMPORAL_JSONL_TRANSFER_FORMAT, version: TEMPORAL_JSONL_TRANSFER_VERSION, namespace }), ...entries.flatMap(([kind, values]) => rows(kind, values))];
    return { namespace, lines, counts: Object.fromEntries(entries.map(([kind, values]) => [kind, values.length])) };
  }

  private async importTemporal(document: TransferDocument): Promise<JsonlImportResult> {
    validateTemporalDocument(document);
    await this.assertSourcesAvailable(this.storage, document);
    // P5A-08: see import() above — same one-shot model resolution before
    // opening the tx.
    const currentEmbedding = await this.resolveCurrentEmbedding();
    return this.storage.withTransaction(async (tx) => {
      await this.assertNamespace(tx, document.namespace); await this.assertSourcesAvailable(tx, document); await this.validateProvenance(tx, document);
      for (const row of document.records) await this.insertRecord(tx, row);
      // P5A-08: post-import mandatory-embedding reconciliation for the
      // temporal path. Same helper as the phase-2 path; identical trigger
      // semantics.
      if (this.embeddings) {
        await this.reconcileImportedEmbeddingQueue(tx, document.records, currentEmbedding);
      }
      for (const row of document.recordTemporalRevisions) await tx.execute('INSERT INTO record_version_temporal_revisions (record_id,revision_ordinal,valid_time_kind,valid_from,valid_to,valid_time_reason,valid_time_provenance,tx_from,tx_to,corrected_from_revision_ordinal) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)', [row.record_id,row.revision_ordinal,row.valid_time_kind,row.valid_from ?? null,row.valid_to ?? null,row.valid_time_reason ?? null,row.valid_time_provenance ?? null,row.tx_from,row.tx_to ?? null,row.corrected_from_revision_ordinal ?? null]);
      for (const row of document.modules) await this.insertModule(tx, row); for (const row of document.definitions) await this.insertDefinition(tx, row); for (const row of document.relationships) await this.insertRelationship(tx, row); for (const row of document.assertions) await this.insertAssertion(tx, row);
      for (const row of document.segments) await tx.execute('INSERT INTO temporal_relationship_segments (segment_id,canonical_relationship_id,representation,assertion_id,namespace,predicate,category,source_record_id,target_record_id,definition_record_id,policy_json,policy_digest,inherited_from_segment_id,supersedes_segment_id,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,$13,$14,$15)', [row.segment_id,row.canonical_relationship_id,row.representation,row.assertion_id ?? null,row.namespace,row.predicate,row.category,row.source_record_id,row.target_record_id,row.definition_record_id,json(row.policy_json),row.policy_digest,row.inherited_from_segment_id ?? null,row.supersedes_segment_id ?? null,row.created_at]);
      for (const row of document.segmentRevisions) await tx.execute('INSERT INTO temporal_relationship_revisions (revision_id,segment_id,revision_ordinal,state,support_status,valid_time_kind,valid_from,valid_to,valid_time_reason,valid_time_provenance,tx_from,tx_to,corrected_from_revision_id,lifecycle_actor) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb)', [row.revision_id,row.segment_id,row.revision_ordinal,row.state,row.support_status,row.valid_time_kind,row.valid_from ?? null,row.valid_to ?? null,row.valid_time_reason ?? null,row.valid_time_provenance ?? null,row.tx_from,row.tx_to ?? null,row.corrected_from_revision_id ?? null,json(row.lifecycle_actor)]);
      for (const row of document.lifecycleEvents) await tx.execute('INSERT INTO relationship_lifecycle_events (event_id,namespace,source_sequence,segment_id,revision_id,event_kind,actor,correlation_id,receipt,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9::jsonb,$10)', [row.event_id,row.namespace,row.source_sequence,row.segment_id,row.revision_id ?? null,row.event_kind,json(row.actor),row.correlation_id ?? null,json(row.receipt),row.created_at]);
      for (const row of document.projectionWork) await tx.execute('INSERT INTO projection_work (work_id,namespace,segment_id,policy_digest,source_sequence,work_kind,status,idempotency_key,created_at,completed_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)', [row.work_id,row.namespace,row.segment_id,row.policy_digest,row.source_sequence,row.work_kind,row.status,row.idempotency_key,row.created_at,row.completed_at ?? null]);
      for (const row of document.projectionWatermarks) await tx.execute('INSERT INTO projection_watermarks (namespace,projection_name,source_sequence,status,updated_at) VALUES ($1,$2,$3,$4,$5)', [row.namespace,row.projection_name,row.source_sequence,row.status,row.updated_at]);
      const canonicalRows = await tx.query<{ source_sequence: string }>('SELECT COALESCE(MAX(source_sequence), 0)::text AS source_sequence FROM relationship_lifecycle_events WHERE namespace = $1', [document.namespace]);
      const canonicalSourceSequence = String(canonicalRows[0]?.source_sequence ?? '0');
      // Import restores canonical truth but never claims that a disposable local
      // read model was rebuilt from those rows. It leaves a durable, numeric lag marker
      // so callers can use canonical reads or explicitly rebuild.
      await tx.execute(`INSERT INTO projection_watermarks (namespace,projection_name,source_sequence,status,updated_at)
        VALUES ($1,'temporal-read-model',0,'lagging',NOW())
        ON CONFLICT (namespace,projection_name) DO UPDATE
          SET source_sequence = 0, status = 'lagging', updated_at = EXCLUDED.updated_at`, [document.namespace]);
      return { namespace: document.namespace, records: document.records.length, modules: document.modules.length, definitions: document.definitions.length, relationships: document.relationships.length, assertions: document.assertions.length, temporal: true, projectionConsistency: projectionConsistencyReceipt({ local: false, canonicalSourceSequence, projectionSourceSequence: '0' }) };
    });
  }

  private async assertNamespace(tx: StorageProviderTx, namespace: string): Promise<void> {
    if (!(await tx.query('SELECT name FROM namespaces WHERE name = $1 FOR KEY SHARE', [namespace]))[0]) throw new TransferValidationError(`Namespace '${namespace}' does not exist.`);
  }
  private async assertSourcesAvailable(tx: Pick<StorageProvider, 'query'> | StorageProviderTx, document: TransferDocument): Promise<void> {
    for (const module of document.modules) {
      const moduleId = text(module.module_id); const version = text(module.module_version);
      if (!moduleId || !version) throw new TransferValidationError('Installed-module metadata must include module_id and module_version.');
      const rows = await tx.query<{ module_version: string }>('SELECT module_version FROM installed_modules WHERE namespace = $1 AND module_id = $2 AND status = $3', [document.namespace, moduleId, 'active']);
      if (!rows[0] || rows[0].module_version !== version) throw new TransferValidationError(`Imported source/module is unavailable: ${moduleId}@${version}. Install the exact trusted module before import.`);
    }
  }
  private async validateProvenance(tx: StorageProviderTx, document: TransferDocument): Promise<void> {
    const recordsById = new Map(document.records.map((row) => [text(row.record_id), row]));
    const recordIds = new Set(recordsById.keys());
    const logicalIds = new Set(document.records.map((row) => text(row.logical_id)).filter(Boolean));
    for (const record of document.records) {
      const schemaRecordId = text(record.schema_record_id);
      // A default-fallback schema is an established cross-namespace system artifact;
      // its exact provenance remains in the immutable row but is not duplicated into
      // each namespace export. All local/captured schema provenance must be present.
      if (schemaRecordId && recordsById.get(schemaRecordId)?.logical_type !== 'schema' && record.schema_resolution !== 'default-fallback') throw new TransferValidationError('Schema provenance must reference an imported schema record.');
    }
    for (const definition of document.definitions) {
      if (!recordIds.has(text(definition.definition_record_id))) throw new TransferValidationError('Definition provenance references a record absent from the import file.');
      const owner = text(definition.module_id);
      if (owner && owner !== 'core') {
        const installed = await tx.query<{ module_version: string }>('SELECT module_version FROM installed_modules WHERE namespace = $1 AND module_id = $2 AND status = $3', [document.namespace, owner, 'active']);
        if (!installed[0] || installed[0].module_version !== text(definition.module_version)) throw new TransferValidationError(`Definition owner/module is unavailable: ${owner}@${text(definition.module_version)}.`);
      }
    }
    for (const relationship of document.relationships) {
      for (const key of ['from_record_id', 'to_record_id']) if (!recordIds.has(text(relationship[key]))) throw new TransferValidationError(`Relationship provenance '${key}' references a record absent from the import file.`);
      if (!recordIds.has(text(relationship.definition_record_id)) && relationship.definition_source !== 'core-default') throw new TransferValidationError("Relationship provenance 'definition_record_id' references a record absent from the import file.");
      for (const key of ['from_logical_id', 'to_logical_id']) if (!logicalIds.has(text(relationship[key]))) throw new TransferValidationError(`Relationship provenance '${key}' references a logical record absent from the import file.`);
      if (!logicalIds.has(text(relationship.definition_logical_id)) && relationship.definition_source !== 'core-default') throw new TransferValidationError("Relationship provenance 'definition_logical_id' references a logical record absent from the import file.");
      if (relationship.endpoint_resolution !== 'resolved' && relationship.endpoint_resolution !== 'historical') throw new TransferValidationError('Only direct relationships with resolved or historical provenance can be imported.');
    }
    for (const assertion of document.assertions) {
      for (const key of ['source_record_id', 'target_record_id', 'definition_record_id', 'snapshot_record_id']) if (assertion[key] !== null && assertion[key] !== undefined && !recordIds.has(text(assertion[key]))) throw new TransferValidationError(`Assertion provenance '${key}' references a record absent from the import file.`);
      for (const key of ['source_logical_id', 'target_logical_id', 'definition_logical_id', 'snapshot_logical_id']) if (assertion[key] !== null && assertion[key] !== undefined && !logicalIds.has(text(assertion[key]))) throw new TransferValidationError(`Assertion provenance '${key}' references a logical record absent from the import file.`);
      const owner = required(text(assertion.owner_module_id), 'assertion owner_module_id'); const version = required(text(assertion.owner_module_version), 'assertion owner_module_version');
      if (owner !== 'core') { const installed = await tx.query<{ module_version: string }>('SELECT module_version FROM installed_modules WHERE namespace = $1 AND module_id = $2 AND status = $3', [document.namespace, owner, 'active']); if (!installed[0] || installed[0].module_version !== version) throw new TransferValidationError(`Assertion owner/module is unavailable: ${owner}@${version}.`); }
      for (const evidence of array(assertion.evidence_refs)) {
        if (!recordIds.has(text(evidence.evidence_record_id)) || !logicalIds.has(text(evidence.evidence_logical_id))) throw new TransferValidationError('Assertion evidence reference is absent from the import file.');
      }
    }
  }
  /**
   * P5A-08: resolve the currently configured embedding provider/model once
   * per import, before opening the write transaction. When no provider is
   * configured (or `modelInfo()` rejects for any reason) both
   * `currentProvider` and `currentModel` stay `null`; the reconciliation
   * loop below treats "absent" as a mismatch trigger, so eligible rows are
   * still queued (P5-D1: durable embedding lifecycle outcome reachable from
   * every write path).
   */
  private async resolveCurrentEmbedding(): Promise<{ provider: string | null; model: string | null }> {
    if (!this.embeddings) return { provider: null, model: null };
    try {
      const info = await this.embeddings.modelInfo();
      return { provider: info.provider, model: info.model };
    } catch {
      return { provider: null, model: null };
    }
  }

  /**
   * P5A-08: post-import mandatory-embedding reconciliation. For each
   * imported `user`/`imported`-kind record, evaluate the mismatch
   * condition against the currently configured provider/model:
   *
   *   - declared `null` (absent) → mismatch → enqueue
   *   - declared non-null AND `declaredProvider !== currentProvider`
   *     OR `declaredModel !== currentModel` → mismatch → enqueue
   *   - declared non-null AND both fields equal current → match →
   *     leave alone (trust the imported `embedding_state` as final)
   *
   * The kind gate and canonical INSERT live in the shared helper
   * `enqueueEligibleEmbeddingQueueRow` (P5A-08). `system`/`internal`
   * rows are skipped at the gate (no-op per P5-D1).
   *
   * Non-string `embedding_provider`/`embedding_model` values from the
   * imported row are defensively coerced to `null` and therefore treated
   * as "absent" (mismatch → enqueue). Runs inside the existing write
   * transaction so the FK to `record_versions.record_id` is satisfied
   * within the same commit; import never blocks on the enqueue decision.
   */
  private async reconcileImportedEmbeddingQueue(
    tx: StorageProviderTx,
    records: readonly Record<string, unknown>[],
    currentEmbedding: { provider: string | null; model: string | null },
  ): Promise<void> {
    const { provider: currentProvider, model: currentModel } = currentEmbedding;
    for (const row of records) {
      const recordKind = text(row.record_kind);
      // Reuse the P5-D1 gate (kind filter). For system/internal this is a no-op.
      if (recordKind !== 'user' && recordKind !== 'imported') continue;
      const declaredProvider =
        typeof row.embedding_provider === 'string' ? row.embedding_provider : null;
      const declaredModel =
        typeof row.embedding_model === 'string' ? row.embedding_model : null;
      const declaredMatchesCurrent =
        declaredProvider !== null
        && declaredProvider === currentProvider
        && declaredModel !== null
        && declaredModel === currentModel;
      if (declaredMatchesCurrent) continue; // trust the imported state; do not enqueue
      await enqueueEligibleEmbeddingQueueRow(tx, {
        recordId: text(row.record_id),
        namespace: text(row.namespace),
        logicalId: text(row.logical_id),
        recordKind,
      });
    }
  }

  private async insertRecord(tx: StorageProviderTx, row: Record<string, unknown>): Promise<void> {
    const logicalId = required(text(row.logical_id), 'record logical_id'); const recordId = required(text(row.record_id), 'record record_id');
    // Current pointers are updated only by the current immutable version; historical
    // rows may occur first in a version-aware export and must not fabricate a pointer.
    // Ensure historical versions have their parent before their immutable row. The
    // current row later advances this placeholder to the captured current identity.
    if (!row.is_current) await tx.execute(`INSERT INTO logical_records (logical_id,namespace,logical_type,record_kind,current_record_id,latest_version,created_at,created_by,updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$7) ON CONFLICT (namespace,logical_id) DO NOTHING`, [logicalId, row.namespace, row.logical_type, row.record_kind, recordId, row.version, row.created_at, row.created_by]);
    else await tx.execute(`INSERT INTO logical_records (logical_id,namespace,logical_type,record_kind,current_record_id,latest_version,created_at,created_by,updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$7) ON CONFLICT (namespace,logical_id) DO UPDATE SET current_record_id=EXCLUDED.current_record_id, latest_version=EXCLUDED.latest_version, updated_at=EXCLUDED.updated_at`, [logicalId, row.namespace, row.logical_type, row.record_kind, recordId, row.version, row.created_at, row.created_by]);
    await tx.execute(`INSERT INTO record_versions (record_id,logical_id,namespace,logical_type,record_kind,version,is_current,status,title,summary,content,payload,metadata,tags,schema_logical_id,schema_record_id,schema_version,schema_namespace,schema_resolution,previous_version_id,change_reason,evidence_mode,source,confidence,valid_from,valid_to,content_hash,embedding_text,embedding_text_hash,embedding_provider,embedding_model,embedding_dimensions,embedding_state,embedded_at,created_at,created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34,$35,$36)`, [recordId, logicalId, row.namespace, row.logical_type, row.record_kind, row.version, row.is_current, row.status, row.title ?? null, row.summary ?? null, row.content ?? null, json(row.payload), json(row.metadata), row.tags ?? [], row.schema_logical_id ?? null, row.schema_record_id ?? null, row.schema_version ?? null, row.schema_namespace ?? null, row.schema_resolution ?? 'none', row.previous_version_id ?? null, row.change_reason ?? null, row.evidence_mode, json(row.source), row.confidence ?? null, row.valid_from ?? null, row.valid_to ?? null, row.content_hash ?? null, row.embedding_text ?? null, row.embedding_text_hash ?? null, row.embedding_provider ?? null, row.embedding_model ?? null, row.embedding_dimensions ?? null, row.embedding_state, row.embedded_at ?? null, row.created_at, row.created_by]);
  }
  private async insertModule(tx: StorageProviderTx, row: Record<string, unknown>): Promise<void> { await tx.execute(`INSERT INTO installed_modules (namespace,module_id,installation_logical_id,module_version,source_kind,source_location,canonical_source_location,entrypoint,source_integrity,api_version,installation_record_id,status,installation_fingerprint,configuration,installed_at,installed_by,updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$15) ON CONFLICT (namespace,module_id) DO UPDATE SET installation_logical_id=EXCLUDED.installation_logical_id,module_version=EXCLUDED.module_version,source_kind=EXCLUDED.source_kind,source_location=EXCLUDED.source_location,canonical_source_location=EXCLUDED.canonical_source_location,entrypoint=EXCLUDED.entrypoint,source_integrity=EXCLUDED.source_integrity,api_version=EXCLUDED.api_version,installation_record_id=EXCLUDED.installation_record_id,status=EXCLUDED.status,installation_fingerprint=EXCLUDED.installation_fingerprint,configuration=EXCLUDED.configuration,updated_at=EXCLUDED.updated_at`, [row.namespace, row.module_id, row.installation_logical_id, row.module_version, row.source_kind, row.source_location, row.canonical_source_location, row.entrypoint, row.source_integrity ?? null, row.api_version, row.installation_record_id ?? null, row.status, row.installation_fingerprint, json(row.configuration), row.installed_at, row.installed_by]); }
  private async insertDefinition(tx: StorageProviderTx, row: Record<string, unknown>): Promise<void> { await tx.execute(`INSERT INTO active_relationship_definitions (namespace,definition_logical_id,definition_record_id,definition_version,module_id,module_version,predicate,is_default,category,policy,projection_watermark) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`, [row.namespace, row.definition_logical_id, row.definition_record_id, row.definition_version, row.module_id, row.module_version, row.predicate ?? null, row.is_default, row.category, json(row.policy), row.projection_watermark]); }
  private async insertRelationship(tx: StorageProviderTx, row: Record<string, unknown>): Promise<void> { await tx.execute(`INSERT INTO relationships (relationship_id,namespace,category,relationship_type,from_ref_type,from_ref_id,to_ref_type,to_ref_id,system_managed,reason,metadata,created_at,created_by,from_logical_id,to_logical_id,from_record_id,to_record_id,definition_logical_id,definition_record_id,definition_source,module_id,endpoint_resolution,logical_relationship_id,predecessor_relationship_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24)`, [row.relationship_id,row.namespace,row.category,row.relationship_type,row.from_ref_type,row.from_ref_id,row.to_ref_type,row.to_ref_id,row.system_managed,row.reason ?? null,json(row.metadata),row.created_at,row.created_by,row.from_logical_id,row.to_logical_id,row.from_record_id,row.to_record_id,row.definition_logical_id,row.definition_record_id,row.definition_source,row.module_id,row.endpoint_resolution,row.logical_relationship_id ?? row.relationship_id,row.predecessor_relationship_id ?? null]); }
  private async insertAssertion(tx: StorageProviderTx, row: Record<string, unknown>): Promise<void> {
    await tx.execute(`INSERT INTO relationship_assertions (assertion_id,namespace,predicate,category,source_namespace,source_logical_id,source_record_id,target_namespace,target_logical_id,target_record_id,definition_logical_id,definition_record_id,owner_module_id,owner_module_version,snapshot_namespace,snapshot_logical_id,snapshot_record_id,reason,confidence,actor_kind,actor_id,metadata,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23)`, [row.assertion_id,row.namespace,row.predicate,row.category,row.source_namespace,row.source_logical_id,row.source_record_id,row.target_namespace,row.target_logical_id,row.target_record_id,row.definition_logical_id,row.definition_record_id,row.owner_module_id,row.owner_module_version,row.snapshot_namespace ?? null,row.snapshot_logical_id ?? null,row.snapshot_record_id ?? null,row.reason ?? null,row.confidence ?? null,row.actor_kind,row.actor_id,json(row.metadata) ?? '{}',row.created_at]);
    for (const evidence of array(row.evidence_refs)) await tx.execute(`INSERT INTO assertion_evidence_refs (assertion_id,ordinal,evidence_namespace,evidence_logical_id,evidence_record_id,role) VALUES ($1,$2,$3,$4,$5,$6)`, [row.assertion_id,evidence.ordinal,evidence.evidence_namespace,evidence.evidence_logical_id,evidence.evidence_record_id,evidence.role]);
  }
}

function parseDocument(lines: readonly string[]): TransferDocument {
  if (!lines.length) throw new TransferValidationError('Import file is empty.');
  const parsed = lines.filter((line) => line.trim()).map((line, index) => { try { return JSON.parse(line) as TransferLine; } catch { throw new TransferValidationError(`Invalid JSONL at line ${index + 1}.`); } });
  const [header, ...entries] = parsed;
  if (header.kind !== 'header') throw new TransferValidationError('Unsupported or missing JSONL transfer header.');
  const temporal = header.format === TEMPORAL_JSONL_TRANSFER_FORMAT && header.version === TEMPORAL_JSONL_TRANSFER_VERSION;
  const phase2 = header.format === JSONL_TRANSFER_FORMAT && header.version === JSONL_TRANSFER_VERSION;
  if (!temporal && !phase2) throw new TransferValidationError('Unsupported or missing JSONL transfer header.');
  const namespace = required(header.namespace, 'header namespace'); const document: TransferDocument = { temporal, namespace, records: [], recordTemporalRevisions: [], modules: [], definitions: [], relationships: [], assertions: [], segments: [], segmentRevisions: [], lifecycleEvents: [], projectionWork: [], projectionWatermarks: [] };
  const keys: Record<string, keyof Omit<TransferDocument, 'namespace' | 'temporal'>> = { record: 'records', 'record-temporal-revision': 'recordTemporalRevisions', module: 'modules', definition: 'definitions', relationship: 'relationships', assertion: 'assertions', segment: 'segments', 'segment-revision': 'segmentRevisions', 'lifecycle-event': 'lifecycleEvents', 'projection-work': 'projectionWork', 'projection-watermark': 'projectionWatermarks' };
  for (const entry of entries) { if (!entry.value || !keys[entry.kind] || (!temporal && !['record', 'module', 'definition', 'relationship', 'assertion'].includes(entry.kind))) throw new TransferValidationError('JSONL entry kind/value is invalid.'); if (entry.value.namespace !== namespace) throw new TransferValidationError('Every transfer entry must use the header namespace.'); document[keys[entry.kind]].push(entry.value); }
  return document;
}
function required(value: unknown, name: string): string { if (typeof value !== 'string' || !value.trim()) throw new TransferValidationError(`${name} is required.`); return value; }
function text(value: unknown): string { return typeof value === 'string' ? value : ''; }
function json(value: unknown): string | null { return value === undefined || value === null ? null : JSON.stringify(value); }
function array(value: unknown): Record<string, unknown>[] { if (!Array.isArray(value) || value.some((item) => !item || typeof item !== 'object' || Array.isArray(item))) throw new TransferValidationError('Assertion evidence_refs must be an array of objects.'); return value as Record<string, unknown>[]; }
function stableRowKey(row: Record<string, unknown>): string { return String(row.logical_id ?? row.logicalId ?? row.module_id ?? row.moduleId ?? row.definition_logical_id ?? row.definitionLogicalId ?? row.relationship_id ?? row.relationshipId ?? row.assertion_id ?? row.assertionId ?? ''); }
function validateTemporalDocument(document: TransferDocument): void {
  const records = new Set(document.records.map((row) => text(row.record_id))); const assertions = new Set(document.assertions.map((row) => text(row.assertion_id))); const externalCoreDefinitionRecords = new Set(document.relationships.filter((row) => row.definition_source === 'core-default').map((row) => text(row.definition_record_id))); const segments = new Map(document.segments.map((row) => [text(row.segment_id), row])); const revisions = new Set(document.segmentRevisions.map((row) => text(row.revision_id))); let previousSequence = 0;
  for (const row of document.recordTemporalRevisions) { if (!records.has(text(row.record_id))) throw new TransferValidationError('Temporal record revision references a record absent from the import file.'); validateTime(row); }
  for (const row of document.segments) { for (const key of ['source_record_id', 'target_record_id']) if (!records.has(text(row[key]))) throw new TransferValidationError(`Temporal segment ${key} references a record absent from the import file.`); if (!records.has(text(row.definition_record_id)) && !externalCoreDefinitionRecords.has(text(row.definition_record_id))) throw new TransferValidationError('Temporal segment definition_record_id references neither an imported record nor an established core default.'); if (row.representation === 'asserted' && !assertions.has(text(row.assertion_id))) throw new TransferValidationError('Asserted temporal segment references an assertion absent from the import file.'); if (row.representation === 'direct' && row.assertion_id) throw new TransferValidationError('Direct temporal segment cannot name an assertion.'); if (!row.policy_json || typeof row.policy_json !== 'object' || Array.isArray(row.policy_json) || policyDigest(row.policy_json as { carryPolicy: 'always' | 'untilInvalidated' | 'revalidate' | 'recompute' | 'never' }) !== text(row.policy_digest)) throw new TransferValidationError('Temporal segment policy digest is invalid.'); if ((row.policy_json as Record<string, unknown>).carryPolicy === 'never' && row.inherited_from_segment_id) throw new TransferValidationError('Never-policy segment cannot inherit history.'); }
  for (const row of document.segmentRevisions) { if (!segments.has(text(row.segment_id))) throw new TransferValidationError('Temporal revision references a segment absent from the import file.'); validateTime(row); if (row.corrected_from_revision_id && (!revisions.has(text(row.corrected_from_revision_id)) || text(row.corrected_from_revision_id) === text(row.revision_id))) throw new TransferValidationError('Temporal correction references a revision absent from the import file.'); }
  for (const row of document.lifecycleEvents) { if (!segments.has(text(row.segment_id)) || (row.revision_id && !revisions.has(text(row.revision_id)))) throw new TransferValidationError('Lifecycle event references temporal history absent from the import file.'); const sequence = Number(row.source_sequence); if (!Number.isSafeInteger(sequence) || sequence <= previousSequence) throw new TransferValidationError('Lifecycle event source sequences must be strictly increasing.'); previousSequence = sequence; }
  for (const row of document.projectionWork) { if (!segments.has(text(row.segment_id))) throw new TransferValidationError('Projection work references a segment absent from the import file.'); const sequence = Number(row.source_sequence); if (!Number.isSafeInteger(sequence) || sequence < 1 || sequence > previousSequence) throw new TransferValidationError('Projection work source sequence is outside canonical lifecycle history.'); }
  for (const row of document.projectionWatermarks) { const sequence = Number(row.source_sequence); if (!text(row.projection_name) || !Number.isSafeInteger(sequence) || sequence < 0 || sequence > previousSequence) throw new TransferValidationError('Projection watermark contradicts canonical lifecycle history.'); }
}
function validateTime(row: Record<string, unknown>): void { const known = row.valid_time_kind === 'known'; const from = row.valid_from; const to = row.valid_to; if (known ? typeof from !== 'string' || (typeof to === 'string' && Date.parse(to) <= Date.parse(from)) : from !== null && from !== undefined) throw new TransferValidationError('Temporal interval is invalid.'); }
