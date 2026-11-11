CREATE TABLE IF NOT EXISTS agent_work_final_output_receipts (
  receipt_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id TEXT NOT NULL UNIQUE CHECK (btrim(session_id) <> ''),
  definition_id TEXT NOT NULL CHECK (btrim(definition_id) <> ''),
  definition_version TEXT NOT NULL CHECK (btrim(definition_version) <> ''),
  descriptor_digest TEXT NOT NULL CHECK (descriptor_digest ~ '^sha256:[0-9a-f]{64}$'),
  input_digest TEXT NOT NULL CHECK (input_digest ~ '^sha256:[0-9a-f]{64}$'),
  transport_status TEXT NOT NULL CHECK (transport_status IN ('completed','invalid-output','provider-failed','cancelled')),
  raw_output_digest TEXT CHECK (raw_output_digest IS NULL OR raw_output_digest ~ '^sha256:[0-9a-f]{64}$'),
  structured_output JSONB,
  parser JSONB,
  selected_model JSONB NOT NULL CHECK (jsonb_typeof(selected_model) = 'object'),
  created_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_agent_work_final_output_receipts_definition
  ON agent_work_final_output_receipts(definition_id, definition_version, descriptor_digest);