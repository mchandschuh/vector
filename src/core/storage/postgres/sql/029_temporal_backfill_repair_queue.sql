-- Durable repair receipts for Phase 1/2 rows that lack exact temporal provenance.
CREATE TABLE IF NOT EXISTS temporal_backfill_repairs (
  repair_id TEXT PRIMARY KEY,
  namespace TEXT NOT NULL REFERENCES namespaces(name) ON DELETE RESTRICT,
  source_kind TEXT NOT NULL CHECK (source_kind IN ('direct', 'asserted')),
  source_id TEXT NOT NULL,
  reason_code TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ,
  UNIQUE (source_kind, source_id),
  CONSTRAINT chk_temporal_backfill_repair_details CHECK (jsonb_typeof(details) = 'object')
);
CREATE INDEX IF NOT EXISTS idx_temporal_backfill_repairs_open
  ON temporal_backfill_repairs(namespace, source_kind) WHERE resolved_at IS NULL;
