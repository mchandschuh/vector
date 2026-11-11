-- Phase 05 / P5B-02: generic disposable retrieval accelerators.
-- This migration is domain-neutral. Modules never own DDL or a private retrieval table.

CREATE TABLE IF NOT EXISTS derived_retrieval_documents (
  document_id                  TEXT PRIMARY KEY,
  namespace                    TEXT NOT NULL REFERENCES namespaces(name) ON DELETE CASCADE,
  content                      TEXT NOT NULL,
  source_watermark             BIGINT NOT NULL,
  valid_scope                  JSONB NOT NULL,
  transaction_scope            JSONB NOT NULL,
  embedding_provider           TEXT NOT NULL,
  embedding_model              TEXT NOT NULL,
  embedding_dimensions         INTEGER NOT NULL,
  embedding_text_hash          TEXT NOT NULL,
  algorithm_version            TEXT NOT NULL,
  state                        TEXT NOT NULL DEFAULT 'active',
  created_at                   TIMESTAMPTZ NOT NULL,
  invalidated_at               TIMESTAMPTZ,
  invalidated_by_assertion_id  TEXT REFERENCES relationship_assertions(assertion_id) ON DELETE RESTRICT,
  CONSTRAINT chk_derived_retrieval_documents_identity_nonblank CHECK (
    btrim(document_id) <> '' AND btrim(namespace) <> '' AND btrim(content) <> ''
    AND btrim(embedding_provider) <> '' AND btrim(embedding_model) <> ''
    AND btrim(embedding_text_hash) <> '' AND btrim(algorithm_version) <> ''
  ),
  CONSTRAINT chk_derived_retrieval_documents_watermark CHECK (source_watermark > 0),
  CONSTRAINT chk_derived_retrieval_documents_dimensions CHECK (embedding_dimensions > 0),
  CONSTRAINT chk_derived_retrieval_documents_state CHECK (state IN ('active', 'invalidated')),
  CONSTRAINT chk_derived_retrieval_documents_scopes CHECK (
    jsonb_typeof(valid_scope) = 'object' AND jsonb_typeof(transaction_scope) = 'object'
  ),
  CONSTRAINT chk_derived_retrieval_documents_invalidation CHECK (
    (state = 'active' AND invalidated_at IS NULL AND invalidated_by_assertion_id IS NULL)
    OR (state = 'invalidated' AND invalidated_at IS NOT NULL AND invalidated_by_assertion_id IS NOT NULL)
  )
);

CREATE TABLE IF NOT EXISTS derived_retrieval_document_assertions (
  document_id  TEXT NOT NULL REFERENCES derived_retrieval_documents(document_id) ON DELETE CASCADE,
  assertion_id TEXT NOT NULL REFERENCES relationship_assertions(assertion_id) ON DELETE RESTRICT,
  ordinal      INTEGER NOT NULL,
  PRIMARY KEY (document_id, ordinal),
  CONSTRAINT uq_derived_retrieval_document_assertion UNIQUE (document_id, assertion_id),
  CONSTRAINT chk_derived_retrieval_document_assertion_ordinal CHECK (ordinal >= 0)
);

CREATE TABLE IF NOT EXISTS derived_retrieval_document_versions (
  document_id TEXT NOT NULL REFERENCES derived_retrieval_documents(document_id) ON DELETE CASCADE,
  record_id   TEXT NOT NULL REFERENCES record_versions(record_id) ON DELETE RESTRICT,
  ordinal     INTEGER NOT NULL,
  PRIMARY KEY (document_id, ordinal),
  CONSTRAINT uq_derived_retrieval_document_version UNIQUE (document_id, record_id),
  CONSTRAINT chk_derived_retrieval_document_version_ordinal CHECK (ordinal >= 0)
);

CREATE INDEX IF NOT EXISTS idx_derived_retrieval_documents_namespace_active
  ON derived_retrieval_documents(namespace, document_id) WHERE state = 'active';
CREATE INDEX IF NOT EXISTS idx_derived_retrieval_document_assertions_assertion
  ON derived_retrieval_document_assertions(assertion_id);
CREATE INDEX IF NOT EXISTS idx_derived_retrieval_document_versions_record
  ON derived_retrieval_document_versions(record_id);