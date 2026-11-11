-- P6-05 generic, core-owned Workflow operational projections. These tables store
-- exact Workflow coordination state only; trusted domain modules supply readiness
-- semantics through public DTOs and own no DDL.
CREATE TABLE IF NOT EXISTS workflow_dirty_targets (
  provider_id TEXT NOT NULL CHECK (btrim(provider_id) <> ''),
  target_namespace TEXT NOT NULL REFERENCES namespaces(name) ON DELETE RESTRICT,
  target_logical_id TEXT NOT NULL CHECK (btrim(target_logical_id) <> ''),
  target_record_id TEXT NOT NULL CHECK (btrim(target_record_id) <> ''),
  target_version INTEGER NOT NULL CHECK (target_version > 0),
  reason_code TEXT NOT NULL CHECK (btrim(reason_code) <> ''),
  changed_refs JSONB NOT NULL CHECK (jsonb_typeof(changed_refs) = 'array'),
  marked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (provider_id, target_namespace, target_logical_id, target_record_id, target_version),
  CONSTRAINT fk_workflow_dirty_target_registration FOREIGN KEY (provider_id, target_namespace, target_logical_id, target_record_id, target_version)
    REFERENCES workflow_target_registrations(provider_id, target_namespace, target_logical_id, target_record_id, target_version) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS workflow_readiness_projections (
  projection_id BIGSERIAL PRIMARY KEY,
  provider_id TEXT NOT NULL CHECK (btrim(provider_id) <> ''),
  provider_version TEXT NOT NULL CHECK (btrim(provider_version) <> ''),
  target_namespace TEXT NOT NULL REFERENCES namespaces(name) ON DELETE RESTRICT,
  target_logical_id TEXT NOT NULL CHECK (btrim(target_logical_id) <> ''),
  target_record_id TEXT NOT NULL CHECK (btrim(target_record_id) <> ''),
  target_version INTEGER NOT NULL CHECK (target_version > 0),
  target_version_digest TEXT NOT NULL CHECK (target_version_digest ~ '^sha256:[0-9a-f]{64}$'),
  input_digest TEXT NOT NULL CHECK (input_digest ~ '^sha256:[0-9a-f]{64}$'),
  outcome TEXT NOT NULL CHECK (btrim(outcome) <> ''),
  policy_id TEXT NOT NULL CHECK (btrim(policy_id) <> ''),
  policy_version TEXT NOT NULL CHECK (btrim(policy_version) <> ''),
  evaluator_id TEXT NOT NULL CHECK (btrim(evaluator_id) <> ''),
  evaluator_version TEXT NOT NULL CHECK (btrim(evaluator_version) <> ''),
  reasons JSONB NOT NULL CHECK (jsonb_typeof(reasons) = 'array'),
  inference JSONB,
  scheduling_priority DOUBLE PRECISION,
  scheduling_tie_breaker TEXT,
  projected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_workflow_readiness_target_registration FOREIGN KEY (provider_id, target_namespace, target_logical_id, target_record_id, target_version)
    REFERENCES workflow_target_registrations(provider_id, target_namespace, target_logical_id, target_record_id, target_version) ON DELETE RESTRICT,
  CONSTRAINT uq_workflow_readiness_exact_input UNIQUE (provider_id, target_namespace, target_logical_id, target_record_id, target_version, input_digest),
  CONSTRAINT chk_workflow_readiness_schedule_pair CHECK (
    (scheduling_priority IS NULL AND scheduling_tie_breaker IS NULL)
    OR (scheduling_priority IS NOT NULL AND btrim(scheduling_tie_breaker) <> '')
  )
);

CREATE TABLE IF NOT EXISTS workflow_queue (
  projection_id BIGINT PRIMARY KEY REFERENCES workflow_readiness_projections(projection_id) ON DELETE CASCADE,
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
  priority DOUBLE PRECISION NOT NULL CHECK (priority <> 'Infinity'::float8 AND priority <> '-Infinity'::float8 AND priority <> 'NaN'::float8),
  tie_breaker TEXT NOT NULL CHECK (btrim(tie_breaker) <> ''),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  queued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_workflow_queue_target_registration FOREIGN KEY (provider_id, target_namespace, target_logical_id, target_record_id, target_version)
    REFERENCES workflow_target_registrations(provider_id, target_namespace, target_logical_id, target_record_id, target_version) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_workflow_queue_active_target
  ON workflow_queue(provider_id, target_namespace, target_logical_id, target_record_id, target_version) WHERE active;
CREATE UNIQUE INDEX IF NOT EXISTS uq_workflow_queue_active_write_scope
  ON workflow_queue(repository_namespace, repository_logical_id, repository_record_id, repository_version, repository_branch) WHERE active;
CREATE INDEX IF NOT EXISTS idx_workflow_dirty_targets_marked
  ON workflow_dirty_targets(marked_at, provider_id, target_namespace, target_logical_id, target_record_id, target_version);
CREATE INDEX IF NOT EXISTS idx_workflow_queue_dispatch_order
  ON workflow_queue(priority, tie_breaker, provider_id, target_namespace, target_logical_id, target_record_id, target_version) WHERE active;