-- Immutable provenance for every verified executable identity that becomes active.
-- `installed_modules` remains the one-row current projection used during startup.
CREATE TABLE IF NOT EXISTS module_source_revisions (
  namespace TEXT NOT NULL REFERENCES namespaces(name) ON DELETE CASCADE,
  module_id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK (revision > 0),
  module_version TEXT NOT NULL,
  source_kind TEXT NOT NULL CHECK (source_kind IN ('local-path', 'package')),
  source_location TEXT NOT NULL,
  canonical_source_location TEXT NOT NULL,
  entrypoint TEXT NOT NULL,
  source_integrity TEXT,
  api_version INTEGER NOT NULL CHECK (api_version = 1),
  installation_fingerprint TEXT NOT NULL,
  configuration JSONB NOT NULL DEFAULT '{}'::jsonb,
  activated_at TIMESTAMPTZ NOT NULL,
  activated_by TEXT NOT NULL,
  PRIMARY KEY (namespace, module_id, revision),
  UNIQUE (namespace, module_id, installation_fingerprint)
);

CREATE INDEX IF NOT EXISTS idx_module_source_revisions_lookup
  ON module_source_revisions(namespace, module_id, revision DESC);