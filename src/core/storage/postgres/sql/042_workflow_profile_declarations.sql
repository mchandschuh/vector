-- P8-03 generic immutable versioned Workflow execution-profile declarations.
-- Profiles are policy metadata only; workers, leases, tools, and sessions are separate rows.
CREATE TABLE IF NOT EXISTS workflow_profile_declarations (
  profile_id TEXT NOT NULL CHECK (btrim(profile_id) <> ''),
  declaration_version INTEGER NOT NULL CHECK (declaration_version > 0),
  descriptor_digest TEXT NOT NULL CHECK (descriptor_digest ~ '^sha256:[0-9a-f]{64}$'),
  role_id TEXT NOT NULL CHECK (btrim(role_id) <> ''),
  capability_ids JSONB NOT NULL CHECK (jsonb_typeof(capability_ids) = 'array'),
  allowed_tool_operation_ids JSONB NOT NULL CHECK (jsonb_typeof(allowed_tool_operation_ids) = 'array'),
  instruction_artifact JSONB,
  model_constraints JSONB NOT NULL CHECK (jsonb_typeof(model_constraints) = 'object'),
  runner_constraints JSONB NOT NULL CHECK (jsonb_typeof(runner_constraints) = 'object'),
  filesystem_posture TEXT NOT NULL CHECK (btrim(filesystem_posture) <> ''),
  network_posture TEXT NOT NULL CHECK (btrim(network_posture) <> ''),
  output_contract_id TEXT NOT NULL CHECK (btrim(output_contract_id) <> ''),
  module_id TEXT NOT NULL CHECK (btrim(module_id) <> ''),
  module_version TEXT NOT NULL CHECK (btrim(module_version) <> ''),
  source_authority TEXT NOT NULL CHECK (btrim(source_authority) <> ''),
  source_idempotency_key TEXT NOT NULL CHECK (btrim(source_idempotency_key) <> ''),
  lifecycle TEXT NOT NULL CHECK (lifecycle IN ('enabled', 'disabled', 'superseded')),
  supersedes_version INTEGER CHECK (supersedes_version IS NULL OR supersedes_version > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  disabled_at TIMESTAMPTZ,
  PRIMARY KEY (profile_id, declaration_version),
  CONSTRAINT uq_workflow_profile_source UNIQUE (source_authority, source_idempotency_key),
  CONSTRAINT chk_workflow_profile_capabilities_array CHECK (jsonb_typeof(capability_ids) = 'array'),
  CONSTRAINT chk_workflow_profile_tools_array CHECK (jsonb_typeof(allowed_tool_operation_ids) = 'array'),
  CONSTRAINT chk_workflow_profile_disabled_at CHECK (
    (lifecycle = 'enabled' AND disabled_at IS NULL) OR lifecycle <> 'enabled'
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_workflow_profile_enabled
  ON workflow_profile_declarations(profile_id) WHERE lifecycle = 'enabled';
CREATE INDEX IF NOT EXISTS idx_workflow_profile_lifecycle
  ON workflow_profile_declarations(profile_id, lifecycle, declaration_version);
CREATE INDEX IF NOT EXISTS idx_workflow_profile_digest
  ON workflow_profile_declarations(descriptor_digest);
