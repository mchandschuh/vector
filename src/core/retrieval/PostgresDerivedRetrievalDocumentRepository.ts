import type { StorageProvider, StorageProviderTx } from '../contracts/StorageProvider.js';
import type {
  DerivedRetrievalDocument,
  DerivedRetrievalDocumentInput,
  DerivedRetrievalDocumentRepository,
  DerivedRetrievalDocumentState,
} from './contracts.js';

type DocumentRow = {
  document_id: string;
  namespace: string;
  content: string;
  source_watermark: string;
  valid_scope: Record<string, unknown>;
  transaction_scope: Record<string, unknown>;
  embedding_provider: string;
  embedding_model: string;
  embedding_dimensions: number;
  embedding_text_hash: string;
  algorithm_version: string;
  state: DerivedRetrievalDocumentState;
  created_at: string;
  invalidated_at: string | null;
  invalidated_by_assertion_id: string | null;
};

/** Generic PostgreSQL persistence for disposable retrieval accelerators (P5B-02). */
export class PostgresDerivedRetrievalDocumentRepository implements DerivedRetrievalDocumentRepository {
  constructor(private readonly storage: Pick<StorageProvider, 'withTransaction' | 'query'>) {}

  async create(input: DerivedRetrievalDocumentInput): Promise<DerivedRetrievalDocument> {
    return this.storage.withTransaction((tx) => this.createInTransaction(tx, input));
  }

  async createInTransaction(tx: StorageProviderTx, input: DerivedRetrievalDocumentInput): Promise<DerivedRetrievalDocument> {
    validateInput(input);
    await tx.execute(
      `INSERT INTO derived_retrieval_documents (
        document_id, namespace, content, source_watermark, valid_scope, transaction_scope,
        embedding_provider, embedding_model, embedding_dimensions, embedding_text_hash,
        algorithm_version, state, created_at
      ) VALUES ($1, $2, $3, $4::bigint, $5::jsonb, $6::jsonb, $7, $8, $9, $10, $11, 'active', $12)`,
      [
        input.documentId, input.namespace, input.content, input.sourceWatermark,
        JSON.stringify(input.validScope), JSON.stringify(input.transactionScope),
        input.embeddingProvider, input.embeddingModel, input.embeddingDimensions,
        input.embeddingTextHash, input.algorithmVersion, input.createdAt,
      ],
    );
    for (const [ordinal, assertionId] of input.sourceAssertionIds.entries()) {
      await tx.execute(
        'INSERT INTO derived_retrieval_document_assertions (document_id, assertion_id, ordinal) VALUES ($1, $2, $3)',
        [input.documentId, assertionId, ordinal],
      );
    }
    for (const [ordinal, recordId] of input.sourceVersionIds.entries()) {
      await tx.execute(
        'INSERT INTO derived_retrieval_document_versions (document_id, record_id, ordinal) VALUES ($1, $2, $3)',
        [input.documentId, recordId, ordinal],
      );
    }
    return Object.freeze({ ...input, sourceAssertionIds: Object.freeze([...input.sourceAssertionIds]), sourceVersionIds: Object.freeze([...input.sourceVersionIds]), state: 'active' });
  }

  async get(documentId: string): Promise<DerivedRetrievalDocument | null> {
    const rows = await this.storage.query<DocumentRow>('SELECT * FROM derived_retrieval_documents WHERE document_id = $1', [documentId]);
    return rows[0] ? this.load(rows[0]) : null;
  }

  async list(namespace: string, state?: DerivedRetrievalDocumentState): Promise<readonly DerivedRetrievalDocument[]> {
    const rows = await this.storage.query<DocumentRow>(
      `SELECT * FROM derived_retrieval_documents WHERE namespace = $1${state ? ' AND state = $2' : ''} ORDER BY document_id`,
      state ? [namespace, state] : [namespace],
    );
    return Promise.all(rows.map((row) => this.load(row)));
  }

  async invalidateActiveInNamespaceInTransaction(
    tx: StorageProviderTx,
    namespace: string,
    invalidatedByAssertionId: string,
    invalidatedAt: string,
  ): Promise<number> {
    return tx.execute(
      `UPDATE derived_retrieval_documents
          SET state = 'invalidated', invalidated_at = $1, invalidated_by_assertion_id = $2
        WHERE namespace = $3 AND state = 'active'`,
      [invalidatedAt, invalidatedByAssertionId, namespace],
    );
  }

  private async load(row: DocumentRow): Promise<DerivedRetrievalDocument> {
    const [assertions, versions] = await Promise.all([
      this.storage.query<{ assertion_id: string }>('SELECT assertion_id FROM derived_retrieval_document_assertions WHERE document_id = $1 ORDER BY ordinal', [row.document_id]),
      this.storage.query<{ record_id: string }>('SELECT record_id FROM derived_retrieval_document_versions WHERE document_id = $1 ORDER BY ordinal', [row.document_id]),
    ]);
    return Object.freeze({
      documentId: row.document_id, namespace: row.namespace, content: row.content,
      sourceWatermark: row.source_watermark, sourceAssertionIds: Object.freeze(assertions.map(({ assertion_id }) => assertion_id)),
      sourceVersionIds: Object.freeze(versions.map(({ record_id }) => record_id)),
      validScope: Object.freeze({ ...row.valid_scope }), transactionScope: Object.freeze({ ...row.transaction_scope }),
      embeddingProvider: row.embedding_provider, embeddingModel: row.embedding_model,
      embeddingDimensions: row.embedding_dimensions, embeddingTextHash: row.embedding_text_hash,
      algorithmVersion: row.algorithm_version, state: row.state,
      createdAt: new Date(row.created_at).toISOString(),
      ...(row.invalidated_at ? { invalidatedAt: new Date(row.invalidated_at).toISOString() } : {}),
      ...(row.invalidated_by_assertion_id ? { invalidatedByAssertionId: row.invalidated_by_assertion_id } : {}),
    });
  }
}

function validateInput(input: DerivedRetrievalDocumentInput): void {
  if (!input.documentId.trim() || !input.namespace.trim() || !input.content.trim()) throw new Error('Derived retrieval document identity, namespace, and content are required.');
  if (!/^[1-9][0-9]*$/.test(input.sourceWatermark)) throw new Error('Derived retrieval document source watermark must be a positive integer.');
  if (!input.sourceAssertionIds.length || new Set(input.sourceAssertionIds).size !== input.sourceAssertionIds.length || input.sourceAssertionIds.some((id) => !id.trim())) throw new Error('Derived retrieval document source assertion IDs must be non-empty and unique.');
  if (!input.sourceVersionIds.length || new Set(input.sourceVersionIds).size !== input.sourceVersionIds.length || input.sourceVersionIds.some((id) => !id.trim())) throw new Error('Derived retrieval document source version IDs must be non-empty and unique.');
  if (!input.embeddingProvider.trim() || !input.embeddingModel.trim() || !input.algorithmVersion.trim() || !/^sha256:[0-9a-f]{64}$/.test(input.embeddingTextHash) || !Number.isInteger(input.embeddingDimensions) || input.embeddingDimensions < 1) throw new Error('Derived retrieval document embedding identity is invalid.');
}