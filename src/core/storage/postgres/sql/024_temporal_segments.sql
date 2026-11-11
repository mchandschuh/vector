-- Canonical relationship identities and append-managed lifecycle history.
CREATE TABLE IF NOT EXISTS temporal_relationship_segments (
  segment_id TEXT PRIMARY KEY,
  canonical_relationship_id TEXT NOT NULL,
  representation TEXT NOT NULL,
  assertion_id TEXT REFERENCES relationship_assertions(assertion_id) ON DELETE RESTRICT,
  namespace TEXT NOT NULL REFERENCES namespaces(name) ON DELETE RESTRICT,
  predicate TEXT NOT NULL,
  category TEXT NOT NULL,
  source_record_id TEXT NOT NULL REFERENCES record_versions(record_id) ON DELETE RESTRICT,
  target_record_id TEXT NOT NULL REFERENCES record_versions(record_id) ON DELETE RESTRICT,
  definition_record_id TEXT NOT NULL REFERENCES record_versions(record_id) ON DELETE RESTRICT,
  policy_json JSONB NOT NULL,
  policy_digest TEXT NOT NULL,
  inherited_from_segment_id TEXT REFERENCES temporal_relationship_segments(segment_id) ON DELETE RESTRICT,
  supersedes_segment_id TEXT REFERENCES temporal_relationship_segments(segment_id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_temporal_segment_identity CHECK (btrim(segment_id) <> '' AND btrim(canonical_relationship_id) <> '' AND btrim(predicate) <> '' AND btrim(policy_digest) <> ''),
  CONSTRAINT chk_temporal_segment_representation CHECK (representation IN ('direct', 'asserted')),
  CONSTRAINT chk_temporal_segment_assertion_shape CHECK ((representation = 'asserted' AND assertion_id IS NOT NULL) OR (representation = 'direct' AND assertion_id IS NULL)),
  CONSTRAINT chk_temporal_segment_category CHECK (category IN ('logical', 'evidentiary', 'lineage')),
  CONSTRAINT chk_temporal_segment_policy_object CHECK (jsonb_typeof(policy_json) = 'object'),
  CONSTRAINT uq_temporal_segment_canonical UNIQUE (representation, canonical_relationship_id)
);
CREATE TABLE IF NOT EXISTS temporal_relationship_revisions (
  revision_id TEXT PRIMARY KEY,
  segment_id TEXT NOT NULL REFERENCES temporal_relationship_segments(segment_id) ON DELETE RESTRICT,
  revision_ordinal INTEGER NOT NULL,
  state TEXT NOT NULL,
  support_status TEXT NOT NULL,
  valid_time_kind TEXT NOT NULL,
  valid_from TIMESTAMPTZ,
  valid_to TIMESTAMPTZ,
  valid_time_reason TEXT,
  valid_time_provenance TEXT,
  tx_from TIMESTAMPTZ NOT NULL,
  tx_to TIMESTAMPTZ,
  corrected_from_revision_id TEXT REFERENCES temporal_relationship_revisions(revision_id) ON DELETE RESTRICT,
  lifecycle_actor JSONB NOT NULL,
  CONSTRAINT uq_temporal_revision_ordinal UNIQUE (segment_id, revision_ordinal),
  CONSTRAINT chk_temporal_revision_ordinal CHECK (revision_ordinal > 0),
  CONSTRAINT chk_temporal_revision_state CHECK (state IN ('active', 'pending-revalidation', 'superseded', 'closed', 'invalidated', 'disputed')),
  CONSTRAINT chk_temporal_revision_support CHECK (support_status IN ('direct', 'inherited-verified', 'inherited-unverified', 'computed', 'externally-observed', 'unsubstantiated')),
  CONSTRAINT chk_temporal_revision_valid_shape CHECK ((valid_time_kind = 'known' AND valid_from IS NOT NULL AND (valid_to IS NULL OR valid_to > valid_from) AND valid_time_reason IS NULL AND valid_time_provenance IS NULL) OR (valid_time_kind = 'unknown' AND valid_from IS NULL AND valid_to IS NULL AND btrim(COALESCE(valid_time_reason, '')) <> '' AND btrim(COALESCE(valid_time_provenance, '')) <> '')),
  CONSTRAINT chk_temporal_revision_tx_interval CHECK (tx_to IS NULL OR tx_to > tx_from),
  CONSTRAINT chk_temporal_revision_actor CHECK (jsonb_typeof(lifecycle_actor) = 'object')
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_temporal_revision_current ON temporal_relationship_revisions(segment_id) WHERE tx_to IS NULL;
CREATE TABLE IF NOT EXISTS relationship_lifecycle_events (
  event_id TEXT PRIMARY KEY,
  namespace TEXT NOT NULL REFERENCES namespaces(name) ON DELETE RESTRICT,
  source_sequence BIGINT NOT NULL,
  segment_id TEXT NOT NULL REFERENCES temporal_relationship_segments(segment_id) ON DELETE RESTRICT,
  revision_id TEXT REFERENCES temporal_relationship_revisions(revision_id) ON DELETE RESTRICT,
  event_kind TEXT NOT NULL,
  actor JSONB NOT NULL,
  correlation_id TEXT,
  receipt JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL,
  CONSTRAINT uq_lifecycle_event_sequence UNIQUE (namespace, source_sequence),
  CONSTRAINT chk_lifecycle_event_sequence CHECK (source_sequence > 0),
  CONSTRAINT chk_lifecycle_event_kind CHECK (event_kind IN ('close', 'supersede', 'correct', 'dispute', 'transition')),
  CONSTRAINT chk_lifecycle_event_json CHECK (jsonb_typeof(actor) = 'object' AND jsonb_typeof(receipt) = 'object')
);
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
DROP TRIGGER IF EXISTS trg_temporal_segments_append_only ON temporal_relationship_segments;
CREATE TRIGGER trg_temporal_segments_append_only BEFORE UPDATE OR DELETE ON temporal_relationship_segments FOR EACH ROW EXECUTE FUNCTION reject_temporal_history_mutation();
DROP TRIGGER IF EXISTS trg_temporal_revisions_append_only ON temporal_relationship_revisions;
CREATE TRIGGER trg_temporal_revisions_append_only BEFORE UPDATE OR DELETE ON temporal_relationship_revisions FOR EACH ROW EXECUTE FUNCTION reject_temporal_history_mutation();
DROP TRIGGER IF EXISTS trg_lifecycle_events_append_only ON relationship_lifecycle_events;
CREATE TRIGGER trg_lifecycle_events_append_only BEFORE UPDATE OR DELETE ON relationship_lifecycle_events FOR EACH ROW EXECUTE FUNCTION reject_temporal_history_mutation();