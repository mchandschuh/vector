-- P8-04 generic, endpoint-free Workflow worker admission and capability grants.
-- Registration is not a queue claim, attempt, lease, or execution authority.
CREATE TABLE IF NOT EXISTS workflow_worker_registrations (
  worker_instance TEXT NOT NULL CHECK (btrim(worker_instance) <> ''),
  registration_generation INTEGER NOT NULL CHECK (registration_generation > 0),
  registration_digest TEXT NOT NULL CHECK (registration_digest ~ '^sha256:[0-9a-f]{64}$'),
  profile_references JSONB NOT NULL CHECK (jsonb_typeof(profile_references) = 'array'),
  granted_capability_ids JSONB NOT NULL CHECK (jsonb_typeof(granted_capability_ids) = 'array'),
  grant_digest TEXT NOT NULL CHECK (grant_digest ~ '^sha256:[0-9a-f]{64}$'),
  safe_metadata JSONB NOT NULL CHECK (jsonb_typeof(safe_metadata) = 'object'),
  source_authority TEXT NOT NULL CHECK (btrim(source_authority) <> ''),
  source_idempotency_key TEXT NOT NULL CHECK (btrim(source_idempotency_key) <> ''),
  lifecycle TEXT NOT NULL CHECK (lifecycle IN ('active', 'expired', 'revoked', 'replaced')),
  registered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  PRIMARY KEY (worker_instance, registration_generation),
  CONSTRAINT uq_workflow_worker_source UNIQUE (source_authority, source_idempotency_key),
  CONSTRAINT chk_workflow_worker_lifecycle_timestamps CHECK (
    (lifecycle IN ('active', 'expired') AND revoked_at IS NULL) OR lifecycle IN ('revoked', 'replaced')
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_workflow_worker_active
  ON workflow_worker_registrations(worker_instance) WHERE lifecycle = 'active';
CREATE INDEX IF NOT EXISTS idx_workflow_worker_expiry
  ON workflow_worker_registrations(expires_at, worker_instance) WHERE lifecycle = 'active';
CREATE INDEX IF NOT EXISTS idx_workflow_worker_source
  ON workflow_worker_registrations(source_authority, source_idempotency_key);
