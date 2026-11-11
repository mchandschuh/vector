/**
 * Integration tests for PostgresStorageProvider
 * 
 * These tests require a running PostgreSQL instance.
 * Set SKIP_INTEGRATION_TESTS=1 to skip these tests.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.js';
import { VdbResolvedConfig } from '../../src/core/config/configTypes.js';
import { RecordService } from '../../src/core/storage/RecordService.js';
import { RelationshipService } from '../../src/core/storage/RelationshipService.js';
import { PostgresRelationshipAssertionRepository } from '../../src/core/assertions/PostgresRelationshipAssertionRepository.js';
import { PostgresMutationPlanIdempotencyRepository } from '../../src/core/mutations/PostgresMutationPlanIdempotencyRepository.js';

// Skip integration tests if SKIP_INTEGRATION_TESTS is set
const skipIntegration = process.env.SKIP_INTEGRATION_TESTS === '1';

(skipIntegration ? describe.skip : describe)('PostgresStorageProvider Integration', () => {
  let provider: PostgresStorageProvider;
  
  const testConfig: VdbResolvedConfig = {
    provider: 'postgresql',
    database: {
      host: process.env.VDB_DB_HOST || 'localhost',
      port: parseInt(process.env.VDB_DB_PORT || '5432', 10),
      database: process.env.VDB_DB_NAME || 'vdb_test',
      user: process.env.VDB_DB_USER || 'postgres',
      password: process.env.VDB_DB_PASSWORD || '',
      ssl: process.env.VDB_DB_SSL === 'true'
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
    },
    resolvedAt: new Date()
  };

  beforeAll(async () => {
    // Create provider and run migrations
    provider = new PostgresStorageProvider(testConfig);
    try {
      await provider.migrate();
    } catch (error) {
      // If migrations fail, database might not exist yet
      console.log('Migration note:', error instanceof Error ? error.message : String(error));
    }
  });

  afterAll(async () => {
    if (provider) {
      await provider.close();
    }
  });

  beforeEach(async () => {
    // Clean up test data before each test
    try {
      await provider.execute('DELETE FROM projection_work');
      await provider.execute('DELETE FROM projection_watermarks');
      await provider.execute('DELETE FROM relationship_lifecycle_events');
      await provider.execute('DELETE FROM temporal_relationship_revisions');
      await provider.execute('DELETE FROM temporal_relationship_segments');
      await provider.execute('DELETE FROM record_version_temporal_revisions');
      await provider.execute('DELETE FROM assertion_evidence_refs');
      await provider.execute('DELETE FROM relationship_assertions');
      await provider.execute('DELETE FROM mutation_idempotency_keys');
      await provider.execute('DELETE FROM relationships');
      await provider.execute('DELETE FROM active_relationship_definitions');
      await provider.execute('DELETE FROM installed_modules');
      await provider.execute('DELETE FROM record_versions');
      await provider.execute('DELETE FROM logical_records');
      // The core-owned default namespace supplies fallback schemas and is never
      // a disposable fixture. Keep it intact so this shared integration suite
      // cannot invalidate later fresh-process operator audits.
      await provider.execute("DELETE FROM namespaces WHERE name <> 'default'");
      await expect(provider.query<{ name: string }>("SELECT name FROM namespaces WHERE name = 'default'"))
        .resolves.toEqual([{ name: 'default' }]);
    } catch (error) {
      // Tables might not exist yet
      console.log('Cleanup note:', error instanceof Error ? error.message : String(error));
    }
  });

  describe('Phase 2 assertion migration', () => {
    it('replays 021/022 and retains the generic assertion/idempotency catalog posture', async () => {
      await expect(provider.migrate()).resolves.toBeUndefined();
      await expect(provider.migrate()).resolves.toBeUndefined();

      const tables = await provider.query<{ table_name: string }>(`
        SELECT table_name FROM information_schema.tables
        WHERE table_schema = 'public'
          AND table_name IN ('relationship_assertions', 'assertion_evidence_refs', 'mutation_idempotency_keys')
        ORDER BY table_name
      `);
      expect(tables.map(({ table_name }) => table_name)).toEqual(['assertion_evidence_refs', 'mutation_idempotency_keys', 'relationship_assertions']);

      const indexes = await provider.query<{ indexname: string }>(`
        SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND indexname IN (
          'idx_relationship_assertions_source_exact', 'idx_relationship_assertions_target_exact',
          'idx_relationship_assertions_predicate_category', 'idx_relationship_assertions_snapshot_exact',
          'idx_relationship_assertions_definition_record', 'idx_relationship_assertions_owner_module',
          'idx_relationship_assertions_ingestion_sequence', 'idx_assertion_evidence_refs_reverse_exact'
        ) ORDER BY indexname
      `);
      expect(indexes).toHaveLength(8);

      const constraints = await provider.query<{ conname: string }>(`
        SELECT conname FROM pg_constraint WHERE conrelid = 'relationship_assertions'::regclass
          AND conname IN ('chk_relationship_assertions_category', 'chk_relationship_assertions_same_namespace',
            'chk_relationship_assertions_snapshot_complete', 'chk_relationship_assertions_metadata_object')
      `);
      expect(constraints).toHaveLength(4);

      const idempotencyConstraints = await provider.query<{ conname: string }>(`
        SELECT conname FROM pg_constraint WHERE conrelid = 'mutation_idempotency_keys'::regclass
          AND conname IN ('mutation_idempotency_keys_pkey', 'chk_mutation_idempotency_keys_receipt_object')
      `);
      expect(idempotencyConstraints).toHaveLength(2);
    });

    it('rolls back a faulted compound assertion graph including its idempotency receipt', async () => {
      const unique = Date.now().toString();
      const namespace = `plan-rollback-${unique}`;
      const candidateIds = {
        source: `rec_plan_source_${unique}`, target: `rec_plan_target_${unique}`, evidence: `rec_plan_evidence_${unique}`,
        definition: `rec_plan_definition_${unique}`, assertion: `assert_plan_rollback_${unique}`,
      };
      const recordIds = [candidateIds.source, candidateIds.target, candidateIds.evidence, candidateIds.definition];
      const records = new RecordService(
        provider,
        {
          generateLogicalId: () => 'unused',
          generateRecordId: () => recordIds.shift()!,
          generateRelationshipId: () => 'unused',
        } as never,
        { now: () => '2026-08-03T00:00:00.000Z' },
      );
      const relationships = new RelationshipService(
        provider,
        {
          generateRelationshipId: () => `rel_plan_rollback_${unique}`,
          generateLogicalRelationshipId: () => `log_rel_plan_rollback_${unique}`,
        } as never,
        { now: () => '2026-08-03T00:00:00.000Z' },
      );
      const assertions = new PostgresRelationshipAssertionRepository(provider);
      const idempotency = new PostgresMutationPlanIdempotencyRepository();

      await expect(provider.withTransaction(async (tx) => {
        await tx.execute('INSERT INTO namespaces (name) VALUES ($1)', [namespace]);
        const create = (logicalId: string, recordId: string, logicalType = 'artifact', payload?: Record<string, unknown>) => records.createInTransaction(tx, {
          namespace, logicalId, logicalType, content: logicalId, ...(payload ? { payload } : {}),
        }, namespace, logicalType, false, {
          now: '2026-08-03T00:00:00.000Z', validation: { resolution: 'none' },
        });
        await create('source', candidateIds.source);
        await create('target', candidateIds.target);
        await create('evidence', candidateIds.evidence);
        await create('definition', candidateIds.definition, 'relationship-type-definition', { carryPolicy: 'never' });
        await relationships.createDirectInTransaction(tx, {
          category: 'logical', relationshipType: 'dependsOn', fromRefType: 'record', fromRefId: 'source', toRefType: 'record', toRefId: 'target',
          fromLogicalId: 'source', toLogicalId: 'target', fromRecordId: candidateIds.source, toRecordId: candidateIds.target,
          definitionLogicalId: 'definition', definitionRecordId: candidateIds.definition, definitionSource: 'namespace-exact', moduleId: 'demo', endpointResolution: 'resolved',
        }, namespace, 'test');
        await assertions.createInTransaction(tx, {
          assertionId: candidateIds.assertion, namespace, predicate: 'supports', category: 'evidentiary',
          source: { namespace, logicalId: 'source', recordId: candidateIds.source, version: 1 },
          target: { namespace, logicalId: 'target', recordId: candidateIds.target, version: 1 },
          definition: { kind: 'namespace-exact', namespace, definitionLogicalId: 'definition', definitionVersion: 1, moduleId: 'demo', moduleVersion: '1' },
          evidenceRefs: [{ namespace, logicalId: 'evidence', recordId: candidateIds.evidence, version: 1 }],
          actor: { kind: 'service', id: 'test' }, state: 'active', createdAt: '2026-08-03T00:00:00.000Z',
        });
        await idempotency.saveInTransaction(tx, { namespace, sourceAuthority: 'test', key: 'faulted-plan' }, 'fingerprint', { operationReceipts: [] });
        throw new Error('inject plan failure after receipt');
      })).rejects.toThrow('inject plan failure after receipt');

      expect(await provider.query('SELECT * FROM namespaces WHERE name = $1', [namespace])).toEqual([]);
      expect(await provider.query('SELECT * FROM logical_records WHERE namespace = $1', [namespace])).toEqual([]);
      expect(await provider.query('SELECT * FROM record_versions WHERE namespace = $1', [namespace])).toEqual([]);
      expect(await provider.query('SELECT * FROM relationships WHERE namespace = $1', [namespace])).toEqual([]);
      expect(await provider.query('SELECT * FROM relationship_assertions WHERE assertion_id = $1', [candidateIds.assertion])).toEqual([]);
      expect(await provider.query('SELECT * FROM assertion_evidence_refs WHERE assertion_id = $1', [candidateIds.assertion])).toEqual([]);
      expect(await provider.query('SELECT * FROM mutation_idempotency_keys WHERE namespace = $1 AND source_authority = $2 AND idempotency_key = $3', [namespace, 'test', 'faulted-plan'])).toEqual([]);
    });
  });

  describe('Phase 3 temporal storage migrations', () => {
    it('replays 023–026 and exposes canonical temporal storage constraints', async () => {
      await expect(provider.migrate()).resolves.toBeUndefined();
      await expect(provider.migrate()).resolves.toBeUndefined();
      const tables = await provider.query<{ table_name: string }>(`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name IN ('record_version_temporal_revisions', 'temporal_relationship_segments', 'temporal_relationship_revisions', 'relationship_lifecycle_events', 'projection_work', 'projection_watermarks') ORDER BY table_name`);
      expect(tables.map((row) => row.table_name)).toEqual(['projection_watermarks', 'projection_work', 'record_version_temporal_revisions', 'relationship_lifecycle_events', 'temporal_relationship_revisions', 'temporal_relationship_segments']);
      const indexes = await provider.query<{ indexname: string }>(`SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND indexname IN ('uq_record_temporal_current', 'uq_temporal_revision_current', 'idx_temporal_revisions_cut', 'idx_lifecycle_events_namespace_sequence', 'idx_projection_work_catchup') ORDER BY indexname`);
      expect(indexes).toHaveLength(5);
    });

    it('enforces one effective current temporal revision under concurrent writers', async () => {
      const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const namespace = `temporal-race-${unique}`;
      const sourceRecordId = `source_v1_${unique}`;
      const targetRecordId = `target_v1_${unique}`;
      const definitionRecordId = `definition_v1_${unique}`;
      const segmentId = `seg_race_${unique}`;
      const revisionIdA = `rev_race_a_${unique}`;
      const revisionIdB = `rev_race_b_${unique}`;
      const policyJson = '{"carryPolicy":"always"}';

      await provider.execute('INSERT INTO namespaces (name) VALUES ($1)', [namespace]);
      await provider.execute(
        `INSERT INTO logical_records (logical_id, namespace, logical_type, record_kind, current_record_id, latest_version, created_at, created_by, updated_at)
         VALUES ('source', $1, 'note', 'user', $2, 1, NOW(), 'test', NOW()),
                ('target', $1, 'note', 'user', $3, 1, NOW(), 'test', NOW()),
                ('definition', $1, 'relationship-type-definition', 'system', $4, 1, NOW(), 'test', NOW())`,
        [namespace, sourceRecordId, targetRecordId, definitionRecordId],
      );
      await provider.execute(
        `INSERT INTO record_versions (record_id, logical_id, namespace, logical_type, record_kind, version, is_current, status, metadata, tags, evidence_mode, embedding_state, created_at, created_by)
         VALUES ($2, 'source', $1, 'note', 'user', 1, true, 'active', '{}', '{}', 'none-explicit', 'pending', NOW(), 'test'),
                ($3, 'target', $1, 'note', 'user', 1, true, 'active', '{}', '{}', 'none-explicit', 'pending', NOW(), 'test'),
                ($4, 'definition', $1, 'relationship-type-definition', 'system', 1, true, 'active', '{}', '{}', 'none-explicit', 'pending', NOW(), 'test')`,
        [namespace, sourceRecordId, targetRecordId, definitionRecordId],
      );
      await provider.execute(
        `INSERT INTO temporal_relationship_segments (segment_id, canonical_relationship_id, representation, namespace, predicate, category, source_record_id, target_record_id, definition_record_id, policy_json, policy_digest)
         VALUES ($2, $3, 'direct', $1, 'dependsOn', 'logical', $4, $5, $6, $7::jsonb, 'sha256:race')`,
        [namespace, segmentId, `rel_race_${unique}`, sourceRecordId, targetRecordId, definitionRecordId, policyJson],
      );

      const attemptA = provider.withTransaction(async (tx) => {
        await tx.execute(
          `INSERT INTO temporal_relationship_revisions (revision_id, segment_id, revision_ordinal, state, support_status, valid_time_kind, valid_time_reason, valid_time_provenance, tx_from, tx_to, lifecycle_actor)
           VALUES ($1, $2, 1, 'active', 'direct', 'unknown', 'race', 'integration', NOW(), NULL, '{"kind":"service","id":"a"}')`,
          [revisionIdA, segmentId],
        );
        await tx.query('SELECT pg_sleep(0.1)');
      });
      const attemptB = provider.withTransaction(async (tx) => {
        await tx.execute(
          `INSERT INTO temporal_relationship_revisions (revision_id, segment_id, revision_ordinal, state, support_status, valid_time_kind, valid_time_reason, valid_time_provenance, tx_from, tx_to, lifecycle_actor)
           VALUES ($1, $2, 2, 'active', 'direct', 'unknown', 'race', 'integration', NOW(), NULL, '{"kind":"service","id":"b"}')`,
          [revisionIdB, segmentId],
        );
        await tx.query('SELECT pg_sleep(0.1)');
      });

      const attempts = await Promise.allSettled([attemptA, attemptB]);
      const fulfilled = attempts.filter((attempt) => attempt.status === 'fulfilled');
      const rejection = attempts.find((attempt): attempt is PromiseRejectedResult => attempt.status === 'rejected');

      expect(fulfilled).toHaveLength(1);
      expect(rejection).toBeDefined();
      expect(String(rejection?.reason instanceof Error ? rejection.reason.message : rejection?.reason)).toMatch(/uq_temporal_revision_current|duplicate key value/i);

      expect(await provider.query<{ revision_id: string }>(`SELECT revision_id FROM temporal_relationship_revisions WHERE segment_id = $1 AND tx_to IS NULL ORDER BY revision_id`, [segmentId])).toHaveLength(1);
    });

    it('captures explain-plan baselines for cut, incident, lineage, and watermark query shapes', async () => {
      const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const namespace = `temporal-explain-${unique}`;
      const sourceRecordId = `source_v1_${unique}`;
      const targetRecordId = `target_v1_${unique}`;
      const definitionRecordId = `definition_v1_${unique}`;
      const parentSegmentId = `seg_parent_${unique}`;
      const childSegmentId = `seg_child_${unique}`;
      const parentRevisionId = `rev_parent_${unique}`;
      const policyJson = '{"carryPolicy":"always"}';

      await provider.execute('INSERT INTO namespaces (name) VALUES ($1)', [namespace]);
      await provider.execute(
        `INSERT INTO logical_records (logical_id, namespace, logical_type, record_kind, current_record_id, latest_version, created_at, created_by, updated_at)
         VALUES ('source', $1, 'note', 'user', $2, 1, NOW(), 'test', NOW()),
                ('target', $1, 'note', 'user', $3, 1, NOW(), 'test', NOW()),
                ('definition', $1, 'relationship-type-definition', 'system', $4, 1, NOW(), 'test', NOW())`,
        [namespace, sourceRecordId, targetRecordId, definitionRecordId],
      );
      await provider.execute(
        `INSERT INTO record_versions (record_id, logical_id, namespace, logical_type, record_kind, version, is_current, status, metadata, tags, evidence_mode, embedding_state, created_at, created_by)
         VALUES ($2, 'source', $1, 'note', 'user', 1, true, 'active', '{}', '{}', 'none-explicit', 'pending', NOW(), 'test'),
                ($3, 'target', $1, 'note', 'user', 1, true, 'active', '{}', '{}', 'none-explicit', 'pending', NOW(), 'test'),
                ($4, 'definition', $1, 'relationship-type-definition', 'system', 1, true, 'active', '{}', '{}', 'none-explicit', 'pending', NOW(), 'test')`,
        [namespace, sourceRecordId, targetRecordId, definitionRecordId],
      );
      await provider.execute(
        `INSERT INTO temporal_relationship_segments (segment_id, canonical_relationship_id, representation, namespace, predicate, category, source_record_id, target_record_id, definition_record_id, policy_json, policy_digest)
         VALUES ($2, $3, 'direct', $1, 'dependsOn', 'logical', $4, $5, $6, $7::jsonb, 'sha256:parent')`,
        [namespace, parentSegmentId, `rel_parent_${unique}`, sourceRecordId, targetRecordId, definitionRecordId, policyJson],
      );
      await provider.execute(
        `INSERT INTO temporal_relationship_segments (segment_id, canonical_relationship_id, representation, namespace, predicate, category, source_record_id, target_record_id, definition_record_id, policy_json, policy_digest, inherited_from_segment_id)
         VALUES ($2, $3, 'direct', $1, 'dependsOn', 'logical', $4, $5, $6, $7::jsonb, 'sha256:child', $8)`,
        [namespace, childSegmentId, `rel_child_${unique}`, sourceRecordId, targetRecordId, definitionRecordId, policyJson, parentSegmentId],
      );
      await provider.execute(
        `INSERT INTO temporal_relationship_revisions (revision_id, segment_id, revision_ordinal, state, support_status, valid_time_kind, valid_from, tx_from, tx_to, lifecycle_actor)
         VALUES ($1, $2, 1, 'active', 'direct', 'known', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z', NULL, '{"kind":"service","id":"test"}')`,
        [parentRevisionId, parentSegmentId],
      );
      await provider.execute(
        `INSERT INTO projection_watermarks (namespace, projection_name, source_sequence, status, updated_at)
         VALUES ($1, 'temporal-read-model', 7, 'current', NOW())`,
        [namespace],
      );

      await provider.withTransaction(async (tx) => {
        await tx.execute('SET LOCAL enable_seqscan = off');

        const cutPlan = (await tx.query<{ 'QUERY PLAN': string }>(
          `EXPLAIN SELECT revision_id FROM temporal_relationship_revisions
           WHERE segment_id = $1 AND tx_from <= '2026-02-01T00:00:00Z' AND (tx_to IS NULL OR tx_to > '2026-02-01T00:00:00Z')
           ORDER BY segment_id, tx_from, tx_to, revision_ordinal LIMIT 1`,
          [parentSegmentId],
        )).map((row) => row['QUERY PLAN']).join('\n');
        expect(cutPlan).toContain('idx_temporal_revisions_cut');

        const incidentPlan = (await tx.query<{ 'QUERY PLAN': string }>(
          `EXPLAIN SELECT segment_id FROM temporal_relationship_segments
           WHERE namespace = $1 AND source_record_id = $2 AND predicate = 'dependsOn'`,
          [namespace, sourceRecordId],
        )).map((row) => row['QUERY PLAN']).join('\n');
        expect(incidentPlan).toContain('idx_temporal_segments_incident_');

        const lineagePlan = (await tx.query<{ 'QUERY PLAN': string }>(
          `EXPLAIN SELECT segment_id FROM temporal_relationship_segments
           WHERE inherited_from_segment_id = $1 AND supersedes_segment_id IS NULL`,
          [parentSegmentId],
        )).map((row) => row['QUERY PLAN']).join('\n');
        expect(lineagePlan).toContain('idx_temporal_segments_lineage');

        const watermarkPlan = (await tx.query<{ 'QUERY PLAN': string }>(
          `EXPLAIN SELECT projection_name FROM projection_watermarks
           WHERE namespace = $1 AND status = 'current' AND source_sequence >= 0
           ORDER BY source_sequence`,
          [namespace],
        )).map((row) => row['QUERY PLAN']).join('\n');
        expect(watermarkPlan).toContain('idx_projection_watermarks_status');
      });
    });
  });

  describe('Database Connection', () => {
    it('should connect to the database', async () => {
      const result = await provider.query<{ now: string }>('SELECT NOW() as now');
      expect(result).toHaveLength(1);
      expect(result[0].now).toBeDefined();
    });

    it('should return health check with ok=true when database is healthy', async () => {
      const report = await provider.healthCheck();
      
      // Check basic structure
      expect(report).toHaveProperty('ok');
      expect(report).toHaveProperty('database');
      expect(report).toHaveProperty('extensions');
      expect(report).toHaveProperty('tables');
      expect(report).toHaveProperty('moduleInfrastructure');
      expect(report.moduleInfrastructure).toEqual({ installedModulesTable: true, activeRelationshipDefinitionsTable: true, indexes: { installedModulesLogicalId: true, installedModulesStatusModule: true, installedModulesRuntimeIdentityActive: true, activeDefinitionsPredicate: true, activeDefinitionsDefault: true, activeDefinitionsLookup: true } });
      
      // Log the report for debugging
      console.log('Health report:', JSON.stringify(report, null, 2));
    });
  });

  describe('Namespaces', () => {
    it('rolls back a RecordService internal create with its caller-owned transaction', async () => {
      const namespace = `record-uow-${Date.now()}`;
      const records = new RecordService(
        provider,
        { generateLogicalId: () => 'log_record_uow', generateRecordId: () => 'rec_record_uow' } as never,
        { now: () => '2026-08-01T00:00:00.000Z' },
      );

      await expect(provider.withTransaction(async (tx) => {
        await tx.execute('INSERT INTO namespaces (name) VALUES ($1)', [namespace]);
        await records.createInTransaction(tx, {
          namespace,
          logicalType: 'note',
          content: 'transaction-visible record',
          logicalId: 'log_record_uow',
        });
        throw new Error('inject rollback');
      })).rejects.toThrow('inject rollback');

      expect(await provider.query('SELECT * FROM namespaces WHERE name = $1', [namespace])).toEqual([]);
      expect(await provider.query('SELECT * FROM logical_records WHERE logical_id = $1', ['log_record_uow'])).toEqual([]);
    });

    it('should create and retrieve a namespace', async () => {
      const namespaceName = 'test-namespace-' + Date.now();
      
      const result = await provider.execute(
        'INSERT INTO namespaces (name, description) VALUES ($1, $2)',
        [namespaceName, 'Test namespace description']
      );
      
      expect(result).toBeGreaterThanOrEqual(0);
      
      const retrieved = await provider.query<{ namespace_id: string; name: string }>(
        'SELECT namespace_id, name FROM namespaces WHERE name = $1',
        [namespaceName]
      );
      
      expect(retrieved).toHaveLength(1);
      expect(retrieved[0].name).toBe(namespaceName);
    });

    it('should list multiple namespaces', async () => {
      const ns1 = 'test-ns-1-' + Date.now();
      const ns2 = 'test-ns-2-' + Date.now();
      
      await provider.execute('INSERT INTO namespaces (name) VALUES ($1)', [ns1]);
      await provider.execute('INSERT INTO namespaces (name) VALUES ($1)', [ns2]);
      
      const namespaces = await provider.query<{ name: string }>(
        'SELECT name FROM namespaces WHERE name LIKE $1 ORDER BY name',
        ['test-ns-%']
      );
      
      expect(namespaces.length).toBeGreaterThanOrEqual(2);
    });
  });

  describe('Logical Records', () => {
    it('should create a logical record', async () => {
      // First create a namespace
      const nsName = 'records-test-' + Date.now();
      await provider.execute(
        'INSERT INTO namespaces (name) VALUES ($1)',
        [nsName]
      );
      
      // Insert a logical record (references namespace by name)
      const logicalId = 'test-key-' + Date.now();
      const result = await provider.execute(
        `INSERT INTO logical_records (logical_id, namespace, logical_type, record_kind, current_record_id, created_by, created_at, updated_at) 
         VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW())`,
        [logicalId, nsName, 'note', 'user', 'initial-version', 'test-user']
      );
      
      expect(result).toBeGreaterThan(0);
      
      // Retrieve it
      const records = await provider.query<{ logical_id: string; namespace: string }>(
        'SELECT logical_id, namespace FROM logical_records WHERE namespace = $1 AND logical_id = $2',
        [nsName, logicalId]
      );
      
      expect(records).toHaveLength(1);
      expect(records[0].logical_id).toBe(logicalId);
      expect(records[0].namespace).toBe(nsName);
    });
  });

  describe('Record Versions', () => {
    it('should create and retrieve record versions', async () => {
      // First create a namespace and logical record
      const nsName = 'versions-test-' + Date.now();
      await provider.execute('INSERT INTO namespaces (name) VALUES ($1)', [nsName]);
      
      const unique = Date.now().toString();
      const logicalId = 'versioned-key-' + unique;
      const firstRecordId = 'version-one-' + unique;
      const secondRecordId = 'version-two-' + unique;
      await provider.execute(
        `INSERT INTO logical_records (logical_id, namespace, logical_type, record_kind, current_record_id, created_by, created_at, updated_at) 
         VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW())`,
        [logicalId, nsName, 'note', 'user', firstRecordId, 'test-user']
      );
      
      // Insert version 1 (evidence_mode must be 'provided' or 'none-explicit')
      await provider.execute(
        `INSERT INTO record_versions (record_id, logical_id, namespace, logical_type, record_kind, version, is_current, status, title, evidence_mode, created_by, created_at) 
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW())`,
        [firstRecordId, logicalId, nsName, 'note', 'user', 1, true, 'active', 'Version 1', 'provided', 'test-user']
      );
      
      // Insert version 2
      await provider.execute(
        `INSERT INTO record_versions (record_id, logical_id, namespace, logical_type, record_kind, version, is_current, status, title, evidence_mode, created_by, created_at) 
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW())`,
        [secondRecordId, logicalId, nsName, 'note', 'user', 2, false, 'active', 'Version 2', 'provided', 'test-user']
      );
      
      // Retrieve all versions
      const versions = await provider.query<{ version: number; title: string }>(
        'SELECT version, title FROM record_versions WHERE logical_id = $1 ORDER BY version',
        [logicalId]
      );
      
      expect(versions).toHaveLength(2);
      expect(versions[0].version).toBe(1);
      expect(versions[0].title).toBe('Version 1');
      expect(versions[1].version).toBe(2);
      expect(versions[1].title).toBe('Version 2');
    });
  });

  describe('Transactions', () => {
    it('should execute operations within a transaction', async () => {
      const nsName = 'tx-test-' + Date.now();
      
      const result = await provider.withTransaction(async (tx) => {
        await tx.execute('INSERT INTO namespaces (name) VALUES ($1)', [nsName]);
        
        const namespaces = await tx.query<{ name: string }>(
          'SELECT name FROM namespaces WHERE name = $1',
          [nsName]
        );
        
        return namespaces;
      });
      
      expect(result).toHaveLength(1);
      expect(result[0].name).toBe(nsName);
    });

    it('should rollback transaction on error', async () => {
      const nsName = 'tx-rollback-' + Date.now();
      
      // Expect the transaction to throw
      await expect(
        provider.withTransaction(async (tx) => {
          await tx.execute('INSERT INTO namespaces (name) VALUES ($1)', [nsName]);
          throw new Error('Simulated error');
        })
      ).rejects.toThrow('Simulated error');
      
      // Verify the record was rolled back
      const records = await provider.query(
        'SELECT name FROM namespaces WHERE name = $1',
        [nsName]
      );
      
      expect(records).toHaveLength(0);
    });
  });

  describe('Extensions', () => {
    it('should check for pgvector extension', async () => {
      const report = await provider.healthCheck();
      
      // Log extension status
      console.log('Extensions:', report.extensions);
      
      // The test checks that the health check works properly
      // Actual extension presence depends on database setup
      expect(report.extensions).toHaveProperty('vector');
      expect(report.extensions).toHaveProperty('age');
    });
  });
});