-- B0053-C07 generic durable asynchronous operation state. Domain queues such as
-- embeddings and Workflow remain authoritative for their own work; this table
-- stores only the server-facing operation envelope and bounded outcome.
CREATE TABLE IF NOT EXISTS vector_operations (
  operation_id TEXT PRIMARY KEY CHECK (btrim(operation_id) <> ''),
  source_authority TEXT NOT NULL CHECK (btrim(source_authority) <> ''),
  idempotency_key TEXT NOT NULL CHECK (btrim(idempotency_key) <> ''),
  kind TEXT NOT NULL CHECK (btrim(kind) <> ''),
  request_fingerprint TEXT NOT NULL CHECK (btrim(request_fingerprint) <> ''),
  payload JSONB NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'completed', 'failed', 'cancelled')),
  result JSONB,
  error JSONB,
  lease_owner TEXT,
  lease_expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_vector_operations_idempotency UNIQUE (source_authority, idempotency_key),
  CONSTRAINT chk_vector_operations_lease CHECK (
    (status = 'running' AND lease_owner IS NOT NULL AND lease_expires_at IS NOT NULL)
    OR (status <> 'running' AND lease_owner IS NULL AND lease_expires_at IS NULL)
  ),
  CONSTRAINT chk_vector_operations_result_state CHECK (
    (status = 'completed' AND result IS NOT NULL AND error IS NULL)
    OR (status = 'failed' AND error IS NOT NULL AND result IS NULL)
    OR (status IN ('queued', 'running', 'cancelled'))
  )
);

CREATE INDEX IF NOT EXISTS idx_vector_operations_dispatch
  ON vector_operations(status, lease_expires_at, created_at, operation_id);
CREATE INDEX IF NOT EXISTS idx_vector_operations_updated_at
  ON vector_operations(updated_at, operation_id);