-- Phase 03 temporal primitives.  Additive and replay-safe; no existing Phase 1/2 row
-- is reinterpreted as known valid time by this DDL.
CREATE TABLE IF NOT EXISTS record_version_temporal_revisions (
  record_id TEXT NOT NULL REFERENCES record_versions(record_id) ON DELETE RESTRICT,
  revision_ordinal INTEGER NOT NULL,
  valid_time_kind TEXT NOT NULL,
  valid_from TIMESTAMPTZ,
  valid_to TIMESTAMPTZ,
  valid_time_reason TEXT,
  valid_time_provenance TEXT,
  tx_from TIMESTAMPTZ NOT NULL,
  tx_to TIMESTAMPTZ,
  corrected_from_revision_ordinal INTEGER,
  PRIMARY KEY (record_id, revision_ordinal),
  CONSTRAINT chk_record_temporal_ordinal CHECK (revision_ordinal > 0),
  CONSTRAINT chk_record_temporal_valid_kind CHECK (valid_time_kind IN ('known', 'unknown')),
  CONSTRAINT chk_record_temporal_valid_shape CHECK (
    (valid_time_kind = 'known' AND valid_from IS NOT NULL AND (valid_to IS NULL OR valid_to > valid_from)
      AND valid_time_reason IS NULL AND valid_time_provenance IS NULL)
    OR (valid_time_kind = 'unknown' AND valid_from IS NULL AND valid_to IS NULL
      AND btrim(COALESCE(valid_time_reason, '')) <> '' AND btrim(COALESCE(valid_time_provenance, '')) <> '')
  ),
  CONSTRAINT chk_record_temporal_tx_interval CHECK (tx_to IS NULL OR tx_to > tx_from),
  CONSTRAINT fk_record_temporal_correction FOREIGN KEY (record_id, corrected_from_revision_ordinal)
    REFERENCES record_version_temporal_revisions(record_id, revision_ordinal) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_record_temporal_current ON record_version_temporal_revisions(record_id) WHERE tx_to IS NULL;
CREATE OR REPLACE FUNCTION reject_record_temporal_history_mutation() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.tx_to IS NULL AND NEW.tx_to IS NOT NULL
    AND NEW.tx_to > OLD.tx_from
    AND NEW.record_id = OLD.record_id AND NEW.revision_ordinal = OLD.revision_ordinal
    AND NEW.valid_time_kind = OLD.valid_time_kind AND NEW.valid_from IS NOT DISTINCT FROM OLD.valid_from
    AND NEW.valid_to IS NOT DISTINCT FROM OLD.valid_to AND NEW.valid_time_reason IS NOT DISTINCT FROM OLD.valid_time_reason
    AND NEW.valid_time_provenance IS NOT DISTINCT FROM OLD.valid_time_provenance
    AND NEW.corrected_from_revision_ordinal IS NOT DISTINCT FROM OLD.corrected_from_revision_ordinal THEN RETURN NEW;
  END IF;
  RAISE EXCEPTION 'record_version_temporal_revisions are append-only';
END; $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_record_temporal_append_only ON record_version_temporal_revisions;
CREATE TRIGGER trg_record_temporal_append_only BEFORE UPDATE OR DELETE ON record_version_temporal_revisions
  FOR EACH ROW EXECUTE FUNCTION reject_record_temporal_history_mutation();