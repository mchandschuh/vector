-- Defaults are selected by the requested relationship category, not merely namespace.
ALTER TABLE active_relationship_definitions
  ADD COLUMN IF NOT EXISTS category TEXT;

UPDATE active_relationship_definitions
SET category = COALESCE(policy->>'category', 'logical')
WHERE category IS NULL;

ALTER TABLE active_relationship_definitions
  ALTER COLUMN category SET NOT NULL;

DROP INDEX IF EXISTS uq_active_relationship_definitions_default;
CREATE UNIQUE INDEX IF NOT EXISTS uq_active_relationship_definitions_default_category
  ON active_relationship_definitions(namespace, category) WHERE is_default;
CREATE INDEX IF NOT EXISTS idx_active_relationship_definitions_category_lookup
  ON active_relationship_definitions(namespace, predicate, category, is_default);