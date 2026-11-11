-- Preserve old relationship identity while adding resolved endpoint/policy provenance.
ALTER TABLE relationships ADD COLUMN IF NOT EXISTS from_logical_id TEXT;
ALTER TABLE relationships ADD COLUMN IF NOT EXISTS to_logical_id TEXT;
ALTER TABLE relationships ADD COLUMN IF NOT EXISTS from_record_id TEXT;
ALTER TABLE relationships ADD COLUMN IF NOT EXISTS to_record_id TEXT;
ALTER TABLE relationships ADD COLUMN IF NOT EXISTS definition_logical_id TEXT;
ALTER TABLE relationships ADD COLUMN IF NOT EXISTS definition_record_id TEXT;
ALTER TABLE relationships ADD COLUMN IF NOT EXISTS definition_source TEXT;
ALTER TABLE relationships ADD COLUMN IF NOT EXISTS module_id TEXT;
ALTER TABLE relationships ADD COLUMN IF NOT EXISTS endpoint_resolution TEXT;

-- Logical references are proven by their original record reference; version IDs are
-- deliberately not inferred from current rows for legacy data.
UPDATE relationships
SET from_logical_id = from_ref_id
WHERE from_logical_id IS NULL AND from_ref_type = 'record';
UPDATE relationships
SET to_logical_id = to_ref_id
WHERE to_logical_id IS NULL AND to_ref_type = 'record';
UPDATE relationships
SET from_record_id = from_ref_id
WHERE from_record_id IS NULL AND from_ref_type = 'version';
UPDATE relationships
SET to_record_id = to_ref_id
WHERE to_record_id IS NULL AND to_ref_type = 'version';
UPDATE relationships
SET endpoint_resolution = 'unresolved-legacy'
WHERE endpoint_resolution IS NULL;

ALTER TABLE relationships DROP CONSTRAINT IF EXISTS chk_relationships_endpoint_resolution;
ALTER TABLE relationships ADD CONSTRAINT chk_relationships_endpoint_resolution
  CHECK (endpoint_resolution IN ('resolved', 'unresolved-legacy', 'historical'));
CREATE INDEX IF NOT EXISTS idx_relationships_definition_provenance
  ON relationships(namespace, definition_logical_id, definition_record_id);
CREATE INDEX IF NOT EXISTS idx_relationships_resolved_source_lookup
  ON relationships(namespace, relationship_type, from_logical_id, from_record_id)
  WHERE endpoint_resolution = 'resolved';
CREATE INDEX IF NOT EXISTS idx_relationships_resolved_target_lookup
  ON relationships(namespace, relationship_type, to_logical_id, to_record_id)
  WHERE endpoint_resolution = 'resolved';
