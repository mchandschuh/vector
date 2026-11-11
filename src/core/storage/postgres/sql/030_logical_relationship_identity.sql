-- Stable conceptual relationship identity across immutable exact-endpoint versions.
ALTER TABLE relationships ADD COLUMN IF NOT EXISTS logical_relationship_id TEXT;
ALTER TABLE relationships ADD COLUMN IF NOT EXISTS predecessor_relationship_id TEXT;

-- Legacy physical rows each become the first version of their own logical relationship.
-- This never infers endpoints, policy, or a predecessor from current state.
UPDATE relationships SET logical_relationship_id = relationship_id WHERE logical_relationship_id IS NULL;

-- Direct SQL/legacy import callers still author physical rows. Assign their initial
-- conceptual identity deterministically; application writers supply generated IDs.
CREATE OR REPLACE FUNCTION default_logical_relationship_identity() RETURNS trigger AS $$
BEGIN
  IF NEW.logical_relationship_id IS NULL OR btrim(NEW.logical_relationship_id) = '' THEN
    NEW.logical_relationship_id := NEW.relationship_id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_default_logical_relationship_identity ON relationships;
CREATE TRIGGER trg_default_logical_relationship_identity
  BEFORE INSERT ON relationships FOR EACH ROW EXECUTE FUNCTION default_logical_relationship_identity();

ALTER TABLE relationships ALTER COLUMN logical_relationship_id SET NOT NULL;
ALTER TABLE relationships DROP CONSTRAINT IF EXISTS chk_relationships_logical_identity;
ALTER TABLE relationships ADD CONSTRAINT chk_relationships_logical_identity CHECK (
  btrim(logical_relationship_id) <> ''
  AND (predecessor_relationship_id IS NULL OR predecessor_relationship_id <> relationship_id)
);
ALTER TABLE relationships DROP CONSTRAINT IF EXISTS fk_relationships_predecessor_version;
ALTER TABLE relationships ADD CONSTRAINT fk_relationships_predecessor_version
  FOREIGN KEY (predecessor_relationship_id) REFERENCES relationships(relationship_id) ON DELETE RESTRICT;

-- A successor may only continue the same conceptual relationship inside its namespace.
CREATE OR REPLACE FUNCTION enforce_relationship_predecessor_lineage() RETURNS trigger AS $$
DECLARE predecessor relationships%ROWTYPE;
BEGIN
  IF NEW.predecessor_relationship_id IS NULL THEN RETURN NEW; END IF;
  SELECT * INTO predecessor FROM relationships WHERE relationship_id = NEW.predecessor_relationship_id;
  IF NOT FOUND OR predecessor.namespace <> NEW.namespace
     OR predecessor.logical_relationship_id <> NEW.logical_relationship_id THEN
    RAISE EXCEPTION 'RELATIONSHIP_PREDECESSOR_LINEAGE_INVALID';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_relationship_predecessor_lineage ON relationships;
CREATE TRIGGER trg_relationship_predecessor_lineage
  BEFORE INSERT OR UPDATE OF logical_relationship_id, predecessor_relationship_id, namespace ON relationships
  FOR EACH ROW EXECUTE FUNCTION enforce_relationship_predecessor_lineage();

-- The legacy index treats equal logical endpoints as duplicate even when captured
-- immutable endpoint versions differ. Replace it with an exact-version invariant.
DROP INDEX IF EXISTS uq_relationships_identity;
CREATE UNIQUE INDEX IF NOT EXISTS uq_relationships_exact_version_identity
  ON relationships(namespace, category, relationship_type, logical_relationship_id,
    COALESCE(from_record_id, from_ref_id), COALESCE(to_record_id, to_ref_id), system_managed);
CREATE INDEX IF NOT EXISTS idx_relationships_logical_versions
  ON relationships(namespace, logical_relationship_id, created_at, relationship_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_relationships_predecessor_version
  ON relationships(predecessor_relationship_id) WHERE predecessor_relationship_id IS NOT NULL;