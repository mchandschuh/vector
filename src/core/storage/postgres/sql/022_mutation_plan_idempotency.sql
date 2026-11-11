-- Durable receipt identity for atomic generic mutation-plan retries.  This is
-- append-only and replay-safe because startup replays every inventory entry.
CREATE TABLE IF NOT EXISTS mutation_idempotency_keys (
  namespace TEXT NOT NULL REFERENCES namespaces(name) ON DELETE RESTRICT,
  source_authority TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  canonical_plan_fingerprint TEXT NOT NULL,
  receipt JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (namespace, source_authority, idempotency_key),
  CONSTRAINT chk_mutation_idempotency_keys_identifiers CHECK (
    btrim(namespace) <> '' AND btrim(source_authority) <> '' AND btrim(idempotency_key) <> ''
    AND btrim(canonical_plan_fingerprint) <> ''
  ),
  CONSTRAINT chk_mutation_idempotency_keys_receipt_object CHECK (jsonb_typeof(receipt) = 'object')
);

CREATE INDEX IF NOT EXISTS idx_mutation_idempotency_keys_created_at
  ON mutation_idempotency_keys(created_at);