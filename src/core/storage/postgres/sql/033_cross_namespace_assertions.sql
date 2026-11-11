-- Phase 4 cross-namespace assertion creation (P4-04). Additive and replay-safe:
-- existing same-namespace assertions are unaffected. `021_relationship_assertions.sql`
-- remains immutable; this migration only relaxes its same-namespace CHECK to permit
-- an explicitly marked cross-namespace assertion while preserving every other
-- exact-reference and identifier invariant from 021.
ALTER TABLE relationship_assertions ADD COLUMN IF NOT EXISTS cross_namespace BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE relationship_assertions DROP CONSTRAINT IF EXISTS chk_relationship_assertions_same_namespace;
ALTER TABLE relationship_assertions ADD CONSTRAINT chk_relationship_assertions_same_namespace CHECK (
  (cross_namespace = false AND namespace = source_namespace AND namespace = target_namespace)
  OR (cross_namespace = true AND NOT (namespace = source_namespace AND namespace = target_namespace))
);

CREATE INDEX IF NOT EXISTS idx_relationship_assertions_cross_namespace ON relationship_assertions(cross_namespace) WHERE cross_namespace = true;
