-- Repair the shared append-only trigger so segment/event deletes raise the intended
-- append-only exception instead of referencing revision-only OLD fields.
CREATE OR REPLACE FUNCTION reject_temporal_history_mutation() RETURNS trigger AS $$
BEGIN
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
