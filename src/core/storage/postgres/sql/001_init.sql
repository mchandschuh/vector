-- vdb Database Schema - Migration 001
-- Core tables for versioned semantic vector database
--
-- Run order: 001_init.sql -> 002_indexes.sql -> 003_builtin_meta_schemas.sql

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS age;

-- Namespaces for multi-tenant/workspace support
CREATE TABLE IF NOT EXISTS namespaces (
    namespace_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT UNIQUE NOT NULL,
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- The built-in fallback namespace. Commands resolve namespaces as
-- --namespace > VDB_NAMESPACE > default.
INSERT INTO namespaces (name, description)
VALUES ('default', 'Default namespace for vdb records')
ON CONFLICT (name) DO NOTHING;

-- Logical records (the durable conceptual entity)
CREATE TABLE IF NOT EXISTS logical_records (
    logical_id TEXT PRIMARY KEY,
    namespace TEXT NOT NULL REFERENCES namespaces(name) ON DELETE CASCADE,
    logical_type TEXT NOT NULL,
    record_kind TEXT NOT NULL DEFAULT 'user',
    current_record_id TEXT NOT NULL,
    latest_version INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_record_kind CHECK (record_kind IN ('user', 'system', 'internal', 'imported'))
);

-- Record versions (immutable, versioned records)
CREATE TABLE IF NOT EXISTS record_versions (
    record_id TEXT PRIMARY KEY,
    logical_id TEXT NOT NULL REFERENCES logical_records(logical_id) ON DELETE CASCADE,
    namespace TEXT NOT NULL,
    logical_type TEXT NOT NULL,
    record_kind TEXT NOT NULL DEFAULT 'user',
    version INTEGER NOT NULL,
    is_current BOOLEAN NOT NULL DEFAULT false,
    status TEXT NOT NULL DEFAULT 'active',
    title TEXT,
    summary TEXT,
    content TEXT,
    payload JSONB,
    metadata JSONB NOT NULL DEFAULT '{}',
    tags TEXT[] NOT NULL DEFAULT '{}',
    schema_logical_id TEXT,
    schema_record_id TEXT,
    schema_version INTEGER,
    previous_version_id TEXT,
    change_reason TEXT,
    evidence_mode TEXT NOT NULL DEFAULT 'none',
    source JSONB,
    confidence NUMERIC,
    valid_from TIMESTAMPTZ,
    valid_to TIMESTAMPTZ,
    content_hash TEXT,
    embedding_text TEXT,
    embedding_text_hash TEXT,
    embedding_provider TEXT,
    embedding_model TEXT,
    embedding_dimensions INTEGER,
    embedding_state TEXT NOT NULL DEFAULT 'pending',
    embedded_at TIMESTAMPTZ,
    embedding vector(1536),
    search_tsv tsvector,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by TEXT NOT NULL,
    UNIQUE (logical_id, version),
    CONSTRAINT chk_status CHECK (status IN ('active', 'deleted', 'superseded', 'draft')),
    CONSTRAINT chk_record_kind CHECK (record_kind IN ('user', 'system', 'internal', 'imported')),
    CONSTRAINT chk_evidence_mode CHECK (evidence_mode IN ('provided', 'none-explicit'))
);

-- Relationships between records
CREATE TABLE IF NOT EXISTS relationships (
    relationship_id TEXT PRIMARY KEY DEFAULT 'rel_' || gen_random_uuid()::text,
    namespace TEXT NOT NULL REFERENCES namespaces(name) ON DELETE CASCADE,
    category TEXT NOT NULL,
    relationship_type TEXT NOT NULL,
    from_ref_type TEXT NOT NULL,
    from_ref_id TEXT NOT NULL,
    to_ref_type TEXT NOT NULL,
    to_ref_id TEXT NOT NULL,
    system_managed BOOLEAN NOT NULL DEFAULT false,
    reason TEXT,
    metadata JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by TEXT NOT NULL,
    CONSTRAINT chk_category CHECK (category IN ('logical', 'evidentiary', 'lineage'))
);

CREATE INDEX IF NOT EXISTS idx_logical_records_namespace ON logical_records(namespace);
CREATE INDEX IF NOT EXISTS idx_logical_records_type ON logical_records(logical_type);
CREATE INDEX IF NOT EXISTS idx_record_versions_logical_id ON record_versions(logical_id);
CREATE INDEX IF NOT EXISTS idx_record_versions_namespace ON record_versions(namespace);
CREATE INDEX IF NOT EXISTS idx_record_versions_type ON record_versions(logical_type);
CREATE INDEX IF NOT EXISTS idx_record_versions_status ON record_versions(status);
CREATE INDEX IF NOT EXISTS idx_record_versions_created_at ON record_versions(created_at);

COMMENT ON TABLE namespaces IS 'Namespaces for multi-tenant/workspace isolation';
COMMENT ON TABLE logical_records IS 'Logical entities that persist across versions';
COMMENT ON TABLE record_versions IS 'Immutable versioned records with embeddings';
COMMENT ON TABLE relationships IS 'Relationships between records (logical, evidentiary, lineage)';