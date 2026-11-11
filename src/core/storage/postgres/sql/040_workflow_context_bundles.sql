-- P6-07 generic, core-owned safe provenance for deterministic transient Workflow handoffs.
-- Rendered context is intentionally not persisted because it may contain sensitive source text.
CREATE TABLE IF NOT EXISTS workflow_context_bundles (
  bundle_id TEXT PRIMARY KEY CHECK (btrim(bundle_id) <> ''),
  attempt_id TEXT NOT NULL UNIQUE REFERENCES workflow_attempts(attempt_id) ON DELETE RESTRICT,
  lease_id TEXT NOT NULL REFERENCES workflow_leases(lease_id) ON DELETE RESTRICT,
  provider_id TEXT NOT NULL CHECK (btrim(provider_id) <> ''),
  provider_version TEXT NOT NULL CHECK (btrim(provider_version) <> ''),
  target_namespace TEXT NOT NULL REFERENCES namespaces(name) ON DELETE RESTRICT,
  target_logical_id TEXT NOT NULL CHECK (btrim(target_logical_id) <> ''),
  target_record_id TEXT NOT NULL CHECK (btrim(target_record_id) <> ''),
  target_version INTEGER NOT NULL CHECK (target_version > 0),
  target_version_digest TEXT NOT NULL CHECK (target_version_digest ~ '^sha256:[0-9a-f]{64}$'),
  repository_namespace TEXT NOT NULL REFERENCES namespaces(name) ON DELETE RESTRICT,
  repository_logical_id TEXT NOT NULL CHECK (btrim(repository_logical_id) <> ''),
  repository_record_id TEXT NOT NULL CHECK (btrim(repository_record_id) <> ''),
  repository_version INTEGER NOT NULL CHECK (repository_version > 0),
  repository_branch TEXT NOT NULL CHECK (btrim(repository_branch) <> ''),
  package_ref JSONB NOT NULL,
  policy_ref JSONB NOT NULL,
  input_refs JSONB NOT NULL,
  input_digest TEXT NOT NULL CHECK (input_digest ~ '^sha256:[0-9a-f]{64}$'),
  selection_watermark TEXT NOT NULL CHECK (btrim(selection_watermark) <> ''),
  compiler_id TEXT NOT NULL CHECK (btrim(compiler_id) <> ''),
  compiler_version TEXT NOT NULL CHECK (btrim(compiler_version) <> ''),
  omissions JSONB NOT NULL,
  redactions JSONB NOT NULL,
  inference JSONB NOT NULL,
  rendered_prompt_digest TEXT NOT NULL CHECK (rendered_prompt_digest ~ '^sha256:[0-9a-f]{64}$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_workflow_context_bundles_target
  ON workflow_context_bundles(provider_id, target_namespace, target_logical_id, target_record_id, target_version);