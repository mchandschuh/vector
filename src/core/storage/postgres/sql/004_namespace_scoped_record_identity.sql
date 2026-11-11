-- Namespace isolation: a caller-provided logical ID is unique within a
-- namespace, not across the entire database. Existing rows retain their IDs.

DO $$ BEGIN
  -- PostgresStorageProvider deliberately replays migrations, so guard the
  -- destructive constraint transition after the scoped foreign key exists.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'record_versions_namespace_logical_id_fkey') THEN
    ALTER TABLE record_versions DROP CONSTRAINT IF EXISTS record_versions_logical_id_fkey;
    ALTER TABLE logical_records DROP CONSTRAINT IF EXISTS logical_records_pkey;
    ALTER TABLE logical_records ADD CONSTRAINT logical_records_pkey PRIMARY KEY (namespace, logical_id);
    ALTER TABLE record_versions DROP CONSTRAINT IF EXISTS record_versions_logical_id_version_key;
    ALTER TABLE record_versions ADD CONSTRAINT record_versions_namespace_logical_id_version_key
      UNIQUE (namespace, logical_id, version);
    ALTER TABLE record_versions ADD CONSTRAINT record_versions_namespace_logical_id_fkey
      FOREIGN KEY (namespace, logical_id)
      REFERENCES logical_records(namespace, logical_id) ON DELETE CASCADE;
  END IF;
END $$;