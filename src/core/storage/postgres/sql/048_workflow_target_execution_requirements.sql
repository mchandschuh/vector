-- P8-07/P8-05 additive generic target execution authority projection.
ALTER TABLE workflow_target_registrations ADD COLUMN IF NOT EXISTS execution_requirement JSONB;