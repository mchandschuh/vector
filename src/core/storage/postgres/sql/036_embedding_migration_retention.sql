-- P5B-10 generic dual-vector retention for an operator-triggered re-embedding window.
-- This is core-owned, additive DDL. The fixed vector dimension remains 1536.
ALTER TABLE record_versions ADD COLUMN IF NOT EXISTS prior_embedding vector(1536);
ALTER TABLE record_versions ADD COLUMN IF NOT EXISTS prior_embedding_provider TEXT;
ALTER TABLE record_versions ADD COLUMN IF NOT EXISTS prior_embedding_model TEXT;
ALTER TABLE record_versions ADD COLUMN IF NOT EXISTS prior_embedding_dimensions INTEGER;
ALTER TABLE record_versions ADD COLUMN IF NOT EXISTS prior_embedding_text_hash TEXT;
ALTER TABLE record_versions ADD COLUMN IF NOT EXISTS prior_embedded_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_record_versions_prior_embedding_hnsw ON record_versions USING hnsw (prior_embedding vector_cosine_ops) WHERE prior_embedding IS NOT NULL;