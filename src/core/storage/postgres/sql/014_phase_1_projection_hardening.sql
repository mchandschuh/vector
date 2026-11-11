-- Final Phase 1 projection hardening. This migration is intentionally additive:
-- 010–013 may already have been replayed against an operator database. It preserves
-- uncertainty in legacy relationship provenance instead of deriving current facts.

UPDATE relationships
SET endpoint_resolution = 'unresolved-legacy'
WHERE endpoint_resolution IS NULL;

ALTER TABLE relationships
  ALTER COLUMN endpoint_resolution SET DEFAULT 'unresolved-legacy',
  ALTER COLUMN endpoint_resolution SET NOT NULL;

DO $$
DECLARE
  violation_count bigint;
BEGIN
  SELECT count(*) INTO violation_count
  FROM installed_modules
  WHERE module_id !~ '^[a-z][a-z0-9]*([.-][a-z0-9]+)*$'
     OR installation_logical_id !~ '^[a-z][a-zA-Z0-9]*([._-][a-zA-Z0-9]+)*$'
     OR btrim(module_version) = ''
     OR btrim(source_location) = ''
     OR btrim(canonical_source_location) = ''
     OR btrim(entrypoint) = ''
     OR api_version <> 1
     OR btrim(installed_by) = '';
  IF violation_count > 0 THEN
    RAISE EXCEPTION 'Cannot harden installed_modules: % rows violate stable projection invariants', violation_count;
  END IF;

  SELECT count(*) INTO violation_count
  FROM active_relationship_definitions
  WHERE definition_logical_id !~ '^[a-z][a-zA-Z0-9]*([._-][a-zA-Z0-9]+)*$'
     OR module_id !~ '^[a-z][a-z0-9]*([.-][a-z0-9]+)*$'
     OR btrim(module_version) = ''
     OR definition_version <= 0
     OR (predicate IS NOT NULL AND predicate !~ '^[a-z][a-zA-Z0-9]*([._-][a-zA-Z0-9]+)*$')
     OR ((is_default AND predicate IS NOT NULL) OR (NOT is_default AND predicate IS NULL))
     OR jsonb_typeof(policy) <> 'object';
  IF violation_count > 0 THEN
    RAISE EXCEPTION 'Cannot harden active_relationship_definitions: % rows violate projection invariants', violation_count;
  END IF;

  SELECT count(*) INTO violation_count
  FROM relationships
  WHERE endpoint_resolution NOT IN ('resolved', 'unresolved-legacy', 'historical')
     OR (definition_source IS NOT NULL AND definition_source NOT IN ('namespace-exact', 'namespace-default', 'core-default'))
     OR (from_logical_id IS NOT NULL AND from_logical_id !~ '^[a-z][a-zA-Z0-9]*([._-][a-zA-Z0-9]+)*$')
     OR (to_logical_id IS NOT NULL AND to_logical_id !~ '^[a-z][a-zA-Z0-9]*([._-][a-zA-Z0-9]+)*$')
     OR (definition_logical_id IS NOT NULL AND definition_logical_id !~ '^[a-z][a-zA-Z0-9]*([._-][a-zA-Z0-9]+)*$')
     OR (module_id IS NOT NULL AND module_id !~ '^[a-z][a-z0-9]*([.-][a-z0-9]+)*$')
     OR (endpoint_resolution <> 'unresolved-legacy' AND
         (from_logical_id IS NULL OR to_logical_id IS NULL OR
          from_record_id IS NULL OR to_record_id IS NULL OR
          definition_logical_id IS NULL OR definition_record_id IS NULL OR
          definition_source IS NULL OR module_id IS NULL));
  IF violation_count > 0 THEN
    RAISE EXCEPTION 'Cannot harden relationships: % rows violate provenance invariants', violation_count;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_installed_modules_module_id') THEN
    ALTER TABLE installed_modules ADD CONSTRAINT chk_installed_modules_module_id CHECK (module_id ~ '^[a-z][a-z0-9]*([.-][a-z0-9]+)*$');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_installed_modules_installation_logical_id') THEN
    ALTER TABLE installed_modules ADD CONSTRAINT chk_installed_modules_installation_logical_id CHECK (installation_logical_id ~ '^[a-z][a-zA-Z0-9]*([._-][a-zA-Z0-9]+)*$');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_installed_modules_module_version') THEN
    ALTER TABLE installed_modules ADD CONSTRAINT chk_installed_modules_module_version CHECK (btrim(module_version) <> '');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_installed_modules_source_location') THEN
    ALTER TABLE installed_modules ADD CONSTRAINT chk_installed_modules_source_location CHECK (btrim(source_location) <> '');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_installed_modules_canonical_source_location') THEN
    ALTER TABLE installed_modules ADD CONSTRAINT chk_installed_modules_canonical_source_location CHECK (btrim(canonical_source_location) <> '');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_installed_modules_entrypoint') THEN
    ALTER TABLE installed_modules ADD CONSTRAINT chk_installed_modules_entrypoint CHECK (btrim(entrypoint) <> '');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_installed_modules_api_version') THEN
    ALTER TABLE installed_modules ADD CONSTRAINT chk_installed_modules_api_version CHECK (api_version = 1);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_installed_modules_actor') THEN
    ALTER TABLE installed_modules ADD CONSTRAINT chk_installed_modules_actor CHECK (btrim(installed_by) <> '');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_installed_modules_record') THEN
    ALTER TABLE installed_modules ADD CONSTRAINT fk_installed_modules_record FOREIGN KEY (installation_record_id) REFERENCES record_versions(record_id) ON DELETE RESTRICT NOT VALID;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_active_relationship_definitions_logical_id') THEN
    ALTER TABLE active_relationship_definitions ADD CONSTRAINT chk_active_relationship_definitions_logical_id CHECK (definition_logical_id ~ '^[a-z][a-zA-Z0-9]*([._-][a-zA-Z0-9]+)*$');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_active_relationship_definitions_version') THEN
    ALTER TABLE active_relationship_definitions ADD CONSTRAINT chk_active_relationship_definitions_version CHECK (definition_version > 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_active_relationship_definitions_module_id') THEN
    ALTER TABLE active_relationship_definitions ADD CONSTRAINT chk_active_relationship_definitions_module_id CHECK (module_id ~ '^[a-z][a-z0-9]*([.-][a-z0-9]+)*$');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_active_relationship_definitions_module_version') THEN
    ALTER TABLE active_relationship_definitions ADD CONSTRAINT chk_active_relationship_definitions_module_version CHECK (btrim(module_version) <> '');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_active_relationship_definitions_predicate') THEN
    ALTER TABLE active_relationship_definitions ADD CONSTRAINT chk_active_relationship_definitions_predicate CHECK (predicate IS NULL OR predicate ~ '^[a-z][a-zA-Z0-9]*([._-][a-zA-Z0-9]+)*$');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_active_relationship_definitions_selector') THEN
    ALTER TABLE active_relationship_definitions ADD CONSTRAINT chk_active_relationship_definitions_selector CHECK ((is_default AND predicate IS NULL) OR (NOT is_default AND predicate IS NOT NULL));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_active_relationship_definitions_policy_object') THEN
    ALTER TABLE active_relationship_definitions ADD CONSTRAINT chk_active_relationship_definitions_policy_object CHECK (jsonb_typeof(policy) = 'object');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_active_relationship_definitions_record') THEN
    ALTER TABLE active_relationship_definitions ADD CONSTRAINT fk_active_relationship_definitions_record FOREIGN KEY (definition_record_id) REFERENCES record_versions(record_id) ON DELETE RESTRICT NOT VALID;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_relationships_endpoint_resolution') THEN
    ALTER TABLE relationships ADD CONSTRAINT chk_relationships_endpoint_resolution CHECK (endpoint_resolution IN ('resolved', 'unresolved-legacy', 'historical'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_relationships_definition_source') THEN
    ALTER TABLE relationships ADD CONSTRAINT chk_relationships_definition_source CHECK (definition_source IS NULL OR definition_source IN ('namespace-exact', 'namespace-default', 'core-default'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_relationships_provenance_identifiers') THEN
    ALTER TABLE relationships ADD CONSTRAINT chk_relationships_provenance_identifiers CHECK ((from_logical_id IS NULL OR from_logical_id ~ '^[a-z][a-zA-Z0-9]*([._-][a-zA-Z0-9]+)*$') AND (to_logical_id IS NULL OR to_logical_id ~ '^[a-z][a-zA-Z0-9]*([._-][a-zA-Z0-9]+)*$') AND (definition_logical_id IS NULL OR definition_logical_id ~ '^[a-z][a-zA-Z0-9]*([._-][a-zA-Z0-9]+)*$') AND (module_id IS NULL OR module_id ~ '^[a-z][a-z0-9]*([.-][a-z0-9]+)*$'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_relationships_resolved_provenance') THEN
    ALTER TABLE relationships ADD CONSTRAINT chk_relationships_resolved_provenance CHECK (endpoint_resolution = 'unresolved-legacy' OR (from_logical_id IS NOT NULL AND to_logical_id IS NOT NULL AND from_record_id IS NOT NULL AND to_record_id IS NOT NULL AND definition_logical_id IS NOT NULL AND definition_record_id IS NOT NULL AND definition_source IS NOT NULL AND module_id IS NOT NULL));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_relationships_definition_record') THEN
    ALTER TABLE relationships ADD CONSTRAINT fk_relationships_definition_record FOREIGN KEY (definition_record_id) REFERENCES record_versions(record_id) ON DELETE RESTRICT NOT VALID;
  END IF;
END $$;