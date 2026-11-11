-- Every installation has durable logical identity distinct from its current record
-- version. Existing projections receive a deterministic, tuple-derived legacy ID;
-- source paths and display metadata are deliberately excluded.
ALTER TABLE installed_modules
  ADD COLUMN IF NOT EXISTS installation_logical_id TEXT;

UPDATE installed_modules
  SET installation_logical_id = 'module_installation_' || md5(namespace || E'\x1f' || module_id)
  WHERE installation_logical_id IS NULL;

ALTER TABLE installed_modules
  ALTER COLUMN installation_logical_id SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_installed_modules_logical_id
  ON installed_modules(namespace, installation_logical_id);