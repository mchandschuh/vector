import type { StorageProviderTx } from '../contracts/StorageProvider.js';

export const DERIVED_RETRIEVAL_DOCUMENT_STATES = ['active', 'invalidated'] as const;
export type DerivedRetrievalDocumentState = (typeof DERIVED_RETRIEVAL_DOCUMENT_STATES)[number];

/** Immutable source/provenance supplied when a generic derived document is materialized. */
export interface DerivedRetrievalDocumentInput {
  readonly documentId: string;
  readonly namespace: string;
  readonly content: string;
  /** Maximum global relationship-assertion ingestion sequence represented by this document. */
  readonly sourceWatermark: string;
  readonly sourceAssertionIds: readonly string[];
  readonly sourceVersionIds: readonly string[];
  /** Closed caller-declared temporal scope; core stores it without domain interpretation. */
  readonly validScope: Readonly<Record<string, unknown>>;
  /** Closed caller-declared recorded/transaction scope; core stores it without domain interpretation. */
  readonly transactionScope: Readonly<Record<string, unknown>>;
  readonly embeddingProvider: string;
  readonly embeddingModel: string;
  readonly embeddingDimensions: number;
  readonly embeddingTextHash: string;
  readonly algorithmVersion: string;
  readonly createdAt: string;
}

export interface DerivedRetrievalDocument extends DerivedRetrievalDocumentInput {
  readonly state: DerivedRetrievalDocumentState;
  readonly invalidatedAt?: string;
  readonly invalidatedByAssertionId?: string;
}

export interface MaterializeDerivedRetrievalDocumentInput {
  readonly namespace: string;
  readonly sourceAssertionIds: readonly string[];
  readonly validScope: Readonly<Record<string, unknown>>;
  readonly transactionScope: Readonly<Record<string, unknown>>;
  readonly embeddingProvider: string;
  readonly embeddingModel: string;
  readonly embeddingDimensions: number;
  readonly embeddingTextHash: string;
  readonly algorithmVersion: string;
}

export interface DerivedRetrievalDocumentFacade {
  materialize(input: MaterializeDerivedRetrievalDocumentInput): Promise<DerivedRetrievalDocument>;
  list(namespace: string, state?: DerivedRetrievalDocumentState): Promise<readonly DerivedRetrievalDocument[]>;
}

/** Internal generic storage operations; modules never receive this transaction-bearing port. */
export interface DerivedRetrievalDocumentRepository {
  create(input: DerivedRetrievalDocumentInput): Promise<DerivedRetrievalDocument>;
  createInTransaction(tx: StorageProviderTx, input: DerivedRetrievalDocumentInput): Promise<DerivedRetrievalDocument>;
  get(documentId: string): Promise<DerivedRetrievalDocument | null>;
  list(namespace: string, state?: DerivedRetrievalDocumentState): Promise<readonly DerivedRetrievalDocument[]>;
  /** Invalidates active documents whose namespace graph changed through a new assertion. */
  invalidateActiveInNamespaceInTransaction(
    tx: StorageProviderTx,
    namespace: string,
    invalidatedByAssertionId: string,
    invalidatedAt: string,
  ): Promise<number>;
}