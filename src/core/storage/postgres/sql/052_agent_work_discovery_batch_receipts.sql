CREATE TABLE IF NOT EXISTS agent_work_discovery_batch_receipts (
  namespace TEXT NOT NULL REFERENCES namespaces(name) ON DELETE CASCADE,
  definition_id TEXT NOT NULL CHECK (btrim(definition_id) <> ''),
  activation_generation INTEGER NOT NULL CHECK (activation_generation > 0),
  after_sequence BIGINT NOT NULL CHECK (after_sequence >= 0),
  through_sequence BIGINT NOT NULL CHECK (through_sequence >= after_sequence),
  discovery_digest TEXT NOT NULL CHECK (discovery_digest ~ '^sha256:[0-9a-f]{64}$'),
  target_count INTEGER NOT NULL CHECK (target_count >= 0),
  queued_count INTEGER NOT NULL CHECK (queued_count >= 0 AND queued_count <= target_count),
  outcomes JSONB NOT NULL CHECK (jsonb_typeof(outcomes) = 'array'),
  committed_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (namespace, definition_id, activation_generation, after_sequence, through_sequence, discovery_digest)
);

CREATE INDEX IF NOT EXISTS idx_agent_work_discovery_batch_receipts_definition
  ON agent_work_discovery_batch_receipts(namespace, definition_id, activation_generation, through_sequence);