-- Exactly one *non-bootstrap* current schema may govern a logical type in a
-- namespace. Migration 003 seeded legacy schema rows; init subsequently
-- upgrades the catalog to the canonical `managedBy` definitions. Excluding
-- bootstrap rows makes this migration safe for populated legacy databases
-- while the SchemaService path and this index guard all new writers.
WITH ranked_current_schemas AS (
  SELECT
    record_id,
    row_number() OVER (
      PARTITION BY namespace, payload->>'targetLogicalType'
      ORDER BY created_at DESC, record_id DESC
    ) AS precedence
  FROM record_versions
  WHERE logical_type = 'schema'
    AND is_current = true
    AND metadata->>'managedBy' IS DISTINCT FROM 'vdb:bootstrap'
)
UPDATE record_versions AS versions
SET is_current = false,
    status = 'superseded',
    change_reason = COALESCE(change_reason, 'migration: superseded duplicate active schema target')
FROM ranked_current_schemas AS ranked
WHERE versions.record_id = ranked.record_id
  AND ranked.precedence > 1;

CREATE UNIQUE INDEX IF NOT EXISTS uq_current_managed_schema_target_per_namespace
  ON record_versions (namespace, ((payload->>'targetLogicalType')))
  WHERE logical_type = 'schema'
    AND is_current = true
    AND metadata->>'managedBy' IS DISTINCT FROM 'vdb:bootstrap';