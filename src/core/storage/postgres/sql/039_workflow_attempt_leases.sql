-- P6-06 generic, core-owned Workflow attempt and lease state. This operational
-- state is deliberately independent of domain modules and external execution.
CREATE TABLE IF NOT EXISTS workflow_attempts (
  attempt_id TEXT PRIMARY KEY CHECK (btrim(attempt_id) <> ''),
  projection_id BIGINT NOT NULL REFERENCES workflow_readiness_projections(projection_id) ON DELETE RESTRICT,
  provider_id TEXT NOT NULL CHECK (btrim(provider_id) <> ''),
  target_namespace TEXT NOT NULL REFERENCES namespaces(name) ON DELETE RESTRICT,
  target_logical_id TEXT NOT NULL CHECK (btrim(target_logical_id) <> ''),
  target_record_id TEXT NOT NULL CHECK (btrim(target_record_id) <> ''),
  target_version INTEGER NOT NULL CHECK (target_version > 0),
  repository_namespace TEXT NOT NULL REFERENCES namespaces(name) ON DELETE RESTRICT,
  repository_logical_id TEXT NOT NULL CHECK (btrim(repository_logical_id) <> ''),
  repository_record_id TEXT NOT NULL CHECK (btrim(repository_record_id) <> ''),
  repository_version INTEGER NOT NULL CHECK (repository_version > 0),
  repository_branch TEXT NOT NULL CHECK (btrim(repository_branch) <> ''),
  worker_instance TEXT NOT NULL CHECK (btrim(worker_instance) <> ''),
  source_idempotency_key TEXT NOT NULL CHECK (btrim(source_idempotency_key) <> ''),
  state TEXT NOT NULL DEFAULT 'leased' CHECK (state IN ('leased', 'completed', 'failed', 'released', 'expired', 'executed-not-recorded')),
  claimed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ,
  CONSTRAINT uq_workflow_attempt_source UNIQUE (source_idempotency_key)
);

-- Safe on a database that replayed this development migration before the default existed.
ALTER TABLE workflow_attempts ALTER COLUMN state SET DEFAULT 'leased';

CREATE TABLE IF NOT EXISTS workflow_leases (
  lease_id TEXT PRIMARY KEY CHECK (btrim(lease_id) <> ''),
  attempt_id TEXT NOT NULL UNIQUE REFERENCES workflow_attempts(attempt_id) ON DELETE RESTRICT,
  worker_instance TEXT NOT NULL CHECK (btrim(worker_instance) <> ''),
  claim_token TEXT NOT NULL CHECK (btrim(claim_token) <> ''),
  claimed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  heartbeat_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  released_at TIMESTAMPTZ,
  CONSTRAINT chk_workflow_lease_release CHECK ((active AND released_at IS NULL) OR (NOT active AND released_at IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS workflow_attempt_operations (
  attempt_id TEXT NOT NULL REFERENCES workflow_attempts(attempt_id) ON DELETE RESTRICT,
  source_idempotency_key TEXT NOT NULL CHECK (btrim(source_idempotency_key) <> ''),
  operation TEXT NOT NULL CHECK (operation IN ('complete', 'fail', 'release', 'executed-not-recorded')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (attempt_id, source_idempotency_key)
);

-- Expiry is intentionally allowed to pass the original claim timestamp so a reaper can
-- represent a crash-expired lease. Positive bounded duration is validated at claim/renew.
ALTER TABLE workflow_leases DROP CONSTRAINT IF EXISTS chk_workflow_lease_expiry;

CREATE UNIQUE INDEX IF NOT EXISTS uq_workflow_attempt_active_target
  ON workflow_attempts(provider_id, target_namespace, target_logical_id, target_record_id, target_version)
  WHERE state = 'leased';
CREATE UNIQUE INDEX IF NOT EXISTS uq_workflow_attempt_active_write_scope
  ON workflow_attempts(repository_namespace, repository_logical_id, repository_record_id, repository_version, repository_branch)
  WHERE state = 'leased';
CREATE INDEX IF NOT EXISTS idx_workflow_leases_expiry_active
  ON workflow_leases(expires_at, lease_id) WHERE active;