-- Force namespace deletion is the sole lifecycle-authorized teardown path for
-- isolated operator-audit fixtures. The flag is transaction-local and is set
-- only by NamespaceService after its explicit --force admission decision.
CREATE OR REPLACE FUNCTION reject_temporal_history_mutation() RETURNS trigger AS $$
BEGIN
  IF current_setting('vector.allow_temporal_purge', true) = 'on' THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  IF TG_TABLE_NAME = 'temporal_relationship_revisions' AND TG_OP = 'UPDATE'
    AND OLD.tx_to IS NULL AND NEW.tx_to IS NOT NULL AND NEW.tx_to > OLD.tx_from
    AND NEW.revision_id = OLD.revision_id AND NEW.segment_id = OLD.segment_id
    AND NEW.revision_ordinal = OLD.revision_ordinal AND NEW.state = OLD.state
    AND NEW.support_status = OLD.support_status AND NEW.valid_time_kind = OLD.valid_time_kind
    AND NEW.valid_from IS NOT DISTINCT FROM OLD.valid_from AND NEW.valid_to IS NOT DISTINCT FROM OLD.valid_to
    AND NEW.valid_time_reason IS NOT DISTINCT FROM OLD.valid_time_reason
    AND NEW.valid_time_provenance IS NOT DISTINCT FROM OLD.valid_time_provenance
    AND NEW.corrected_from_revision_id IS NOT DISTINCT FROM OLD.corrected_from_revision_id
    AND NEW.lifecycle_actor = OLD.lifecycle_actor THEN RETURN NEW;
  END IF;
  RAISE EXCEPTION 'temporal canonical history is append-only';
END; $$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION reject_record_temporal_history_mutation() RETURNS trigger AS $$
BEGIN
  IF current_setting('vector.allow_temporal_purge', true) = 'on' THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;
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