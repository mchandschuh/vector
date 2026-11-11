-- Active projection of immutable relationship-type-definition records.
CREATE TABLE IF NOT EXISTS active_relationship_definitions (
  namespace TEXT NOT NULL REFERENCES namespaces(name) ON DELETE CASCADE,
  definition_logical_id TEXT NOT NULL,
  definition_record_id TEXT NOT NULL,
  definition_version INTEGER NOT NULL,
  module_id TEXT NOT NULL,
  module_version TEXT NOT NULL,
  predicate TEXT,
  is_default BOOLEAN NOT NULL DEFAULT false,
  policy JSONB NOT NULL,
  projection_watermark TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (namespace, definition_logical_id),
  CONSTRAINT chk_active_relationship_definitions_selector CHECK (
    (is_default AND predicate IS NULL) OR (NOT is_default AND predicate IS NOT NULL)
  )
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_active_relationship_definitions_predicate
  ON active_relationship_definitions(namespace, predicate) WHERE predicate IS NOT NULL;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_class WHERE relname = 'uq_active_relationship_definitions_default_category') THEN
    CREATE UNIQUE INDEX IF NOT EXISTS uq_active_relationship_definitions_default
      ON active_relationship_definitions(namespace) WHERE is_default;
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_active_relationship_definitions_lookup
  ON active_relationship_definitions(namespace, predicate, is_default);
