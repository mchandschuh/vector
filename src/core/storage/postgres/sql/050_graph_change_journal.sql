CREATE TABLE IF NOT EXISTS graph_change_journal_heads (
  namespace TEXT PRIMARY KEY REFERENCES namespaces(name) ON DELETE CASCADE,
  next_sequence BIGINT NOT NULL CHECK (next_sequence > 0)
);
CREATE TABLE IF NOT EXISTS graph_change_journal (
  sequence BIGINT NOT NULL,
  namespace TEXT NOT NULL REFERENCES namespaces(name) ON DELETE CASCADE,
  transaction_id TEXT NOT NULL,
  committed_at TIMESTAMPTZ NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('record-created','record-version-created','relationship-created','relationship-retired')),
  record_ref JSONB,
  relationship JSONB,
  causation JSONB,
  PRIMARY KEY (namespace, sequence),
  CHECK ((record_ref IS NOT NULL) OR (relationship IS NOT NULL)),
  CHECK (record_ref IS NULL OR jsonb_typeof(record_ref) = 'object'),
  CHECK (relationship IS NULL OR jsonb_typeof(relationship) = 'object'),
  CHECK (causation IS NULL OR jsonb_typeof(causation) = 'object')
);
CREATE INDEX IF NOT EXISTS idx_graph_change_journal_namespace_sequence ON graph_change_journal(namespace, sequence);