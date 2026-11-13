/**
 * Offline PostgreSQL migration command.
 *
 * Migrations are a DevOps operation, never normal application startup work.
 * Take application processes offline before invoking this command, then run
 * `vector init` to install or upgrade core bootstrap definitions.
 */

import type { Argv } from 'yargs';

import type { VdbCommandModule } from '../core/contracts/VdbCommandModule.js';
import type { VdbCommandContext } from '../core/contracts/VdbCommandContext.js';
import type { HealthReport } from '../core/contracts/StorageProvider.js';

/**
 * Every core table created by the numbered PostgreSQL migration inventory.
 *
 * `storage migrate --reset` is an intentional discard operation, so it must
 * remove projection, module, assertion, temporal, and queue state as well as
 * the original record tables. Dropping only record tables with `CASCADE`
 * removes their foreign-key constraints, but leaves referencing tables (and
 * stale module installations) behind for replayed migrations to preserve.
 */
const RESET_TABLES = [
  'derived_retrieval_document_versions',
  'derived_retrieval_document_assertions',
  'derived_retrieval_documents',
  'assertion_evidence_refs',
  'embedding_queue',
  'temporal_relationship_projection_rows',
  'projection_work',
  'projection_watermarks',
  'relationship_lifecycle_events',
  'temporal_relationship_revisions',
  'temporal_relationship_segments',
  'temporal_backfill_repairs',
  'relationship_assertions',
  'record_version_temporal_revisions',
  'schema_revalidation_findings',
  'schema_revalidation_reports',
  'active_relationship_definitions',
  'module_source_revisions',
  'installed_modules',
  'workflow_condition_notifications',
  'workflow_runner_sessions',
  'workflow_waits',
  'workflow_worker_registrations',
  'workflow_candidates',
  'workflow_context_bundles',
  'workflow_attempt_operations',
  'workflow_leases',
  'workflow_attempts',
  'workflow_queue',
  'workflow_readiness_projections',
  'workflow_dirty_targets',
  'workflow_target_registrations',
  'workflow_profile_declarations',
  'mutation_idempotency_keys',
  'relationships',
  'record_versions',
  'logical_records',
  'namespaces',
] as const;

const RESET_SQL = RESET_TABLES.map((table) => `DROP TABLE IF EXISTS ${table} CASCADE;`).join('\n');

export interface StorageMigrateInput {
  reset: boolean;
}

export interface StorageMigrateResult {
  reset: boolean;
  dryRun: boolean;
  database: string;
  health: HealthReport;
}

/**
 * The dedicated `vector storage migrate` DevOps command. Startup remains
 * non-mutating; the operation is available through the same command-file
 * boundary as every other command and still requires an explicit invocation.
 */
export const storageMigrateCommand: VdbCommandModule<StorageMigrateInput, StorageMigrateResult> = {
  apiVersion: 1,
  name: 'storage migrate',
  command: 'storage migrate',
  describe: 'Offline DevOps operation: apply PostgreSQL migrations',
  authorityClass: 'admin',
  examples: [
    'vector storage migrate --json',
    'vector storage migrate --reset --json',
  ],
  supportsCommandFile: true,

  builder(yargs: Argv): Argv {
    return yargs.option('reset', {
      alias: 'r',
      type: 'boolean',
      default: false,
      description: 'Drop and recreate application tables before migrating (WARNING: data loss; application must be offline)',
    });
  },

  parse(argv: unknown): StorageMigrateInput {
    return { reset: Boolean((argv as { reset?: unknown }).reset) };
  },

  async run(input: StorageMigrateInput, context: VdbCommandContext): Promise<StorageMigrateResult> {
    const { storage, config, dryRun } = context;
    if (dryRun) {
      return {
        reset: input.reset,
        dryRun: true,
        database: config.database.database,
        health: await storage.healthCheck(),
      };
    }

    if (input.reset) {
      await storage.execute(RESET_SQL);
    }
    await storage.migrate();
    return {
      reset: input.reset,
      dryRun: false,
      database: config.database.database,
      health: await storage.healthCheck(),
    };
  },
};