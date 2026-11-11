-- Durable namespace-scoped module-installation projection. Canonical installation
-- records are added by the installation service; this projection supports startup lookup.
CREATE TABLE IF NOT EXISTS installed_modules (
  namespace TEXT NOT NULL REFERENCES namespaces(name) ON DELETE CASCADE,
  module_id TEXT NOT NULL,
  module_version TEXT NOT NULL,
  source_kind TEXT NOT NULL,
  source_location TEXT NOT NULL,
  canonical_source_location TEXT NOT NULL,
  entrypoint TEXT NOT NULL,
  source_integrity TEXT,
  api_version INTEGER NOT NULL,
  installation_record_id TEXT,
  status TEXT NOT NULL,
  installed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  installed_by TEXT NOT NULL DEFAULT 'system',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (namespace, module_id),
  CONSTRAINT chk_installed_modules_status CHECK (status IN ('active', 'disabled', 'unavailable')),
  CONSTRAINT chk_installed_modules_source_kind CHECK (source_kind IN ('local-path', 'package'))
);
CREATE INDEX IF NOT EXISTS idx_installed_modules_status_module ON installed_modules(status, module_id);
CREATE INDEX IF NOT EXISTS idx_installed_modules_runtime_identity ON installed_modules
  (module_id, module_version, source_kind, canonical_source_location, entrypoint, source_integrity, api_version)
  WHERE status = 'active';
