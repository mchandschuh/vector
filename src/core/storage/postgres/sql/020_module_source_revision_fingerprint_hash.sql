-- Full desired-state fingerprints can exceed PostgreSQL's btree key-size limit.
-- Keep that provenance verbatim, but use its deterministic compact digest for
-- revision idempotency. md5 is an identity/indexing aid here, not a security
-- boundary; the complete fingerprint remains available for audit.
ALTER TABLE module_source_revisions
  ADD COLUMN IF NOT EXISTS installation_fingerprint_hash TEXT;

UPDATE module_source_revisions
  SET installation_fingerprint_hash = md5(installation_fingerprint)
  WHERE installation_fingerprint_hash IS NULL;

ALTER TABLE module_source_revisions
  ALTER COLUMN installation_fingerprint_hash SET NOT NULL;

ALTER TABLE module_source_revisions
  DROP CONSTRAINT IF EXISTS module_source_revisions_namespace_module_id_installation_fi_key;

DO $$
BEGIN
  ALTER TABLE module_source_revisions
    ADD CONSTRAINT module_source_revisions_fingerprint_hash_key
    UNIQUE (namespace, module_id, installation_fingerprint_hash);
EXCEPTION
  WHEN duplicate_object OR duplicate_table THEN NULL;
END $$;