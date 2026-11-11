-- vdb Database Schema - Migration 003
-- Built-in meta-schemas for core types
--
-- Run after: 001_init.sql, 002_indexes.sql

-- Insert built-in meta-schemas as system records
-- These are bootstrapped on vdb init

-- Schema for 'schema' type itself
INSERT INTO logical_records (logical_id, namespace, logical_type, record_kind, current_record_id, latest_version, created_by)
VALUES ('schema_schema', 'default', 'schema', 'system', 'rec_schema_schema_v1', 1, 'vdb:bootstrap')
ON CONFLICT (namespace, logical_id) DO NOTHING;

INSERT INTO record_versions (
    record_id, logical_id, namespace, logical_type, record_kind, version,
    is_current, status, title, summary, content, payload, metadata,
    created_by, evidence_mode
) VALUES (
    'rec_schema_schema_v1', 'schema_schema', 'default', 'schema', 'system', 1,
    true, 'active', 'Schema meta-schema', 'Schema for defining record schemas.',
    'Meta-schema for vdb schema records. Schemas define the structure and validation rules for logical types.',
    '{
        "targetLogicalType": "schema",
        "schemaFormat": "json-schema",
        "schemaDialect": "https://json-schema.org/draft/2020-12/schema",
        "jsonSchema": {
            "type": "object",
            "required": ["title", "content", "payload"],
            "properties": {
                "title": { "type": "string" },
                "summary": { "type": "string" },
                "content": { "type": "string" },
                "payload": {
                    "type": "object",
                    "required": ["targetLogicalType", "schemaFormat"],
                    "properties": {
                        "targetLogicalType": { "type": "string" },
                        "schemaFormat": { "type": "string" },
                        "schemaDialect": { "type": "string" },
                        "jsonSchema": { "type": "object" },
                        "embedding": {
                            "type": "object",
                            "properties": {
                                "template": { "type": "string" },
                                "excludeFields": { "type": "array", "items": { "type": "string" } },
                                "maxChars": { "type": "number" }
                            }
                        }
                    }
                },
                "metadata": { "type": "object" }
            }
        },
        "embedding": {
            "template": "Type: {{logicalType}}\nTitle: {{title}}\nSummary: {{summary}}\nContent: {{content}}",
            "excludeFields": [],
            "maxChars": 6000
        }
    }'::jsonb,
    '{"scope": "global"}'::jsonb,
    'vdb:bootstrap',
    'none-explicit'
) ON CONFLICT (record_id) DO NOTHING;

-- Keep the self-hosting schema record current; all other bootstrap schemas load
-- from the protected modules/core catalog during vector init.
UPDATE logical_records
SET current_record_id = 'rec_schema_schema_v1', updated_at = NOW()
WHERE namespace = 'default' AND logical_id = 'schema_schema' AND latest_version = 1;

COMMENT ON TABLE logical_records IS 'Contains versioned logical records, including schema definitions';
