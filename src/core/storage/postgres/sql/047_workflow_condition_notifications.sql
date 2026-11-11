-- P8-08 generic source-idempotent condition notification journal.
-- It stores opaque condition/provenance only; readiness and queue state remain generic projections.
CREATE TABLE IF NOT EXISTS workflow_condition_notifications (
  provider_id TEXT NOT NULL CHECK (btrim(provider_id) <> ''),
  source_authority TEXT NOT NULL CHECK (btrim(source_authority) <> ''),
  source_idempotency_key TEXT NOT NULL CHECK (btrim(source_idempotency_key) <> ''),
  request_digest TEXT NOT NULL CHECK (request_digest ~ '^sha256:[0-9a-f]{64}$'),
  target_namespace TEXT NOT NULL REFERENCES namespaces(name) ON DELETE RESTRICT,
  target_logical_id TEXT NOT NULL CHECK (btrim(target_logical_id) <> ''),
  target_record_id TEXT NOT NULL CHECK (btrim(target_record_id) <> ''),
  target_version INTEGER NOT NULL CHECK (target_version > 0),
  condition_id TEXT NOT NULL CHECK (btrim(condition_id) <> ''),
  condition_version TEXT NOT NULL CHECK (btrim(condition_version) <> ''),
  condition_digest TEXT NOT NULL CHECK (condition_digest ~ '^sha256:[0-9a-f]{64}$'),
  reason_code TEXT NOT NULL CHECK (btrim(reason_code) <> ''),
  changed_refs JSONB NOT NULL CHECK (jsonb_typeof(changed_refs) = 'array'),
  affected_targets JSONB NOT NULL CHECK (jsonb_typeof(affected_targets) = 'array'),
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (provider_id, source_authority, source_idempotency_key)
);