-- The active projection retains a deterministic desired-state fingerprint and the
-- normalized operator configuration used to install it. Historical source revision
-- records remain a later explicit lifecycle concern.
ALTER TABLE installed_modules
  ADD COLUMN IF NOT EXISTS installation_fingerprint TEXT,
  ADD COLUMN IF NOT EXISTS configuration JSONB NOT NULL DEFAULT '{}'::jsonb;