-- P8-16 generic host-session lifecycle. It stores bounded disposition facts,
-- separately from observed candidates and without transcript or credentials.
CREATE TABLE IF NOT EXISTS workflow_runner_sessions (
  session_id TEXT PRIMARY KEY CHECK (btrim(session_id) <> ''),
  attempt_id TEXT NOT NULL REFERENCES workflow_attempts(attempt_id) ON DELETE RESTRICT,
  worker_instance TEXT NOT NULL CHECK (btrim(worker_instance) <> ''),
  manifest_digest TEXT NOT NULL CHECK (manifest_digest ~ '^sha256:[0-9a-f]{64}$'),
  source_idempotency_key TEXT NOT NULL CHECK (btrim(source_idempotency_key) <> ''),
  state TEXT NOT NULL CHECK (state IN ('started', 'disposed', 'unknown-effect')),
  outcome TEXT NOT NULL CHECK (outcome IN ('candidate-complete', 'recoverable-no-effect', 'terminal-failure', 'unknown-effect')),
  disposition TEXT NOT NULL CHECK (disposition IN ('complete', 'release', 'fail', 'executed-not-recorded')),
  error_classification TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ,
  UNIQUE (attempt_id, source_idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_workflow_runner_sessions_attempt ON workflow_runner_sessions(attempt_id, started_at, session_id);