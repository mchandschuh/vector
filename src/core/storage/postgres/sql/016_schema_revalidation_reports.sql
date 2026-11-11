-- Durable compatibility evidence for candidate schema activation. Findings quarantine
-- the candidate activation, never mutate immutable governed record versions.
CREATE TABLE IF NOT EXISTS schema_revalidation_reports (
  report_id TEXT PRIMARY KEY,
  namespace TEXT NOT NULL REFERENCES namespaces(name) ON DELETE CASCADE,
  schema_logical_id TEXT NOT NULL,
  candidate_schema_record_id TEXT,
  target_logical_type TEXT NOT NULL,
  scanned_count INTEGER NOT NULL CHECK (scanned_count >= 0),
  valid_count INTEGER NOT NULL CHECK (valid_count >= 0),
  invalid_count INTEGER NOT NULL CHECK (invalid_count >= 0),
  outcome TEXT NOT NULL CHECK (outcome IN ('compatible', 'incompatible')),
  reported_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS schema_revalidation_findings (
  report_id TEXT NOT NULL REFERENCES schema_revalidation_reports(report_id) ON DELETE CASCADE,
  record_id TEXT NOT NULL REFERENCES record_versions(record_id) ON DELETE RESTRICT,
  logical_id TEXT NOT NULL,
  record_version INTEGER NOT NULL,
  disposition TEXT NOT NULL CHECK (disposition = 'quarantined'),
  errors JSONB NOT NULL,
  PRIMARY KEY (report_id, record_id)
);

CREATE INDEX IF NOT EXISTS idx_schema_revalidation_reports_schema
  ON schema_revalidation_reports(namespace, schema_logical_id, reported_at DESC);