-- Stable canonical cut, incident, lineage, and policy-replay indexes.
CREATE INDEX IF NOT EXISTS idx_temporal_segments_incident_source ON temporal_relationship_segments(namespace, source_record_id, predicate);
CREATE INDEX IF NOT EXISTS idx_temporal_segments_incident_target ON temporal_relationship_segments(namespace, target_record_id, predicate);
CREATE INDEX IF NOT EXISTS idx_temporal_segments_definition_policy ON temporal_relationship_segments(definition_record_id, policy_digest);
CREATE INDEX IF NOT EXISTS idx_temporal_segments_lineage ON temporal_relationship_segments(inherited_from_segment_id, supersedes_segment_id);
CREATE INDEX IF NOT EXISTS idx_temporal_revisions_cut ON temporal_relationship_revisions(segment_id, tx_from, tx_to, revision_ordinal);
CREATE INDEX IF NOT EXISTS idx_temporal_revisions_known_valid ON temporal_relationship_revisions(valid_from, valid_to) WHERE valid_time_kind = 'known';
CREATE INDEX IF NOT EXISTS idx_lifecycle_events_namespace_sequence ON relationship_lifecycle_events(namespace, source_sequence);
CREATE INDEX IF NOT EXISTS idx_lifecycle_events_segment ON relationship_lifecycle_events(segment_id, created_at);