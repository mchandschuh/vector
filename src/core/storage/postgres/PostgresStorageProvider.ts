/**
 * PostgreSQL Storage Provider
 * 
 * Handles database connections and migrations for vdb.
 */

import pg from 'pg';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { VdbResolvedConfig } from '../../config/configTypes.js';
import { getDatabaseUrl } from '../../config/resolveConfig.js';
import { HealthReport, StorageProviderTx } from '../../contracts/StorageProvider.js';
import { POSTGRES_MIGRATION_INVENTORY } from './migrationInventory.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

const { Pool } = pg;

export class PostgresStorageProvider {
  private pool: pg.Pool;
  private config: VdbResolvedConfig;

  constructor(config: VdbResolvedConfig) {
    this.config = config;
    this.pool = new Pool({
      connectionString: getDatabaseUrl(config),
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    });
  }

  async migrate(): Promise<void> {
    const sqlDir = join(__dirname, 'sql');
    
    // Every CLI process currently replays idempotent migrations at startup.
    // Serialize that DDL work across processes: concurrent migrations can lock
    // catalog/index rows in different orders before a record write ever starts.
    const client = await this.pool.connect();
    try {
      await client.query("SELECT pg_advisory_lock(hashtext('vector:migrations'))");
      const logicalRelationshipIdentity = await client.query<{ exists: boolean }>(
        `SELECT EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'relationships'
            AND column_name = 'logical_relationship_id'
        ) AS exists`,
      );
      const hasLogicalRelationshipIdentity = logicalRelationshipIdentity.rows[0]?.exists === true;
      const recordVersionsTable = await client.query<{ exists: boolean }>(
        `SELECT EXISTS (
          SELECT 1 FROM information_schema.tables
          WHERE table_schema = 'public' AND table_name = 'record_versions'
        ) AS exists`,
      );
      const hasRecordVersionsTable = recordVersionsTable.rows[0]?.exists === true;
      const bootstrapSchemaVersion = hasRecordVersionsTable
        ? await client.query<{ exists: boolean }>(
          `SELECT EXISTS (
            SELECT 1 FROM record_versions
            WHERE namespace = 'default' AND logical_id = 'schema_schema' AND version = 1
          ) AS exists`,
        )
        : undefined;
      const hasBootstrapSchemaVersion = bootstrapSchemaVersion?.rows[0]?.exists === true;
      for (const migration of POSTGRES_MIGRATION_INVENTORY) {
        // 009 is an immutable legacy migration. Once 030 has introduced exact
        // relationship versions, replaying its endpoint-only dedupe/index would
        // erase valid successors before 030 can restore the modern invariant.
        if (migration === '009_relationship_identity_uniqueness.sql' && hasLogicalRelationshipIdentity) continue;
        // 003 inserts one immutable bootstrap version with a fixed physical ID. A valid
        // logical-version successor state may retain the same `(namespace, logical_id,
        // version)` under another historical physical ID; replay must preserve it.
        if (migration === '003_builtin_meta_schemas.sql' && hasBootstrapSchemaVersion) continue;
        const migrationPath = join(sqlDir, migration);
        const sql = readFileSync(migrationPath, 'utf-8');
        await client.query(sql);
      }
    } finally {
      await client.query("SELECT pg_advisory_unlock(hashtext('vector:migrations'))").catch(() => undefined);
      client.release();
    }
  }

  async healthCheck(): Promise<HealthReport> {
    const report: HealthReport = {
      ok: false,
      database: this.config.database.database,
      extensions: {
        vector: false,
        age: false
      },
      tables: {
        namespaces: false,
        logical_records: false,
        record_versions: false,
        relationships: false
      },
      moduleInfrastructure: {
        installedModulesTable: false,
        activeRelationshipDefinitionsTable: false,
        indexes: { installedModulesLogicalId: false, installedModulesStatusModule: false, installedModulesRuntimeIdentityActive: false, activeDefinitionsPredicate: false, activeDefinitionsDefault: false, activeDefinitionsLookup: false }
      },
      assertionInfrastructure: {
        relationshipAssertionsTable: false,
        assertionEvidenceRefsTable: false,
        indexes: { assertionsSourceExact: false, assertionsTargetExact: false, assertionsDefinitionRecord: false, assertionsIngestionSequence: false, evidenceReverseExact: false }
      },
      temporalInfrastructure: { tables: { recordTemporalRevisions: false, segments: false, revisions: false, events: false, projectionWork: false, projectionWatermarks: false, projectionRows: false, backfillRepairs: false } },
    };

    try {
      // Check extensions
      const extResult = await this.pool.query(`
        SELECT extname FROM pg_extension WHERE extname IN ('vector', 'age')
      `);
      
      for (const row of extResult.rows) {
        if (row.extname === 'vector') report.extensions.vector = true;
        if (row.extname === 'age') report.extensions.age = true;
      }

      // Check tables
      const tableResult = await this.pool.query(`
        SELECT table_name FROM information_schema.tables 
        WHERE table_schema = 'public' 
        AND table_name IN ('namespaces', 'logical_records', 'record_versions', 'relationships')
      `);
      
      for (const row of tableResult.rows) {
        const table = row.table_name as keyof typeof report.tables;
        if (table in report.tables) {
          report.tables[table] = true;
        }
      }

      const moduleTableResult = await this.pool.query(`
        SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'
        AND table_name IN ('installed_modules', 'active_relationship_definitions')
      `);
      for (const row of moduleTableResult.rows) {
        if (row.table_name === 'installed_modules') report.moduleInfrastructure.installedModulesTable = true;
        if (row.table_name === 'active_relationship_definitions') report.moduleInfrastructure.activeRelationshipDefinitionsTable = true;
      }
      const assertionTableResult = await this.pool.query(`
        SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'
        AND table_name IN ('relationship_assertions', 'assertion_evidence_refs')
      `);
      for (const row of assertionTableResult.rows) {
        if (row.table_name === 'relationship_assertions') report.assertionInfrastructure.relationshipAssertionsTable = true;
        if (row.table_name === 'assertion_evidence_refs') report.assertionInfrastructure.assertionEvidenceRefsTable = true;
      }
      const temporalTableResult = await this.pool.query(`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name IN ('record_version_temporal_revisions', 'temporal_relationship_segments', 'temporal_relationship_revisions', 'relationship_lifecycle_events', 'projection_work', 'projection_watermarks', 'temporal_relationship_projection_rows', 'temporal_backfill_repairs')`);
      const temporal = report.temporalInfrastructure.tables;
      for (const row of temporalTableResult.rows) {
        if (row.table_name === 'record_version_temporal_revisions') temporal.recordTemporalRevisions = true;
        if (row.table_name === 'temporal_relationship_segments') temporal.segments = true;
        if (row.table_name === 'temporal_relationship_revisions') temporal.revisions = true;
        if (row.table_name === 'relationship_lifecycle_events') temporal.events = true;
        if (row.table_name === 'projection_work') temporal.projectionWork = true;
        if (row.table_name === 'projection_watermarks') temporal.projectionWatermarks = true;
        if (row.table_name === 'temporal_relationship_projection_rows') temporal.projectionRows = true;
        if (row.table_name === 'temporal_backfill_repairs') temporal.backfillRepairs = true;
      }
      if (Object.values(temporal).every((present) => present)) {
        const operational = await this.pool.query<{
          max_canonical_source_sequence: number;
          pending_work: number;
          failed_work: number;
          lagging_watermarks: number;
          failed_watermarks: number;
          open_backfill_repairs: number;
        }>(`
          SELECT
            COALESCE((SELECT MAX(source_sequence) FROM relationship_lifecycle_events), 0)::int AS max_canonical_source_sequence,
            (SELECT COUNT(*) FROM projection_work WHERE status = 'pending')::int AS pending_work,
            (SELECT COUNT(*) FROM projection_work WHERE status = 'failed')::int AS failed_work,
            (SELECT COUNT(*) FROM projection_watermarks WHERE status = 'lagging')::int AS lagging_watermarks,
            (SELECT COUNT(*) FROM projection_watermarks WHERE status = 'failed')::int AS failed_watermarks,
            (SELECT COUNT(*) FROM temporal_backfill_repairs WHERE resolved_at IS NULL)::int AS open_backfill_repairs
        `);
        const row = operational.rows[0];
        if (row) {
          report.temporalOperational = {
            projection: {
              maxCanonicalSourceSequence: row.max_canonical_source_sequence,
              pendingWork: row.pending_work,
              failedWork: row.failed_work,
              laggingWatermarks: row.lagging_watermarks,
              failedWatermarks: row.failed_watermarks,
            },
            repairs: {
              openBackfillRepairs: row.open_backfill_repairs,
            },
          };
        }
      }
      const indexResult = await this.pool.query(`
        SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND indexname IN (
          'uq_installed_modules_logical_id', 'idx_installed_modules_status_module', 'idx_installed_modules_runtime_identity',
          'uq_active_relationship_definitions_predicate', 'uq_active_relationship_definitions_default_category', 'idx_active_relationship_definitions_category_lookup'
          , 'idx_relationship_assertions_source_exact', 'idx_relationship_assertions_target_exact', 'idx_relationship_assertions_definition_record', 'idx_relationship_assertions_ingestion_sequence', 'idx_assertion_evidence_refs_reverse_exact'
        )
      `);
      const indexes = report.moduleInfrastructure.indexes;
      for (const row of indexResult.rows) {
        if (row.indexname === 'uq_installed_modules_logical_id') indexes.installedModulesLogicalId = true;
        if (row.indexname === 'idx_installed_modules_status_module') indexes.installedModulesStatusModule = true;
        if (row.indexname === 'idx_installed_modules_runtime_identity') indexes.installedModulesRuntimeIdentityActive = true;
        if (row.indexname === 'uq_active_relationship_definitions_predicate') indexes.activeDefinitionsPredicate = true;
        if (row.indexname === 'uq_active_relationship_definitions_default_category') indexes.activeDefinitionsDefault = true;
        if (row.indexname === 'idx_active_relationship_definitions_category_lookup') indexes.activeDefinitionsLookup = true;
        const assertionIndexes = report.assertionInfrastructure.indexes;
        if (row.indexname === 'idx_relationship_assertions_source_exact') assertionIndexes.assertionsSourceExact = true;
        if (row.indexname === 'idx_relationship_assertions_target_exact') assertionIndexes.assertionsTargetExact = true;
        if (row.indexname === 'idx_relationship_assertions_definition_record') assertionIndexes.assertionsDefinitionRecord = true;
        if (row.indexname === 'idx_relationship_assertions_ingestion_sequence') assertionIndexes.assertionsIngestionSequence = true;
        if (row.indexname === 'idx_assertion_evidence_refs_reverse_exact') assertionIndexes.evidenceReverseExact = true;
      }

      report.ok = Object.values(report.extensions).every(v => v) && 
                  Object.values(report.tables).every(v => v) &&
                  report.moduleInfrastructure.installedModulesTable &&
                  report.moduleInfrastructure.activeRelationshipDefinitionsTable &&
                  Object.values(report.moduleInfrastructure.indexes).every(v => v) &&
                  report.assertionInfrastructure.relationshipAssertionsTable &&
                  report.assertionInfrastructure.assertionEvidenceRefsTable &&
                  Object.values(report.assertionInfrastructure.indexes).every(v => v) &&
                  Object.values(report.temporalInfrastructure.tables).every(v => v);
      
    } catch (error) {
      report.error = error instanceof Error ? error.message : String(error);
    }

    return report;
  }

  async query<T = unknown>(sql: string, params?: unknown[]): Promise<T[]> {
    const result = await this.pool.query(sql, params);
    return result.rows as T[];
  }

  async execute(sql: string, params?: unknown[]): Promise<number> {
    const result = await this.pool.query(sql, params);
    return result.rowCount || 0;
  }

  async withTransaction<T>(fn: (tx: StorageProviderTx) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    
    try {
      await client.query('BEGIN');
      
      const tx: StorageProviderTx = {
        query: async <T = unknown>(sql: string, params?: unknown[]): Promise<T[]> => {
          const result = await client.query(sql, params);
          return result.rows as T[];
        },
        execute: async (sql: string, params?: unknown[]): Promise<number> => {
          const result = await client.query(sql, params);
          return result.rowCount || 0;
        }
      };
      
      const result = await fn(tx);
      
      await client.query('COMMIT');
      return result;
      
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }

  getPool(): pg.Pool {
    return this.pool;
  }
}

export async function createStorageProvider(config: VdbResolvedConfig): Promise<PostgresStorageProvider> {
  return new PostgresStorageProvider(config);
}