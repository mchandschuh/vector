CREATE TABLE IF NOT EXISTS agent_work_materialization_receipts (
  receipt_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_idempotency_key TEXT NOT NULL UNIQUE CHECK (btrim(source_idempotency_key) <> ''),
  definition_id TEXT NOT NULL CHECK (btrim(definition_id) <> ''),
  definition_version TEXT NOT NULL CHECK (btrim(definition_version) <> ''),
  descriptor_digest TEXT NOT NULL CHECK (descriptor_digest ~ '^sha256:[0-9a-f]{64}$'),
  output_contract_id TEXT NOT NULL CHECK (btrim(output_contract_id) <> ''),
  target JSONB NOT NULL CHECK (jsonb_typeof(target) = 'object'),
  changed_refs JSONB NOT NULL CHECK (jsonb_typeof(changed_refs) = 'array'),
  status TEXT NOT NULL CHECK (status IN ('materialized','question-routed','rejected','unchanged')),
  mutation_receipt JSONB,
  wait JSONB,
  reason_code TEXT,
  feedback JSONB,
  created_at TIMESTAMPTZ NOT NULL
);