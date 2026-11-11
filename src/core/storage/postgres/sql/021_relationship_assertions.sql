-- Phase 2 generic, append-only relationship assertions. This migration is
-- intentionally additive and replay-safe: it must run harmlessly at every CLI
-- startup after the Phase 1 inventory.
CREATE TABLE IF NOT EXISTS relationship_assertions (
  assertion_id TEXT PRIMARY KEY,
  namespace TEXT NOT NULL REFERENCES namespaces(name) ON DELETE RESTRICT,
  predicate TEXT NOT NULL,
  category TEXT NOT NULL,
  source_namespace TEXT NOT NULL,
  source_logical_id TEXT NOT NULL,
  source_record_id TEXT NOT NULL REFERENCES record_versions(record_id) ON DELETE RESTRICT,
  target_namespace TEXT NOT NULL,
  target_logical_id TEXT NOT NULL,
  target_record_id TEXT NOT NULL REFERENCES record_versions(record_id) ON DELETE RESTRICT,
  definition_logical_id TEXT NOT NULL,
  definition_record_id TEXT NOT NULL REFERENCES record_versions(record_id) ON DELETE RESTRICT,
  owner_module_id TEXT NOT NULL,
  owner_module_version TEXT NOT NULL,
  snapshot_namespace TEXT,
  snapshot_logical_id TEXT,
  snapshot_record_id TEXT REFERENCES record_versions(record_id) ON DELETE RESTRICT,
  reason TEXT,
  confidence NUMERIC,
  actor_kind TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ingestion_sequence BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE,
  CONSTRAINT chk_relationship_assertions_identifiers CHECK (
    btrim(assertion_id) <> '' AND btrim(namespace) <> '' AND btrim(predicate) <> ''
    AND btrim(source_namespace) <> '' AND btrim(source_logical_id) <> '' AND btrim(source_record_id) <> ''
    AND btrim(target_namespace) <> '' AND btrim(target_logical_id) <> '' AND btrim(target_record_id) <> ''
    AND btrim(definition_logical_id) <> '' AND btrim(definition_record_id) <> ''
    AND btrim(owner_module_id) <> '' AND btrim(owner_module_version) <> ''
    AND btrim(actor_kind) <> '' AND btrim(actor_id) <> ''
  ),
  CONSTRAINT chk_relationship_assertions_category CHECK (category IN ('logical', 'evidentiary')),
  CONSTRAINT chk_relationship_assertions_same_namespace CHECK (
    namespace = source_namespace AND namespace = target_namespace
  ),
  CONSTRAINT chk_relationship_assertions_confidence CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1)),
  CONSTRAINT chk_relationship_assertions_actor_kind CHECK (actor_kind IN ('human', 'agent', 'service')),
  CONSTRAINT chk_relationship_assertions_metadata_object CHECK (jsonb_typeof(metadata) = 'object'),
  CONSTRAINT chk_relationship_assertions_snapshot_complete CHECK (
    (snapshot_namespace IS NULL AND snapshot_logical_id IS NULL AND snapshot_record_id IS NULL)
    OR (snapshot_namespace IS NOT NULL AND snapshot_logical_id IS NOT NULL AND snapshot_record_id IS NOT NULL)
  ),
  CONSTRAINT chk_relationship_assertions_snapshot_namespace CHECK (
    snapshot_namespace IS NULL OR snapshot_namespace = namespace
  ),
  CONSTRAINT fk_relationship_assertions_source_logical FOREIGN KEY (source_namespace, source_logical_id)
    REFERENCES logical_records(namespace, logical_id) ON DELETE RESTRICT,
  CONSTRAINT fk_relationship_assertions_target_logical FOREIGN KEY (target_namespace, target_logical_id)
    REFERENCES logical_records(namespace, logical_id) ON DELETE RESTRICT,
  CONSTRAINT fk_relationship_assertions_definition_logical FOREIGN KEY (namespace, definition_logical_id)
    REFERENCES logical_records(namespace, logical_id) ON DELETE RESTRICT,
  CONSTRAINT fk_relationship_assertions_snapshot_logical FOREIGN KEY (snapshot_namespace, snapshot_logical_id)
    REFERENCES logical_records(namespace, logical_id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS assertion_evidence_refs (
  assertion_id TEXT NOT NULL REFERENCES relationship_assertions(assertion_id) ON DELETE CASCADE,
  ordinal INTEGER NOT NULL,
  evidence_namespace TEXT NOT NULL,
  evidence_logical_id TEXT NOT NULL,
  evidence_record_id TEXT NOT NULL REFERENCES record_versions(record_id) ON DELETE RESTRICT,
  role TEXT NOT NULL,
  PRIMARY KEY (assertion_id, ordinal),
  CONSTRAINT uq_assertion_evidence_refs_exact_role UNIQUE (assertion_id, evidence_namespace, evidence_logical_id, evidence_record_id, role),
  CONSTRAINT chk_assertion_evidence_refs_ordinal CHECK (ordinal >= 0),
  CONSTRAINT chk_assertion_evidence_refs_identifiers CHECK (
    btrim(evidence_namespace) <> '' AND btrim(evidence_logical_id) <> ''
    AND btrim(evidence_record_id) <> '' AND btrim(role) <> ''
  ),
  CONSTRAINT fk_assertion_evidence_refs_logical FOREIGN KEY (evidence_namespace, evidence_logical_id)
    REFERENCES logical_records(namespace, logical_id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_relationship_assertions_source_logical ON relationship_assertions(namespace, source_logical_id);
CREATE INDEX IF NOT EXISTS idx_relationship_assertions_source_exact ON relationship_assertions(namespace, source_logical_id, source_record_id);
CREATE INDEX IF NOT EXISTS idx_relationship_assertions_target_logical ON relationship_assertions(namespace, target_logical_id);
CREATE INDEX IF NOT EXISTS idx_relationship_assertions_target_exact ON relationship_assertions(namespace, target_logical_id, target_record_id);
CREATE INDEX IF NOT EXISTS idx_relationship_assertions_predicate_category ON relationship_assertions(namespace, predicate, category);
CREATE INDEX IF NOT EXISTS idx_relationship_assertions_snapshot_exact ON relationship_assertions(snapshot_namespace, snapshot_logical_id, snapshot_record_id) WHERE snapshot_record_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_relationship_assertions_definition_record ON relationship_assertions(namespace, definition_record_id);
CREATE INDEX IF NOT EXISTS idx_relationship_assertions_owner_module ON relationship_assertions(namespace, owner_module_id, owner_module_version);
CREATE INDEX IF NOT EXISTS idx_relationship_assertions_ingestion_sequence ON relationship_assertions(ingestion_sequence);
CREATE INDEX IF NOT EXISTS idx_assertion_evidence_refs_reverse_exact ON assertion_evidence_refs(evidence_namespace, evidence_logical_id, evidence_record_id);