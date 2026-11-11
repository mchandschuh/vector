-- P8-05 additive opaque execution requirements and claim provenance.
ALTER TABLE workflow_readiness_projections ADD COLUMN IF NOT EXISTS execution_requirement JSONB;
ALTER TABLE workflow_attempts ADD COLUMN IF NOT EXISTS registration_generation INTEGER;
ALTER TABLE workflow_attempts ADD COLUMN IF NOT EXISTS profile_id TEXT;
ALTER TABLE workflow_attempts ADD COLUMN IF NOT EXISTS profile_declaration_version INTEGER;
ALTER TABLE workflow_attempts ADD COLUMN IF NOT EXISTS grant_digest TEXT;
ALTER TABLE workflow_attempts ADD COLUMN IF NOT EXISTS registration_digest TEXT;
CREATE INDEX IF NOT EXISTS idx_workflow_attempts_worker_registration ON workflow_attempts(worker_instance, registration_generation);
