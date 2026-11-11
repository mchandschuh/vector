-- Relationships are workspace-scoped just like logical records. Historical
-- edges created before this migration are conservatively attributed to the
-- legacy default namespace because their endpoint namespace was not stored.
ALTER TABLE relationships ADD COLUMN IF NOT EXISTS namespace TEXT;
UPDATE relationships SET namespace = 'default' WHERE namespace IS NULL;
ALTER TABLE relationships ALTER COLUMN namespace SET NOT NULL;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'relationships_namespace_fkey') THEN
    ALTER TABLE relationships
      ADD CONSTRAINT relationships_namespace_fkey
      FOREIGN KEY (namespace) REFERENCES namespaces(name) ON DELETE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_relationships_namespace_from ON relationships(namespace, from_ref_id);
CREATE INDEX IF NOT EXISTS idx_relationships_namespace_to ON relationships(namespace, to_ref_id);