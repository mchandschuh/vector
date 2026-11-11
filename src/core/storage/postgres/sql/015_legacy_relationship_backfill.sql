-- Evidence-only legacy relationship provenance backfill. This migration intentionally
-- does not derive a version from logical_records.current_record_id: that value is
-- mutable and therefore cannot prove what a historical authored edge referenced.

ALTER TABLE relationships
  ADD COLUMN IF NOT EXISTS legacy_resolution_evidence JSONB;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_relationships_legacy_resolution_evidence_object') THEN
    ALTER TABLE relationships ADD CONSTRAINT chk_relationships_legacy_resolution_evidence_object
      CHECK (legacy_resolution_evidence IS NULL OR jsonb_typeof(legacy_resolution_evidence) = 'object');
  END IF;
END $$;

COMMENT ON COLUMN relationships.legacy_resolution_evidence IS
  'Deterministic source-reference evidence and unresolved-legacy reason codes created by migration 015.';

WITH candidates AS (
  SELECT
    relationship.relationship_id,
    relationship.category,
    relationship.from_ref_type,
    relationship.from_ref_id,
    relationship.to_ref_type,
    relationship.to_ref_id,
    from_logical.logical_id AS from_record_logical_id,
    to_logical.logical_id AS to_record_logical_id,
    from_version.logical_id AS from_version_logical_id,
    from_version.record_id AS from_version_record_id,
    to_version.logical_id AS to_version_logical_id,
    to_version.record_id AS to_version_record_id
  FROM relationships AS relationship
  LEFT JOIN logical_records AS from_logical
    ON relationship.from_ref_type = 'record'
   AND from_logical.namespace = relationship.namespace
   AND from_logical.logical_id = relationship.from_ref_id
  LEFT JOIN logical_records AS to_logical
    ON relationship.to_ref_type = 'record'
   AND to_logical.namespace = relationship.namespace
   AND to_logical.logical_id = relationship.to_ref_id
  LEFT JOIN record_versions AS from_version
    ON relationship.from_ref_type = 'version'
   AND from_version.namespace = relationship.namespace
   AND from_version.record_id = relationship.from_ref_id
  LEFT JOIN record_versions AS to_version
    ON relationship.to_ref_type = 'version'
   AND to_version.namespace = relationship.namespace
   AND to_version.record_id = relationship.to_ref_id
  WHERE relationship.endpoint_resolution = 'unresolved-legacy'
    AND relationship.legacy_resolution_evidence IS NULL
)
UPDATE relationships AS relationship
SET
  from_logical_id = CASE
    WHEN candidate.from_ref_type = 'record' THEN candidate.from_record_logical_id
    WHEN candidate.from_ref_type = 'version' THEN candidate.from_version_logical_id
    ELSE NULL
  END,
  to_logical_id = CASE
    WHEN candidate.to_ref_type = 'record' THEN candidate.to_record_logical_id
    WHEN candidate.to_ref_type = 'version' THEN candidate.to_version_logical_id
    ELSE NULL
  END,
  from_record_id = CASE
    WHEN candidate.from_ref_type = 'version' THEN candidate.from_version_record_id
    ELSE NULL
  END,
  to_record_id = CASE
    WHEN candidate.to_ref_type = 'version' THEN candidate.to_version_record_id
    ELSE NULL
  END,
  endpoint_resolution = 'unresolved-legacy',
  legacy_resolution_evidence = jsonb_build_object(
    'kind', 'legacy-reference-backfill-v1',
    'classificationResolution', 'unresolved-legacy',
    'category', candidate.category,
    'from', jsonb_build_object(
      'reference', jsonb_build_object('type', candidate.from_ref_type, 'id', candidate.from_ref_id),
      'resolution', CASE
        WHEN candidate.from_ref_type = 'version' AND candidate.from_version_record_id IS NOT NULL THEN 'resolved-version'
        WHEN candidate.from_ref_type = 'record' AND candidate.from_record_logical_id IS NOT NULL THEN 'resolved-logical-only'
        ELSE 'unresolved'
      END,
      'reason', CASE
        WHEN candidate.from_ref_type = 'version' AND candidate.from_version_record_id IS NOT NULL THEN 'version-reference-matched'
        WHEN candidate.from_ref_type = 'record' AND candidate.from_record_logical_id IS NOT NULL THEN 'record-reference-matched'
        WHEN candidate.from_ref_type = 'version' THEN 'version-reference-not-found'
        WHEN candidate.from_ref_type = 'record' THEN 'record-reference-not-found'
        ELSE 'unsupported-reference-type'
      END
    ),
    'to', jsonb_build_object(
      'reference', jsonb_build_object('type', candidate.to_ref_type, 'id', candidate.to_ref_id),
      'resolution', CASE
        WHEN candidate.to_ref_type = 'version' AND candidate.to_version_record_id IS NOT NULL THEN 'resolved-version'
        WHEN candidate.to_ref_type = 'record' AND candidate.to_record_logical_id IS NOT NULL THEN 'resolved-logical-only'
        ELSE 'unresolved'
      END,
      'reason', CASE
        WHEN candidate.to_ref_type = 'version' AND candidate.to_version_record_id IS NOT NULL THEN 'version-reference-matched'
        WHEN candidate.to_ref_type = 'record' AND candidate.to_record_logical_id IS NOT NULL THEN 'record-reference-matched'
        WHEN candidate.to_ref_type = 'version' THEN 'version-reference-not-found'
        WHEN candidate.to_ref_type = 'record' THEN 'record-reference-not-found'
        ELSE 'unsupported-reference-type'
      END
    )
  )
FROM candidates AS candidate
WHERE relationship.relationship_id = candidate.relationship_id;