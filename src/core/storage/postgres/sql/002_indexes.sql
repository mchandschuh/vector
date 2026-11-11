-- vdb Database Schema - Migration 002
-- Indexes for performance and vector search
--
-- Run after: 001_init.sql

-- HNSW vector index for semantic search
-- Partial index on current, active, non-system records (default search path)
CREATE INDEX IF NOT EXISTS idx_record_versions_current_active_user_embedding
ON record_versions
USING hnsw (embedding vector_cosine_ops)
WHERE is_current = true 
  AND status = 'active' 
  AND record_kind <> 'system';

-- Indexes for common query patterns
CREATE INDEX IF NOT EXISTS idx_record_versions_current
ON record_versions (namespace, logical_type, is_current, status, record_kind);

CREATE INDEX IF NOT EXISTS idx_record_versions_tags
ON record_versions USING gin (tags);

CREATE INDEX IF NOT EXISTS idx_record_versions_metadata
ON record_versions USING gin (metadata jsonb_path_ops);

-- Full-text search index
CREATE INDEX IF NOT EXISTS idx_record_versions_search_tsv
ON record_versions USING gin (search_tsv);

-- Index for embedding lookups
CREATE INDEX IF NOT EXISTS idx_record_versions_embedding_state
ON record_versions (embedding_state) WHERE embedding_state = 'pending';

-- Index for schema references
CREATE INDEX IF NOT EXISTS idx_record_versions_schema
ON record_versions (schema_logical_id, schema_record_id, schema_version);

-- Index for previous version lookups (lineage)
CREATE INDEX IF NOT EXISTS idx_record_versions_previous
ON record_versions (previous_version_id);

-- Index for content hash (deduplication)
CREATE INDEX IF NOT EXISTS idx_record_versions_content_hash
ON record_versions (content_hash) WHERE content_hash IS NOT NULL;

-- Index for embedding text hash (stale detection)
CREATE INDEX IF NOT EXISTS idx_record_versions_embedding_text_hash
ON record_versions (embedding_text_hash) WHERE embedding_text_hash IS NOT NULL;

-- Relationship indexes
CREATE INDEX IF NOT EXISTS idx_relationships_from
ON relationships (from_ref_type, from_ref_id, category);

CREATE INDEX IF NOT EXISTS idx_relationships_to
ON relationships (to_ref_type, to_ref_id, category);

CREATE INDEX IF NOT EXISTS idx_relationships_type
ON relationships (relationship_type);

CREATE INDEX IF NOT EXISTS idx_relationships_category
ON relationships (category);

CREATE INDEX IF NOT EXISTS idx_relationships_system_managed
ON relationships (system_managed) WHERE system_managed = true;

-- Index for logical record lookups by namespace + type
CREATE INDEX IF NOT EXISTS idx_logical_records_namespace_type
ON logical_records (namespace, logical_type);

-- Function to update search_tsv (full-text search)
-- Includes: title, summary, content, tags, metadata, payload
CREATE OR REPLACE FUNCTION update_search_tsv()
RETURNS TRIGGER AS $$
BEGIN
    NEW.search_tsv := 
        -- Title gets highest weight (A)
        setweight(to_tsvector('english', COALESCE(NEW.title, '')), 'A') ||
        -- Tags get high weight (B) - converted to text
        setweight(to_tsvector('english', COALESCE(array_to_string(NEW.tags, ' '), '')), 'B') ||
        -- Summary gets medium weight (C)
        setweight(to_tsvector('english', COALESCE(NEW.summary, '')), 'C') ||
        -- Content gets normal weight (D)
        setweight(to_tsvector('english', COALESCE(NEW.content, '')), 'D') ||
        -- Metadata keys and values get lower weight
        setweight(to_tsvector('english', COALESCE((NEW.metadata - 'embedding')::text, '')), 'D') ||
        -- Payload keys and values get lower weight
        setweight(to_tsvector('english', COALESCE(NEW.payload::text, '')), 'D');
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger to auto-update search_tsv
DROP TRIGGER IF EXISTS trigger_update_search_tsv ON record_versions;
CREATE TRIGGER trigger_update_search_tsv
BEFORE INSERT OR UPDATE OF title, summary, content, tags, metadata, payload
ON record_versions
FOR EACH ROW
EXECUTE FUNCTION update_search_tsv();

COMMENT ON INDEX idx_record_versions_current_active_user_embedding IS 'HNSW index for default search: current + active + non-system';
COMMENT ON INDEX idx_record_versions_search_tsv IS 'Full-text search index for title/summary/content';