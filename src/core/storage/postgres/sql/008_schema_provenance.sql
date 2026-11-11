-- Persist the exact schema provenance used for each immutable record version.
-- Read paths must never infer this from the current schema catalog.
ALTER TABLE record_versions
  ADD COLUMN IF NOT EXISTS schema_namespace TEXT,
  ADD COLUMN IF NOT EXISTS schema_resolution TEXT NOT NULL DEFAULT 'none';

ALTER TABLE record_versions
  DROP CONSTRAINT IF EXISTS chk_schema_resolution;
ALTER TABLE record_versions
  ADD CONSTRAINT chk_schema_resolution
    CHECK (schema_resolution IN ('local', 'default-fallback', 'none'));

UPDATE record_versions AS record
SET schema_namespace = schema_version.namespace,
    schema_resolution = CASE
      WHEN schema_version.record_id IS NULL THEN 'none'
      WHEN schema_version.namespace = record.namespace THEN 'local'
      WHEN schema_version.namespace = 'default' THEN 'default-fallback'
      ELSE 'none'
    END
FROM record_versions AS schema_version
WHERE record.schema_record_id = schema_version.record_id
  AND (record.schema_namespace IS NULL OR record.schema_resolution = 'none');

UPDATE record_versions
SET schema_resolution = 'none'
WHERE schema_record_id IS NULL;