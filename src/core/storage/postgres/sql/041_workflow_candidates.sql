-- P6-09 generic core-owned observed candidate state; no domain-specific evidence tables.
CREATE TABLE IF NOT EXISTS workflow_candidates (
  attempt_id TEXT NOT NULL REFERENCES workflow_attempts(attempt_id) ON DELETE RESTRICT,
  candidate_sequence INTEGER NOT NULL CHECK (candidate_sequence > 0),
  source_idempotency_key TEXT NOT NULL UNIQUE CHECK (btrim(source_idempotency_key) <> ''),
  state TEXT NOT NULL CHECK (state IN ('candidate-complete', 'executed-not-recorded', 'repair-required')),
  receipts JSONB NOT NULL,
  repair_count INTEGER NOT NULL CHECK (repair_count >= 0),
  repair_budget INTEGER NOT NULL CHECK (repair_budget >= 0),
  feedback TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (attempt_id, candidate_sequence)
);