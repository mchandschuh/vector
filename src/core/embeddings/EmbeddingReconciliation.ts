import type { EmbeddingProvider } from '../contracts/EmbeddingProvider.js';
import type { StorageProvider, StorageProviderTx } from '../contracts/StorageProvider.js';
import { compareEmbeddingIdentity, embeddingTextHash, type ExpectedEmbeddingIdentity } from './EmbeddingIdentity.js';
import { enqueueEligibleEmbeddingQueueRow } from './EmbeddingQueueWriter.js';
import { buildEmbeddingTextForWorker, type EmbeddableRecordRow } from './EmbeddingWorker.js';

export const EMBEDDING_RECONCILIATION_CATEGORIES = [
  'complete',
  'missing-vector',
  'missing-identity',
  'stale-identity',
  'failed-with-queue',
  'failed-without-queue',
  'pending-with-queue',
  'pending-without-queue',
  'queue-record-mismatch',
  'stale-lease',
  'excluded-by-policy',
  'empty-record',
] as const;

export type EmbeddingReconciliationCategory = typeof EMBEDDING_RECONCILIATION_CATEGORIES[number];

export interface EmbeddingReconciliationOptions {
  readonly storage: StorageProvider;
  readonly embeddings: EmbeddingProvider;
}

export interface EmbeddingReconciliationRunOptions {
  readonly namespaces?: readonly string[];
  /** Include historical versions; default is current versions only. */
  readonly allRecordVersions?: boolean;
  /** Include system/internal records and explicitly queue them for repair. */
  readonly allRecords?: boolean;
  readonly dryRun?: boolean;
  /** Optional configured dimension override when modelInfo omits it. */
  readonly embeddingDimensions?: number;
}

export interface EmbeddingReconciliationRow extends EmbeddableRecordRow {
  readonly record_id: string;
  readonly is_current: boolean;
  readonly status: 'active' | 'deleted' | 'superseded' | 'draft';
  readonly embedding_state: 'pending' | 'completed' | 'failed';
  readonly embedding_text_hash: string | null;
  readonly embedding_provider: string | null;
  readonly embedding_model: string | null;
  readonly embedding_dimensions: number | null;
  readonly has_embedding: boolean;
  readonly queue_record_id: string | null;
  readonly queue_namespace: string | null;
  readonly queue_logical_id: string | null;
  readonly queue_status: 'pending' | 'in_progress' | 'completed' | 'failed' | null;
  readonly queue_claimed_at: string | null;
}

export interface EmbeddingReconciliationFinding {
  readonly recordId: string;
  readonly logicalId: string;
  readonly namespace: string;
  readonly recordKind: EmbeddableRecordRow['record_kind'];
  readonly category: EmbeddingReconciliationCategory;
  readonly reasons: readonly string[];
  readonly repaired: boolean;
}

export interface EmbeddingReconciliationResult {
  readonly namespaces: readonly string[];
  readonly allRecordVersions: boolean;
  readonly allRecords: boolean;
  readonly dryRun: boolean;
  readonly scanned: number;
  readonly candidates: number;
  readonly requeued: number;
  readonly unchanged: number;
  readonly excluded: number;
  readonly categories: Readonly<Record<EmbeddingReconciliationCategory, number>>;
  readonly findings: readonly EmbeddingReconciliationFinding[];
}

interface ClassifiedRow {
  readonly row: EmbeddingReconciliationRow;
  readonly category: EmbeddingReconciliationCategory;
  readonly reasons: readonly string[];
  readonly expected?: ExpectedEmbeddingIdentity;
}

const EMPTY_NAMESPACES: readonly string[] = Object.freeze([]);
const NON_REPAIRABLE = new Set<EmbeddingReconciliationCategory>(['complete', 'pending-with-queue', 'excluded-by-policy', 'empty-record']);

export function isEmptyEmbeddingRecord(row: EmbeddingReconciliationRow): boolean {
  return !(
    (typeof row.title === 'string' && row.title.trim() !== '')
    || (typeof row.summary === 'string' && row.summary.trim() !== '')
    || (typeof row.content === 'string' && row.content.trim() !== '')
    || (row.payload !== null && row.payload !== undefined && typeof row.payload === 'object' && !Array.isArray(row.payload) && Object.keys(row.payload as Record<string, unknown>).length > 0)
    || (Array.isArray(row.tags) && row.tags.length > 0)
  );
}

export function classifyEmbeddingRow(
  row: EmbeddingReconciliationRow,
  expected: ExpectedEmbeddingIdentity,
  allRecords: boolean,
  now = Date.now(),
): ClassifiedRow {
  if (isEmptyEmbeddingRecord(row)) return { row, category: 'empty-record', reasons: ['EMBEDDING_TEXT_EMPTY'] };
  if (row.status !== 'active') {
    return { row, category: 'excluded-by-policy', reasons: ['RECORD_STATUS_EXCLUDED'] };
  }
  if (!allRecords && row.record_kind !== 'user' && row.record_kind !== 'imported') {
    return { row, category: 'excluded-by-policy', reasons: ['RECORD_KIND_EXCLUDED'] };
  }
  if (row.queue_record_id !== null && (row.queue_namespace !== row.namespace || row.queue_logical_id !== row.logical_id)) {
    return { row, category: 'queue-record-mismatch', reasons: ['QUEUE_RECORD_IDENTITY_MISMATCH'] };
  }
  if (row.queue_status === 'in_progress' && row.queue_claimed_at !== null && now - Date.parse(row.queue_claimed_at) >= 5 * 60 * 1000) {
    return { row, category: 'stale-lease', reasons: ['EMBEDDING_QUEUE_LEASE_EXPIRED'] };
  }
  if (row.embedding_state === 'failed') {
    return { row, category: row.queue_record_id === null ? 'failed-without-queue' : row.queue_status === 'failed' ? 'failed-with-queue' : 'queue-record-mismatch', reasons: ['EMBEDDING_FAILED'] };
  }
  if (row.embedding_state === 'pending') {
    return { row, category: row.queue_record_id === null ? 'pending-without-queue' : row.queue_status === 'pending' || row.queue_status === 'in_progress' ? 'pending-with-queue' : 'queue-record-mismatch', reasons: ['EMBEDDING_PENDING'] };
  }
  if (!row.has_embedding) return { row, category: 'missing-vector', reasons: ['EMBEDDING_VECTOR_MISSING'], expected };
  const comparison = compareEmbeddingIdentity({
    embeddingState: row.embedding_state,
    embeddingTextHash: row.embedding_text_hash,
    embeddingProvider: row.embedding_provider,
    embeddingModel: row.embedding_model,
    embeddingDimensions: row.embedding_dimensions,
  }, expected);
  if (comparison.stale) {
    const missing = comparison.reasons.some((reason) => reason.endsWith('_MISSING'));
    return { row, category: missing ? 'missing-identity' : 'stale-identity', reasons: comparison.reasons, expected };
  }
  if (row.queue_status === 'completed') return { row, category: 'complete', reasons: [] };
  return { row, category: 'queue-record-mismatch', reasons: ['QUEUE_STATUS_NOT_COMPLETED'], expected };
}

export class EmbeddingReconciliation {
  private readonly storage: StorageProvider;
  private readonly embeddings: EmbeddingProvider;

  constructor(options: EmbeddingReconciliationOptions) {
    this.storage = options.storage;
    this.embeddings = options.embeddings;
  }

  async reconcile(options: EmbeddingReconciliationRunOptions = {}): Promise<EmbeddingReconciliationResult> {
    const namespaces = normalizeNamespaces(options.namespaces);
    const allRecordVersions = options.allRecordVersions === true;
    const allRecords = options.allRecords === true;
    const dryRun = options.dryRun === true;
    const model = await this.embeddings.modelInfo();
    const dimensions = options.embeddingDimensions ?? model.dimensions;
    if (!dimensions || dimensions < 1) throw new Error('Embedding dimensions are required for reconciliation.');
    const expectedBase = { embeddingProvider: model.provider, embeddingModel: model.model, embeddingDimensions: dimensions };

    const inspect = async (query: <T>(sql: string, params?: unknown[]) => Promise<T[]>): Promise<ClassifiedRow[]> => {
      const rows = await query<EmbeddingReconciliationRow>(this.selectSql(namespaces, allRecordVersions), namespaces.length > 0 ? [namespaces] : []);
      return rows.map((row) => {
        const text = buildEmbeddingTextForWorker(row);
        return classifyEmbeddingRow(row, { ...expectedBase, embeddingTextHash: embeddingTextHash(text) }, allRecords);
      });
    };

    let classified: ClassifiedRow[];
    let requeueable: ClassifiedRow[] = [];
    const run = async (query: <T>(sql: string, params?: unknown[]) => Promise<T[]>, tx?: StorageProviderTx): Promise<ClassifiedRow[]> => {
      const result = await inspect(query);
      const candidates = result.filter((item) => !NON_REPAIRABLE.has(item.category) && !(item.category === 'queue-record-mismatch' && item.row.queue_status === 'in_progress' && item.row.queue_claimed_at !== null && Date.now() - Date.parse(item.row.queue_claimed_at) < 5 * 60 * 1000));
      if (!dryRun && tx) for (const item of candidates) await this.repair(tx, item, allRecords);
      requeueable = candidates;
      return result;
    };
    if (dryRun) {
      classified = await run((sql, params) => this.storage.query(sql, params));
    } else {
      classified = await this.storage.withTransaction(async (tx) => run((sql, params) => tx.query(sql, params), tx));
    }
    const categories = emptyCategoryCounts();
    for (const item of classified) categories[item.category] += 1;
    const findings = classified.map((item) => ({
      recordId: item.row.record_id,
      logicalId: item.row.logical_id,
      namespace: item.row.namespace,
      recordKind: item.row.record_kind,
      category: item.category,
      reasons: item.reasons,
      repaired: !dryRun && requeueable.includes(item),
    }));
    return {
      namespaces,
      allRecordVersions,
      allRecords,
      dryRun,
      scanned: classified.length,
      candidates: requeueable.length,
      requeued: dryRun ? 0 : requeueable.length,
      unchanged: classified.length - requeueable.length,
      excluded: categories['excluded-by-policy'],
      categories,
      findings,
    };
  }

  private selectSql(namespaces: readonly string[], allRecordVersions: boolean): string {
    const current = allRecordVersions ? '' : ' AND rv.is_current = true';
    const namespace = namespaces.length > 0 ? ' AND rv.namespace = ANY($1::text[])' : '';
    return `SELECT rv.record_id, rv.logical_id, rv.namespace, rv.record_kind, rv.is_current, rv.status,
                   rv.title, rv.summary, rv.content, rv.payload, rv.tags,
                   rv.embedding_state, rv.embedding_text_hash, rv.embedding_provider,
                   rv.embedding_model, rv.embedding_dimensions, (rv.embedding IS NOT NULL) AS has_embedding,
                   q.record_id AS queue_record_id, q.namespace AS queue_namespace,
                   q.logical_id AS queue_logical_id, q.status AS queue_status, q.claimed_at AS queue_claimed_at
              FROM record_versions rv
              LEFT JOIN embedding_queue q ON q.record_id = rv.record_id
             WHERE rv.status IN ('active', 'deleted', 'superseded', 'draft')${current}${namespace}
             ORDER BY rv.namespace, rv.logical_id, rv.version`;
  }

  private async repair(tx: StorageProviderTx, item: ClassifiedRow, allRecords: boolean): Promise<void> {
    const row = item.row;
    if (item.category === 'queue-record-mismatch' && row.queue_status === 'in_progress' && row.queue_claimed_at !== null && Date.now() - Date.parse(row.queue_claimed_at) < 5 * 60 * 1000) return;
    if (row.has_embedding) {
      await tx.execute(
        `UPDATE record_versions
            SET prior_embedding = COALESCE(prior_embedding, embedding),
                prior_embedding_provider = COALESCE(prior_embedding_provider, embedding_provider),
                prior_embedding_model = COALESCE(prior_embedding_model, embedding_model),
                prior_embedding_dimensions = COALESCE(prior_embedding_dimensions, embedding_dimensions),
                prior_embedding_text_hash = COALESCE(prior_embedding_text_hash, embedding_text_hash),
                prior_embedded_at = COALESCE(prior_embedded_at, embedded_at),
                embedding = NULL, embedding_text = NULL, embedding_text_hash = NULL,
                embedding_provider = NULL, embedding_model = NULL, embedding_dimensions = NULL,
                embedding_state = 'pending', embedded_at = NULL
          WHERE record_id = $1`,
        [row.record_id],
      );
    } else if (row.embedding_state !== 'pending') {
      await tx.execute("UPDATE record_versions SET embedding_state = 'pending' WHERE record_id = $1", [row.record_id]);
    }
    if (row.queue_record_id !== null) {
      await tx.execute(
        `UPDATE embedding_queue
            SET namespace = $2, logical_id = $3,
                status = 'pending', attempt_count = 0, next_attempt_at = NOW(), last_error = NULL,
                claimed_by = NULL, claimed_at = NULL, completed_at = NULL
          WHERE record_id = $1`,
        [row.record_id, row.namespace, row.logical_id],
      );
    } else if (allRecords) {
      await tx.execute(
        `INSERT INTO embedding_queue (record_id, namespace, logical_id)
         VALUES ($1, $2, $3) ON CONFLICT (record_id) DO NOTHING`,
        [row.record_id, row.namespace, row.logical_id],
      );
    } else {
      await enqueueEligibleEmbeddingQueueRow(tx, { recordId: row.record_id, namespace: row.namespace, logicalId: row.logical_id, recordKind: row.record_kind });
    }
  }
}

function normalizeNamespaces(namespaces: readonly string[] | undefined): readonly string[] {
  if (!namespaces || namespaces.length === 0) return EMPTY_NAMESPACES;
  return Array.from(new Set(namespaces.filter((namespace) => typeof namespace === 'string' && namespace.trim() !== '').map((namespace) => namespace.trim())));
}

function emptyCategoryCounts(): Record<EmbeddingReconciliationCategory, number> {
  return Object.fromEntries(EMBEDDING_RECONCILIATION_CATEGORIES.map((category) => [category, 0])) as Record<EmbeddingReconciliationCategory, number>;
}
