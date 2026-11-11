-- P6-03 generic, core-owned Workflow target registration state. Domain semantics
-- remain in trusted providers; this table stores only exact generic coordination identity.
CREATE TABLE IF NOT EXISTS workflow_target_registrations (
  provider_id TEXT NOT NULL CHECK (btrim(provider_id) <> ''),
  provider_version TEXT NOT NULL CHECK (btrim(provider_version) <> ''),
  target_namespace TEXT NOT NULL REFERENCES namespaces(name) ON DELETE RESTRICT,
  target_logical_id TEXT NOT NULL CHECK (btrim(target_logical_id) <> ''),
  target_record_id TEXT NOT NULL CHECK (btrim(target_record_id) <> ''),
  target_version INTEGER NOT NULL CHECK (target_version > 0),
  version_digest TEXT NOT NULL CHECK (version_digest ~ '^sha256:[0-9a-f]{64}$'),
  repository_namespace TEXT NOT NULL REFERENCES namespaces(name) ON DELETE RESTRICT,
  repository_logical_id TEXT NOT NULL CHECK (btrim(repository_logical_id) <> ''),
  repository_record_id TEXT NOT NULL CHECK (btrim(repository_record_id) <> ''),
  repository_version INTEGER NOT NULL CHECK (repository_version > 0),
  repository_branch TEXT NOT NULL CHECK (btrim(repository_branch) <> ''),
  source_idempotency_key TEXT NOT NULL CHECK (btrim(source_idempotency_key) <> ''),
  registered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (provider_id, target_namespace, target_logical_id, target_record_id, target_version),
  CONSTRAINT uq_workflow_target_registrations_source UNIQUE (provider_id, source_idempotency_key),
  CONSTRAINT chk_workflow_target_registration_single_namespace CHECK (target_namespace = repository_namespace)
);