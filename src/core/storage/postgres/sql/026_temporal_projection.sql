-- Rebuildable projection metadata and durable generic work.  Neither table is canonical relationship truth.
CREATE TABLE IF NOT EXISTS projection_work (
  work_id TEXT PRIMARY KEY,
  namespace TEXT NOT NULL REFERENCES namespaces(name) ON DELETE RESTRICT,
  segment_id TEXT NOT NULL REFERENCES temporal_relationship_segments(segment_id) ON DELETE RESTRICT,
  policy_digest TEXT NOT NULL,
  source_sequence BIGINT NOT NULL,
  work_kind TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  idempotency_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL,
  completed_at TIMESTAMPTZ,
  CONSTRAINT uq_projection_work_idempotency UNIQUE (namespace, idempotency_key),
  CONSTRAINT chk_projection_work_values CHECK (btrim(work_id) <> '' AND btrim(policy_digest) <> '' AND source_sequence > 0 AND work_kind IN ('recompute', 'rebuild') AND status IN ('pending', 'running', 'completed', 'failed'))
);
CREATE TABLE IF NOT EXISTS projection_watermarks (
  namespace TEXT NOT NULL REFERENCES namespaces(name) ON DELETE RESTRICT,
  projection_name TEXT NOT NULL,
  source_sequence BIGINT NOT NULL,
  status TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (namespace, projection_name),
  CONSTRAINT chk_projection_watermark_values CHECK (btrim(projection_name) <> '' AND source_sequence >= 0 AND status IN ('current', 'lagging', 'rebuilding', 'failed'))
);
CREATE INDEX IF NOT EXISTS idx_projection_work_catchup ON projection_work(namespace, status, source_sequence);
CREATE INDEX IF NOT EXISTS idx_projection_watermarks_status ON projection_watermarks(namespace, status, source_sequence);