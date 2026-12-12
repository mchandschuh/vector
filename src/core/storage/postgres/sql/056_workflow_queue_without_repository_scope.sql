-- Work queues do not depend on repositories. Repository and branch are concepts of a domain
-- module, not of the generic Workflow runtime, so core no longer stores them and no longer
-- serializes the queue or attempts per repository branch; a module that needs that policy
-- enforces it itself. Per-target exclusivity (uq_workflow_queue_active_target and
-- uq_workflow_attempt_active_target) is unchanged. Migrations 037-040 no longer create these
-- objects; this migration removes them from databases created before that change. Every
-- statement is idempotent because the full inventory is replayed on each migrate.
DROP INDEX IF EXISTS uq_workflow_queue_active_write_scope;
DROP INDEX IF EXISTS uq_workflow_attempt_active_write_scope;
ALTER TABLE workflow_target_registrations DROP CONSTRAINT IF EXISTS chk_workflow_target_registration_single_namespace;

ALTER TABLE workflow_target_registrations
  DROP COLUMN IF EXISTS repository_namespace,
  DROP COLUMN IF EXISTS repository_logical_id,
  DROP COLUMN IF EXISTS repository_record_id,
  DROP COLUMN IF EXISTS repository_version,
  DROP COLUMN IF EXISTS repository_branch;

ALTER TABLE workflow_queue
  DROP COLUMN IF EXISTS repository_namespace,
  DROP COLUMN IF EXISTS repository_logical_id,
  DROP COLUMN IF EXISTS repository_record_id,
  DROP COLUMN IF EXISTS repository_version,
  DROP COLUMN IF EXISTS repository_branch;

ALTER TABLE workflow_attempts
  DROP COLUMN IF EXISTS repository_namespace,
  DROP COLUMN IF EXISTS repository_logical_id,
  DROP COLUMN IF EXISTS repository_record_id,
  DROP COLUMN IF EXISTS repository_version,
  DROP COLUMN IF EXISTS repository_branch;

ALTER TABLE workflow_context_bundles
  DROP COLUMN IF EXISTS repository_namespace,
  DROP COLUMN IF EXISTS repository_logical_id,
  DROP COLUMN IF EXISTS repository_record_id,
  DROP COLUMN IF EXISTS repository_version,
  DROP COLUMN IF EXISTS repository_branch;
