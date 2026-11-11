-- Serialize competing record-version writers by locking the logical-record row
-- before version allocation. A partial unique index provides a durable final
-- guard that exactly one current version exists for each logical record.
CREATE UNIQUE INDEX IF NOT EXISTS uq_one_current_record_version_per_logical_record
  ON record_versions (namespace, logical_id)
  WHERE is_current = true;