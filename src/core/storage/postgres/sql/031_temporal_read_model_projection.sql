-- Disposable current read-model projection. Canonical temporal history remains the
-- sole relationship authority; these rows can always be rebuilt from segments/revisions.
CREATE TABLE IF NOT EXISTS temporal_relationship_projection_rows (
  namespace TEXT NOT NULL REFERENCES namespaces(name) ON DELETE RESTRICT,
  projection_name TEXT NOT NULL,
  segment_id TEXT NOT NULL REFERENCES temporal_relationship_segments(segment_id) ON DELETE RESTRICT,
  revision_id TEXT NOT NULL REFERENCES temporal_relationship_revisions(revision_id) ON DELETE RESTRICT,
  source_sequence BIGINT NOT NULL,
  projection_definition_version TEXT NOT NULL,
  projected_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (namespace, projection_name, segment_id),
  CONSTRAINT chk_temporal_projection_row_values CHECK (
    btrim(projection_name) <> ''
    AND source_sequence >= 0
    AND btrim(projection_definition_version) <> ''
  )
);

CREATE INDEX IF NOT EXISTS idx_temporal_projection_rows_watermark
  ON temporal_relationship_projection_rows(namespace, projection_name, source_sequence, segment_id);