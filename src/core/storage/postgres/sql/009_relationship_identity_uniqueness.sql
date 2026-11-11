-- vdb Database Schema - Migration 009
-- Make user-visible relationship identity atomic under concurrent writers.
-- Older releases permitted duplicates, so retain the earliest durable edge before
-- installing the invariant.

WITH ranked AS (
  SELECT
    relationship_id,
    row_number() OVER (
      PARTITION BY namespace, category, relationship_type,
        from_ref_type, from_ref_id, to_ref_type, to_ref_id, system_managed
      ORDER BY created_at, relationship_id
    ) AS ordinal
  FROM relationships
)
DELETE FROM relationships
WHERE relationship_id IN (
  SELECT relationship_id FROM ranked WHERE ordinal > 1
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_relationships_identity
ON relationships (
  namespace,
  category,
  relationship_type,
  from_ref_type,
  from_ref_id,
  to_ref_type,
  to_ref_id,
  system_managed
);