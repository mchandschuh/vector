/**
 * Unit tests for PostgresStorageProvider
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Mock pg module
const mockPool = {
  query: vi.fn(),
  end: vi.fn(),
  connect: vi.fn()
};

const mockClient = {
  query: vi.fn(),
  release: vi.fn()
};

vi.mock('pg', () => ({
  default: {
    Pool: vi.fn(() => mockPool)
  }
}));

vi.mock('../../src/core/config/resolveConfig.js', () => ({
  getDatabaseUrl: vi.fn(() => 'postgresql://localhost:5432/testdb')
}));

import pg from 'pg';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.js';
import { JSONL_TRANSFER_MIGRATION_INVENTORY, POSTGRES_MIGRATION_INVENTORY } from '../../src/core/storage/postgres/migrationInventory.js';
import { VdbResolvedConfig } from '../../src/core/config/configTypes.js';

const { Pool } = pg as any;
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

describe('PostgresStorageProvider', () => {
  let provider: PostgresStorageProvider;
  const mockConfig: VdbResolvedConfig = {
    provider: 'postgresql',
    database: {
      host: 'localhost',
      port: 5432,
      database: 'testdb',
      user: 'testuser',
      password: 'testpass'
    },
    embedding: {
      provider: 'openrouter',
      model: 'text-embedding-3-small',
      apiKey: 'test-key',
      dimensions: 1536
    },
    logging: {
      level: 'info',
      format: 'text'
    }
  };

  beforeEach(() => {
    vi.clearAllMocks();
    (Pool as any).mockImplementation(() => mockPool);
  });

  it('seeds only the self-hosting schema while catalog-backed init owns other bootstrap schemas', () => {
    const migration = readFileSync(join(ROOT, 'src', 'core', 'storage', 'postgres', 'sql', '003_builtin_meta_schemas.sql'), 'utf-8');
    expect(migration).toContain("logical_id = 'schema_schema' AND latest_version = 1");
    expect(migration).not.toContain("logical_id = 'schema_decision'");
    expect(migration).not.toContain("logical_id = 'schema_namespace'");
  });

  it('orders the additive Phase 1 hardening migration after its 010–013 baseline', () => {
    const hardening = readFileSync(join(ROOT, 'src', 'core', 'storage', 'postgres', 'sql', '014_phase_1_projection_hardening.sql'), 'utf-8');
    expect(POSTGRES_MIGRATION_INVENTORY.slice(9, 16)).toEqual([
      '010_module_installation_projection.sql',
      '011_active_relationship_definitions.sql',
      '012_relationship_policy_provenance.sql',
      '013_installed_module_logical_identity.sql',
      '014_phase_1_projection_hardening.sql',
      '015_legacy_relationship_backfill.sql',
      '016_schema_revalidation_reports.sql',
    ]);
    expect(hardening).toContain("UPDATE relationships\nSET endpoint_resolution = 'unresolved-legacy'");
    expect(hardening).toContain('fk_active_relationship_definitions_record');
    expect(hardening).toContain('chk_relationships_resolved_provenance');
  });

  it('serializes replay-safe migrations across concurrent CLI processes', () => {
    const provider = readFileSync(join(ROOT, 'src', 'core', 'storage', 'postgres', 'PostgresStorageProvider.ts'), 'utf-8');
    expect(provider).toContain("pg_advisory_lock(hashtext('vector:migrations'))");
    expect(provider).toContain("pg_advisory_unlock(hashtext('vector:migrations'))");
    expect(provider).toContain("migration === '009_relationship_identity_uniqueness.sql' && hasLogicalRelationshipIdentity");
    expect(provider).toContain("column_name = 'logical_relationship_id'");
    expect(provider).toContain("logical_id = 'schema_schema' AND version = 1");
    expect(provider).toContain("migration === '003_builtin_meta_schemas.sql' && hasBootstrapSchemaVersion");
  });

  it('appends generic assertion and plan-idempotency migrations after the immutable Phase 1 inventory', () => {
    expect(POSTGRES_MIGRATION_INVENTORY.slice(19, 22)).toEqual([
      '020_module_source_revision_fingerprint_hash.sql',
      '021_relationship_assertions.sql',
      '022_mutation_plan_idempotency.sql',
    ]);
    const migration = readFileSync(join(ROOT, 'src', 'core', 'storage', 'postgres', 'sql', '021_relationship_assertions.sql'), 'utf-8');
    expect(migration).toContain('CREATE TABLE IF NOT EXISTS relationship_assertions');
    expect(migration).toContain('CREATE TABLE IF NOT EXISTS assertion_evidence_refs');
    expect(migration).toContain('idx_assertion_evidence_refs_reverse_exact');
    const idempotency = readFileSync(join(ROOT, 'src', 'core', 'storage', 'postgres', 'sql', '022_mutation_plan_idempotency.sql'), 'utf-8');
    expect(idempotency).toContain('CREATE TABLE IF NOT EXISTS mutation_idempotency_keys');
    expect(idempotency).toContain('PRIMARY KEY (namespace, source_authority, idempotency_key)');
  });

  it('appends temporal storage and generic Workflow target/projection persistence through the shared inventory', () => {
    expect(POSTGRES_MIGRATION_INVENTORY.slice(-28)).toEqual(['029_temporal_backfill_repair_queue.sql', '030_logical_relationship_identity.sql', '031_temporal_read_model_projection.sql', '032_namespace_temporal_force_purge.sql', '033_cross_namespace_assertions.sql', '034_embedding_queue.sql', '035_derived_retrieval_documents.sql', '036_embedding_migration_retention.sql', '037_workflow_target_registration.sql', '038_workflow_readiness_projection.sql', '039_workflow_attempt_leases.sql', '040_workflow_context_bundles.sql', '041_workflow_candidates.sql', '042_workflow_profile_declarations.sql', '043_workflow_worker_registrations.sql', '044_workflow_capability_claims.sql', '045_workflow_waits.sql', '046_workflow_runner_sessions.sql', '047_workflow_condition_notifications.sql', '048_workflow_target_execution_requirements.sql', '049_workflow_profile_agent_settings.sql', '050_graph_change_journal.sql', '051_agent_work_definition_activation.sql', '052_agent_work_discovery_batch_receipts.sql', '053_agent_work_final_output_receipts.sql', '054_agent_work_materialization_receipts.sql', '055_vector_operations.sql', '056_workflow_queue_without_repository_scope.sql']);
    expect(JSONL_TRANSFER_MIGRATION_INVENTORY).toEqual(POSTGRES_MIGRATION_INVENTORY);
    const operations = readFileSync(join(ROOT, 'src', 'core', 'storage', 'postgres', 'sql', '055_vector_operations.sql'), 'utf-8');
    expect(operations).toContain('CREATE TABLE IF NOT EXISTS vector_operations');
    expect(operations).toContain('uq_vector_operations_idempotency');
    expect(operations).toContain("status IN ('queued', 'running', 'completed', 'failed', 'cancelled')");
    const primitives = readFileSync(join(ROOT, 'src', 'core', 'storage', 'postgres', 'sql', '023_temporal_primitives.sql'), 'utf-8');
    const logicalIdentity = readFileSync(join(ROOT, 'src', 'core', 'storage', 'postgres', 'sql', '030_logical_relationship_identity.sql'), 'utf-8');
    expect(logicalIdentity).toContain('UPDATE relationships SET logical_relationship_id = relationship_id');
    expect(logicalIdentity).toContain('FOREIGN KEY (predecessor_relationship_id)');
    expect(logicalIdentity).toContain('RELATIONSHIP_PREDECESSOR_LINEAGE_INVALID');
    const segments = readFileSync(join(ROOT, 'src', 'core', 'storage', 'postgres', 'sql', '024_temporal_segments.sql'), 'utf-8');
    const indexes = readFileSync(join(ROOT, 'src', 'core', 'storage', 'postgres', 'sql', '025_temporal_history_indexes.sql'), 'utf-8');
    const projection = readFileSync(join(ROOT, 'src', 'core', 'storage', 'postgres', 'sql', '026_temporal_projection.sql'), 'utf-8');
    const transfer = readFileSync(join(ROOT, 'src', 'core', 'storage', 'postgres', 'sql', '027_temporal_jsonl_transfer.sql'), 'utf-8');
    const triggerRepair = readFileSync(join(ROOT, 'src', 'core', 'storage', 'postgres', 'sql', '028_temporal_trigger_repair.sql'), 'utf-8');
    const repairs = readFileSync(join(ROOT, 'src', 'core', 'storage', 'postgres', 'sql', '029_temporal_backfill_repair_queue.sql'), 'utf-8');
    const readModel = readFileSync(join(ROOT, 'src', 'core', 'storage', 'postgres', 'sql', '031_temporal_read_model_projection.sql'), 'utf-8');
    const forcePurge = readFileSync(join(ROOT, 'src', 'core', 'storage', 'postgres', 'sql', '032_namespace_temporal_force_purge.sql'), 'utf-8');
    expect(primitives).toContain('record_version_temporal_revisions');
    expect(segments).toContain('temporal_relationship_segments');
    expect(segments).toContain('relationship_lifecycle_events');
    expect(transfer).toContain('temporal JSONL compatibility');
    expect(triggerRepair).toContain("TG_TABLE_NAME = 'temporal_relationship_revisions'");
    expect(repairs).toContain('temporal_backfill_repairs');
    expect(indexes).toContain('idx_temporal_revisions_cut');
    expect(projection).toContain('projection_watermarks');
    expect(readModel).toContain('temporal_relationship_projection_rows');
    expect(forcePurge).toContain('vector.allow_temporal_purge');
    const retention = readFileSync(join(ROOT, 'src', 'core', 'storage', 'postgres', 'sql', '036_embedding_migration_retention.sql'), 'utf-8');
    expect(retention).toContain('prior_embedding vector(1536)');
    expect(retention).toContain('idx_record_versions_prior_embedding_hnsw');
    const workflowTargets = readFileSync(join(ROOT, 'src', 'core', 'storage', 'postgres', 'sql', '037_workflow_target_registration.sql'), 'utf-8');
    expect(workflowTargets).toContain('CREATE TABLE IF NOT EXISTS workflow_target_registrations');
    expect(workflowTargets).toContain('target_version INTEGER NOT NULL CHECK (target_version > 0)');
    expect(workflowTargets).not.toContain('sdlc');
    const profileSettings = readFileSync(join(ROOT, 'src', 'core', 'storage', 'postgres', 'sql', '049_workflow_profile_agent_settings.sql'), 'utf-8');
    expect(profileSettings).toContain('RENAME COLUMN model_constraints TO agent_settings');
    expect(profileSettings).toContain('chk_workflow_profile_agent_settings_valid');
    expect(profileSettings).toContain("jsonb_typeof(settings->'systemPrompt') IS DISTINCT FROM 'string'");
    expect(profileSettings).toContain("jsonb_typeof(settings->'modelChain') IS DISTINCT FROM 'array'");
    expect(profileSettings).not.toContain('modules/sdlc');
    const workflowAttempts = readFileSync(join(ROOT, 'src', 'core', 'storage', 'postgres', 'sql', '039_workflow_attempt_leases.sql'), 'utf-8');
    expect(workflowAttempts).toContain('CREATE TABLE IF NOT EXISTS workflow_attempts');
    expect(workflowAttempts).toContain('CREATE TABLE IF NOT EXISTS workflow_leases');
    expect(workflowAttempts).not.toContain('sdlc');
    const workflowContexts = readFileSync(join(ROOT, 'src', 'core', 'storage', 'postgres', 'sql', '040_workflow_context_bundles.sql'), 'utf-8');
    expect(workflowContexts).toContain('CREATE TABLE IF NOT EXISTS workflow_context_bundles');
    expect(workflowContexts).not.toContain('sdlc');
    for (const workflowMigration of [workflowTargets, workflowAttempts, workflowContexts, readFileSync(join(ROOT, 'src', 'core', 'storage', 'postgres', 'sql', '038_workflow_readiness_projection.sql'), 'utf-8')]) {
      expect(workflowMigration).not.toContain('repository_');
      expect(workflowMigration).not.toContain('write_scope');
    }
    const withoutRepositoryScope = readFileSync(join(ROOT, 'src', 'core', 'storage', 'postgres', 'sql', '056_workflow_queue_without_repository_scope.sql'), 'utf-8');
    expect(withoutRepositoryScope).toContain('DROP INDEX IF EXISTS uq_workflow_queue_active_write_scope');
    expect(withoutRepositoryScope).toContain('DROP INDEX IF EXISTS uq_workflow_attempt_active_write_scope');
    expect(withoutRepositoryScope).toContain('DROP CONSTRAINT IF EXISTS chk_workflow_target_registration_single_namespace');
    for (const table of ['workflow_target_registrations', 'workflow_queue', 'workflow_attempts', 'workflow_context_bundles']) expect(withoutRepositoryScope).toContain(`ALTER TABLE ${table}\n  DROP COLUMN IF EXISTS repository_namespace`);
    expect(withoutRepositoryScope).not.toMatch(/^\s*(CREATE|INSERT|UPDATE)\b/im);
    expect(readFileSync(join(ROOT, 'src', 'core', 'storage', 'postgres', 'sql', '041_workflow_candidates.sql'), 'utf-8')).toContain('CREATE TABLE IF NOT EXISTS workflow_candidates');
  });

  it('registers generic AgentWork activation and cursor persistence through the shared inventory', () => {
    const activation = readFileSync(join(ROOT, 'src', 'core', 'storage', 'postgres', 'sql', '051_agent_work_definition_activation.sql'), 'utf-8');
    expect(activation).toContain('CREATE TABLE IF NOT EXISTS agent_work_definition_activations');
    expect(activation).toContain('CREATE TABLE IF NOT EXISTS agent_work_definition_cursors');
    expect(activation).toContain('committed_high_water_mark BIGINT');
    expect(activation).not.toContain('sdlc');
    const receipts = readFileSync(join(ROOT, 'src', 'core', 'storage', 'postgres', 'sql', '052_agent_work_discovery_batch_receipts.sql'), 'utf-8');
    expect(receipts).toContain('CREATE TABLE IF NOT EXISTS agent_work_discovery_batch_receipts');
    expect(receipts).not.toContain('workflow_queue');
    const finalOutput = readFileSync(join(ROOT, 'src', 'core', 'storage', 'postgres', 'sql', '053_agent_work_final_output_receipts.sql'), 'utf-8');
    expect(finalOutput).toContain('CREATE TABLE IF NOT EXISTS agent_work_final_output_receipts');
    expect(finalOutput).not.toContain('logical_records');
    const materialization = readFileSync(join(ROOT, 'src', 'core', 'storage', 'postgres', 'sql', '054_agent_work_materialization_receipts.sql'), 'utf-8');
    expect(materialization).toContain('CREATE TABLE IF NOT EXISTS agent_work_materialization_receipts');
    expect(materialization).not.toContain('logical_records');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('constructor', () => {
    it('should create a pool with correct configuration', () => {
      provider = new PostgresStorageProvider(mockConfig);
      
      expect(Pool).toHaveBeenCalledWith({
        connectionString: 'postgresql://localhost:5432/testdb',
        max: 10,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 5000,
      });
    });
  });

  describe('query', () => {
    it('should execute query and return rows', async () => {
      const mockRows = [{ id: 1, name: 'test' }];
      mockPool.query.mockResolvedValue({ rows: mockRows });
      
      provider = new PostgresStorageProvider(mockConfig);
      const result = await provider.query('SELECT * FROM test');
      
      expect(mockPool.query).toHaveBeenCalledWith('SELECT * FROM test', undefined);
      expect(result).toEqual(mockRows);
    });

    it('should execute query with params', async () => {
      const mockRows = [{ id: 1 }];
      mockPool.query.mockResolvedValue({ rows: mockRows });
      
      provider = new PostgresStorageProvider(mockConfig);
      const result = await provider.query('SELECT * FROM test WHERE id = $1', [1]);
      
      expect(mockPool.query).toHaveBeenCalledWith('SELECT * FROM test WHERE id = $1', [1]);
      expect(result).toEqual(mockRows);
    });
  });

  describe('execute', () => {
    it('should execute statement and return row count', async () => {
      mockPool.query.mockResolvedValue({ rowCount: 5 });
      
      provider = new PostgresStorageProvider(mockConfig);
      const result = await provider.execute('DELETE FROM test');
      
      expect(mockPool.query).toHaveBeenCalledWith('DELETE FROM test', undefined);
      expect(result).toBe(5);
    });

    it('should return 0 when rowCount is undefined', async () => {
      mockPool.query.mockResolvedValue({ rowCount: undefined });
      
      provider = new PostgresStorageProvider(mockConfig);
      const result = await provider.execute('DELETE FROM test');
      
      expect(result).toBe(0);
    });
  });

  describe('withTransaction', () => {
    it('should execute function within a transaction', async () => {
      mockPool.connect.mockResolvedValue(mockClient);
      mockClient.query
        .mockResolvedValueOnce({}) // BEGIN
        .mockResolvedValueOnce({ rows: [{ id: 1 }] }) // SELECT
        .mockResolvedValueOnce({ rowCount: 1 }) // INSERT
        .mockResolvedValueOnce({}); // COMMIT
      
      provider = new PostgresStorageProvider(mockConfig);
      
      const result = await provider.withTransaction(async (tx) => {
        const rows = await tx.query<{ id: number }>('SELECT id FROM test');
        await tx.execute('INSERT INTO test VALUES (1)');
        return rows;
      });
      
      expect(result).toEqual([{ id: 1 }]);
      expect(mockClient.query).toHaveBeenCalledTimes(4);
      expect(mockClient.query).toHaveBeenNthCalledWith(1, 'BEGIN');
      expect(mockClient.query).toHaveBeenNthCalledWith(4, 'COMMIT');
      expect(mockClient.release).toHaveBeenCalled();
    });

    it('should rollback on error', async () => {
      mockPool.connect.mockResolvedValue(mockClient);
      mockClient.query
        .mockResolvedValueOnce({}) // BEGIN
        .mockRejectedValueOnce(new Error('Query failed')); // ROLLBACK
      
      provider = new PostgresStorageProvider(mockConfig);
      
      await expect(
        provider.withTransaction(async () => {
          throw new Error('Query failed');
        })
      ).rejects.toThrow('Query failed');
      
      expect(mockClient.query).toHaveBeenCalledWith('ROLLBACK');
      expect(mockClient.release).toHaveBeenCalled();
    });

    it('should always release client even if commit fails', async () => {
      mockPool.connect.mockResolvedValue(mockClient);
      mockClient.query
        .mockResolvedValueOnce({}) // BEGIN
        .mockResolvedValueOnce({ rows: [{ id: 1 }] }) // SELECT
        .mockRejectedValueOnce(new Error('Commit failed')); // COMMIT throws
      
      provider = new PostgresStorageProvider(mockConfig);
      
      await expect(
        provider.withTransaction(async (tx) => {
          await tx.query<{ id: number }>('SELECT id FROM test');
          throw new Error('Commit failed');
        })
      ).rejects.toThrow('Commit failed');
      
      expect(mockClient.query).toHaveBeenCalledWith('ROLLBACK');
      expect(mockClient.release).toHaveBeenCalled();
    });
  });

  describe('close', () => {
    it('should close the pool', async () => {
      mockPool.end.mockResolvedValue(undefined);
      
      provider = new PostgresStorageProvider(mockConfig);
      await provider.close();
      
      expect(mockPool.end).toHaveBeenCalled();
    });
  });

  describe('healthCheck', () => {
    it('should return health report with all checks passing', async () => {
      mockPool.query
        .mockResolvedValueOnce({ rows: [{ extname: 'vector' }, { extname: 'age' }] })
        .mockResolvedValueOnce({
          rows: [
            { table_name: 'namespaces' },
            { table_name: 'logical_records' },
            { table_name: 'record_versions' },
            { table_name: 'relationships' }
          ]
        })
        .mockResolvedValueOnce({ rows: [{ table_name: 'installed_modules' }, { table_name: 'active_relationship_definitions' }] })
        .mockResolvedValueOnce({ rows: [{ table_name: 'relationship_assertions' }, { table_name: 'assertion_evidence_refs' }] })
        .mockResolvedValueOnce({ rows: [{ table_name: 'record_version_temporal_revisions' }, { table_name: 'temporal_relationship_segments' }, { table_name: 'temporal_relationship_revisions' }, { table_name: 'relationship_lifecycle_events' }, { table_name: 'projection_work' }, { table_name: 'projection_watermarks' }, { table_name: 'temporal_relationship_projection_rows' }, { table_name: 'temporal_backfill_repairs' }] })
        .mockResolvedValueOnce({ rows: [{ max_canonical_source_sequence: 7, pending_work: 2, failed_work: 0, lagging_watermarks: 1, failed_watermarks: 0, open_backfill_repairs: 3 }] })
        .mockResolvedValueOnce({ rows: [{ indexname: 'uq_installed_modules_logical_id' }, { indexname: 'idx_installed_modules_status_module' }, { indexname: 'idx_installed_modules_runtime_identity' }, { indexname: 'uq_active_relationship_definitions_predicate' }, { indexname: 'uq_active_relationship_definitions_default_category' }, { indexname: 'idx_active_relationship_definitions_category_lookup' }, { indexname: 'idx_relationship_assertions_source_exact' }, { indexname: 'idx_relationship_assertions_target_exact' }, { indexname: 'idx_relationship_assertions_definition_record' }, { indexname: 'idx_relationship_assertions_ingestion_sequence' }, { indexname: 'idx_assertion_evidence_refs_reverse_exact' }] });
      
      provider = new PostgresStorageProvider(mockConfig);
      const report = await provider.healthCheck();
      
      expect(report.ok).toBe(true);
      expect(report.extensions.vector).toBe(true);
      expect(report.extensions.age).toBe(true);
      expect(report.tables.namespaces).toBe(true);
      expect(report.tables.logical_records).toBe(true);
      expect(report.tables.record_versions).toBe(true);
      expect(report.tables.relationships).toBe(true);
      expect(report.moduleInfrastructure).toEqual({ installedModulesTable: true, activeRelationshipDefinitionsTable: true, indexes: { installedModulesLogicalId: true, installedModulesStatusModule: true, installedModulesRuntimeIdentityActive: true, activeDefinitionsPredicate: true, activeDefinitionsDefault: true, activeDefinitionsLookup: true } });
      expect(report.assertionInfrastructure).toEqual({ relationshipAssertionsTable: true, assertionEvidenceRefsTable: true, indexes: { assertionsSourceExact: true, assertionsTargetExact: true, assertionsDefinitionRecord: true, assertionsIngestionSequence: true, evidenceReverseExact: true } });
      expect(report.temporalInfrastructure.tables).toEqual({ recordTemporalRevisions: true, segments: true, revisions: true, events: true, projectionWork: true, projectionWatermarks: true, projectionRows: true, backfillRepairs: true });
      expect(report.temporalOperational).toEqual({
        projection: {
          maxCanonicalSourceSequence: 7,
          pendingWork: 2,
          failedWork: 0,
          laggingWatermarks: 1,
          failedWatermarks: 0,
        },
        repairs: {
          openBackfillRepairs: 3,
        },
      });
      expect(report.database).toBe('testdb');
    });

    it('should return health report with failures when extensions missing', async () => {
      mockPool.query
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [] });
      
      provider = new PostgresStorageProvider(mockConfig);
      const report = await provider.healthCheck();
      
      expect(report.ok).toBe(false);
      expect(report.extensions.vector).toBe(false);
      expect(report.extensions.age).toBe(false);
    });

    it('reports missing module projection tables and indexes without a connection error', async () => {
      mockPool.query
        .mockResolvedValueOnce({ rows: [{ extname: 'vector' }, { extname: 'age' }] })
        .mockResolvedValueOnce({ rows: [{ table_name: 'namespaces' }, { table_name: 'logical_records' }, { table_name: 'record_versions' }, { table_name: 'relationships' }] })
        .mockResolvedValueOnce({ rows: [{ table_name: 'installed_modules' }] })
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [{ indexname: 'uq_installed_modules_logical_id' }] });

      provider = new PostgresStorageProvider(mockConfig);
      const report = await provider.healthCheck();

      expect(report).toMatchObject({ ok: false, moduleInfrastructure: { installedModulesTable: true, activeRelationshipDefinitionsTable: false, indexes: { installedModulesLogicalId: true, activeDefinitionsDefault: false } }, assertionInfrastructure: { relationshipAssertionsTable: false, assertionEvidenceRefsTable: false } });
      expect(report.error).toBeUndefined();
    });

    it('should return error message on exception', async () => {
      mockPool.query.mockRejectedValue(new Error('Connection failed'));
      
      provider = new PostgresStorageProvider(mockConfig);
      const report = await provider.healthCheck();
      
      expect(report.error).toBe('Connection failed');
    });
  });

  describe('getPool', () => {
    it('should return the underlying pool', () => {
      provider = new PostgresStorageProvider(mockConfig);
      
      expect(provider.getPool()).toBe(mockPool);
    });
  });
});