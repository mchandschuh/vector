-- P8-06 generic opaque condition waits. Wait state is not SDLC clarification or notification state.
ALTER TABLE workflow_attempts DROP CONSTRAINT IF EXISTS workflow_attempts_state_check;
ALTER TABLE workflow_attempts ADD CONSTRAINT workflow_attempts_state_check CHECK (state IN ('leased', 'waiting-for-condition', 'completed', 'failed', 'released', 'expired', 'cancelled', 'executed-not-recorded'));
ALTER TABLE workflow_attempt_operations DROP CONSTRAINT IF EXISTS workflow_attempt_operations_operation_check;
ALTER TABLE workflow_attempt_operations ADD CONSTRAINT workflow_attempt_operations_operation_check CHECK (operation IN ('complete', 'fail', 'release', 'wait', 'executed-not-recorded'));

CREATE TABLE IF NOT EXISTS workflow_waits (
  wait_id TEXT PRIMARY KEY CHECK (btrim(wait_id) <> ''),
  attempt_id TEXT NOT NULL UNIQUE REFERENCES workflow_attempts(attempt_id) ON DELETE RESTRICT,
  condition_id TEXT NOT NULL CHECK (btrim(condition_id) <> ''),
  condition_version TEXT NOT NULL CHECK (btrim(condition_version) <> ''),
  condition_digest TEXT NOT NULL CHECK (condition_digest ~ '^sha256:[0-9a-f]{64}$'),
  reason_code TEXT NOT NULL CHECK (btrim(reason_code) <> ''),
  correlation_id TEXT NOT NULL CHECK (btrim(correlation_id) <> ''),
  source_authority TEXT NOT NULL CHECK (btrim(source_authority) <> ''),
  source_idempotency_key TEXT NOT NULL CHECK (btrim(source_idempotency_key) <> ''),
  request_digest TEXT NOT NULL CHECK (request_digest ~ '^sha256:[0-9a-f]{64}$'),
  state TEXT NOT NULL CHECK (state IN ('waiting', 'satisfied', 'cancelled', 'expired')),
  requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  entered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ,
  resolved_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  resolution_source_authority TEXT,
  resolution_source_idempotency_key TEXT,
  CONSTRAINT uq_workflow_wait_source UNIQUE (source_authority, source_idempotency_key),
  CONSTRAINT chk_workflow_wait_terminal_times CHECK (
    (state = 'waiting' AND resolved_at IS NULL AND cancelled_at IS NULL)
    OR (state = 'satisfied' AND resolved_at IS NOT NULL)
    OR (state IN ('cancelled', 'expired') AND cancelled_at IS NOT NULL)
  )
);
CREATE INDEX IF NOT EXISTS idx_workflow_wait_state_expiry ON workflow_waits(state, expires_at, wait_id);
CREATE INDEX IF NOT EXISTS idx_workflow_wait_condition ON workflow_waits(condition_id, condition_version, state);
