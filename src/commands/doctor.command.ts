import type { Argv } from 'yargs';
import type { VdbCommandContext } from '../core/contracts/VdbCommandContext.js';
import type { HealthReport } from '../core/contracts/StorageProvider.js';
import type { VdbCommandModule } from '../core/contracts/VdbCommandModule.js';

export type DoctorCheckStatus = 'ok' | 'warning' | 'error';

export interface DoctorCheck {
  status: DoctorCheckStatus;
  message: string;
  details?: Record<string, unknown>;
}

export interface DoctorInput { assertHealthy: boolean; }

export interface DoctorResult {
  /** True when config, storage, pgvector, migrations, and namespace are ready. */
  ok: boolean;
  /** True when an embedding provider is configured for record-write embedding. */
  embeddingsReady: boolean;
  namespace: string;
  health: HealthReport;
  checks: {
    config: DoctorCheck;
    database: DoctorCheck;
    pgvector: DoctorCheck;
    migrations: DoctorCheck;
    namespace: DoctorCheck;
    embeddings: DoctorCheck;
    embeddingQueue: DoctorCheck;
    moduleRuntime: DoctorCheck;
    moduleInfrastructure: DoctorCheck;
    assertionInfrastructure: DoctorCheck;
    temporalInfrastructure: DoctorCheck;
    temporalOperational: DoctorCheck;
  };
}

const requiredTables: Array<keyof HealthReport['tables']> = [
  'namespaces',
  'logical_records',
  'record_versions',
  'relationships',
];
const moduleInfrastructureIndexes: Array<keyof HealthReport['moduleInfrastructure']['indexes']> = ['installedModulesLogicalId', 'installedModulesStatusModule', 'installedModulesRuntimeIdentityActive', 'activeDefinitionsPredicate', 'activeDefinitionsDefault', 'activeDefinitionsLookup'];
const assertionInfrastructureIndexes: Array<keyof HealthReport['assertionInfrastructure']['indexes']> = ['assertionsSourceExact', 'assertionsTargetExact', 'assertionsDefinitionRecord', 'assertionsIngestionSequence', 'evidenceReverseExact'];

function statusIsOk(check: DoctorCheck): boolean {
  return check.status === 'ok';
}

/**
 * Count the embedding-queue rows that need a working provider
 * (status='pending'). Mirrors the P5A-04 enqueue-time gate:
 * `record_kind ∈ {user, imported}` rows are the only ones that
 * enter the queue, so a count of `WHERE status='pending'` is
 * exactly the count of eligible records awaiting embedding. The
 * query rides `idx_embedding_queue_status` (P5A-02 contribution).
 * P5A-07 reads the queue only; it does not mutate it.
 */
async function countPendingEmbeddingRows(storage: { query: <T = unknown>(sql: string, params?: unknown[]) => Promise<T[]> }): Promise<number> {
  const rows = await storage.query<{ n: number }>(
    `SELECT COUNT(*)::int AS n FROM embedding_queue WHERE status = 'pending'`,
  );
  return rows[0]?.n ?? 0;
}

/**
 * Read-only operational diagnostics. Doctor intentionally does not migrate,
 * create namespaces, or submit an embedding request.
 */
export const doctorCommand: VdbCommandModule<DoctorInput, DoctorResult> = {
  apiVersion: 1,
  name: 'doctor',
  command: 'doctor',
  describe: 'Check configuration, database, migrations, namespace, and embedding readiness',
  authorityClass: 'maintenance',
  examples: ['vector doctor', 'vector doctor --namespace research --json', 'vector doctor --assert-healthy --json'],
  supportsCommandFile: true,

  builder(yargs: Argv): Argv {
    return yargs.option('assert-healthy', { type: 'boolean', default: false, description: 'Exit non-zero when any required diagnostic check is unhealthy (automation-safe)' });
  },

  parse(argv: unknown): DoctorInput {
    return { assertHealthy: Boolean((argv as { assertHealthy?: unknown }).assertHealthy) };
  },

  async run(_input: DoctorInput, context: VdbCommandContext): Promise<DoctorResult> {
    const { config, namespace } = context;
    const missingConfig: string[] = [];
    if (!config.database.host?.trim()) missingConfig.push('database.host');
    if (!Number.isInteger(config.database.port) || config.database.port < 1 || config.database.port > 65535) {
      missingConfig.push('database.port');
    }
    if (!config.database.database?.trim()) missingConfig.push('database.database');
    if (!config.database.user?.trim()) missingConfig.push('database.user');
    if (!config.embedding.provider?.trim()) missingConfig.push('embedding.provider');
    if (!config.embedding.model?.trim()) missingConfig.push('embedding.model');

    const configCheck: DoctorCheck = missingConfig.length === 0
      ? {
        status: 'ok',
        message: 'Configuration is complete.',
        details: {
          database: config.database.database,
          host: config.database.host,
          port: config.database.port,
          embeddingProvider: config.embedding.provider,
          embeddingModel: config.embedding.model,
        },
      }
      : { status: 'error', message: `Configuration is missing or invalid: ${missingConfig.join(', ')}.`, details: { fields: missingConfig } };

    const health = await context.storage.healthCheck();
    const databaseCheck: DoctorCheck = health.error
      ? { status: 'error', message: `Database connection failed: ${health.error}` }
      : { status: 'ok', message: `Database '${health.database}' is reachable.` };
    const pgvectorCheck: DoctorCheck = health.extensions.vector
      ? { status: 'ok', message: 'pgvector extension is installed.' }
      : { status: 'error', message: 'pgvector extension is not installed.' };
    const missingTables = requiredTables.filter((table) => !health.tables[table]);
    const migrationsCheck: DoctorCheck = missingTables.length === 0
      ? { status: 'ok', message: 'Required migrated tables are present.' }
      : { status: 'error', message: `Migrations are incomplete; missing tables: ${missingTables.join(', ')}.`, details: { missingTables } };
    const moduleInfrastructure = health.moduleInfrastructure;
    const missingModuleTables = [!moduleInfrastructure.installedModulesTable && 'installed_modules', !moduleInfrastructure.activeRelationshipDefinitionsTable && 'active_relationship_definitions'].filter((table): table is string => Boolean(table));
    const missingModuleIndexes = moduleInfrastructureIndexes.filter((index) => !moduleInfrastructure.indexes[index]);
    const moduleInfrastructureCheck: DoctorCheck = missingModuleTables.length === 0 && missingModuleIndexes.length === 0
      ? { status: 'ok', message: 'Module installation and definition projection infrastructure is present.' }
      : { status: 'error', message: 'Module infrastructure migrations are incomplete.', details: { missingTables: missingModuleTables, missingIndexes: missingModuleIndexes, repairHint: 'Run Vector migrations with `vector init` or the approved migration workflow, then rerun doctor.' } };
    const assertionInfrastructure = health.assertionInfrastructure;
    const missingAssertionTables = [!assertionInfrastructure.relationshipAssertionsTable && 'relationship_assertions', !assertionInfrastructure.assertionEvidenceRefsTable && 'assertion_evidence_refs'].filter((table): table is string => Boolean(table));
    const missingAssertionIndexes = assertionInfrastructureIndexes.filter((index) => !assertionInfrastructure.indexes[index]);
    const assertionInfrastructureCheck: DoctorCheck = missingAssertionTables.length === 0 && missingAssertionIndexes.length === 0
      ? { status: 'ok', message: 'Generic assertion and evidence-reference infrastructure is present.' }
      : { status: 'error', message: 'Assertion infrastructure migrations are incomplete.', details: { missingTables: missingAssertionTables, missingIndexes: missingAssertionIndexes, repairHint: 'Run Vector migrations with `vector init` or the approved migration workflow, then rerun doctor.' } };
    const missingTemporalTables = Object.entries(health.temporalInfrastructure.tables).filter(([, present]) => !present).map(([name]) => name);
    const temporalInfrastructureCheck: DoctorCheck = missingTemporalTables.length === 0
      ? { status: 'ok', message: 'Temporal storage, projection, and repair infrastructure is present.' }
      : { status: 'error', message: 'Temporal infrastructure migrations are incomplete.', details: { missingTables: missingTemporalTables, repairHint: 'Run Vector migrations with `vector init` or the approved migration workflow, then rerun doctor.' } };
    const temporalOperational = health.temporalOperational;
    const lagging = temporalOperational?.projection.laggingWatermarks ?? 0;
    const failedWatermarks = temporalOperational?.projection.failedWatermarks ?? 0;
    const pendingWork = temporalOperational?.projection.pendingWork ?? 0;
    const failedWork = temporalOperational?.projection.failedWork ?? 0;
    const openRepairs = temporalOperational?.repairs.openBackfillRepairs ?? 0;
    const temporalOperationalCheck: DoctorCheck = missingTemporalTables.length > 0
      ? {
        status: 'warning',
        message: 'Temporal operational posture is unavailable until temporal infrastructure migrations are complete.',
        details: {
          missingTables: missingTemporalTables,
          repairHint: 'Run Vector migrations first, then rerun doctor for operational temporal diagnostics.',
        },
      }
      : failedWatermarks > 0 || failedWork > 0
        ? {
          status: 'error',
          message: 'Temporal projection has failed work that requires operator attention.',
          details: {
            maxCanonicalSourceSequence: temporalOperational?.projection.maxCanonicalSourceSequence ?? 0,
            laggingWatermarks: lagging,
            failedWatermarks,
            pendingWork,
            failedWork,
            openBackfillRepairs: openRepairs,
            repairHint: 'Investigate failed projection workers, inspect affected lifecycle events, and clear failed work before relying on projection consistency.',
          },
        }
        : lagging > 0 || pendingWork > 0 || openRepairs > 0
          ? {
            status: 'warning',
            message: 'Temporal projection or repair backlog is present; canonical reads remain the forensic source of truth.',
            details: {
              maxCanonicalSourceSequence: temporalOperational?.projection.maxCanonicalSourceSequence ?? 0,
              laggingWatermarks: lagging,
              failedWatermarks,
              pendingWork,
              failedWork,
              openBackfillRepairs: openRepairs,
              repairHint: 'Catch up lagging projections and resolve open backfill repairs before asserting fully current projection posture.',
            },
          }
          : {
            status: 'ok',
            message: 'Temporal projection and repair posture is current.',
            details: {
              maxCanonicalSourceSequence: temporalOperational?.projection.maxCanonicalSourceSequence ?? 0,
              laggingWatermarks: lagging,
              failedWatermarks,
              pendingWork,
              failedWork,
              openBackfillRepairs: openRepairs,
            },
          };

    let namespaceCheck: DoctorCheck;
    try {
      const selectedNamespace = await context.namespaces.get(namespace);
      namespaceCheck = selectedNamespace
        ? { status: 'ok', message: `Namespace '${namespace}' exists.` }
        : { status: 'error', message: `Namespace '${namespace}' does not exist.`, details: { namespace } };
    } catch (error) {
      namespaceCheck = {
        status: 'error',
        message: `Could not check namespace '${namespace}': ${error instanceof Error ? error.message : String(error)}`,
        details: { namespace },
      };
    }

    // P5A-07: count pending embedding-queue rows. The query is
    // independent of the embeddings.modelInfo() path below — if the
    // queue is unreachable the count fails closed (we surface a
    // warning) so the operator's hard-error decision depends on a
    // trustworthy count. The count rides the
    // `idx_embedding_queue_status` partial index (P5A-02 contribution;
    // `WHERE status IN ('pending', 'failed')`).
    let pendingEmbeddingCount = 0;
    let embeddingQueueCheck: DoctorCheck = { status: 'ok', message: 'No pending embedding-queue rows.' };
    try {
      pendingEmbeddingCount = await countPendingEmbeddingRows(context.storage);
    } catch (error) {
      embeddingQueueCheck = {
        status: 'warning',
        message: `Could not count pending embedding-queue rows: ${error instanceof Error ? error.message : String(error)}`,
        details: { pendingCount: null },
      };
    }

    // The hard-error trigger is the conjunction
    // `!providerConfigured && pendingCount > 0` — i.e. the operator
    // has not configured any embedding provider at all AND there are
    // eligible records waiting. The "provider configured but no
    // credentials" case is handled by the warning-tier `embeddings`
    // check below; conflating the two would conflate "broken" with
    // "backlog exists" (the P5A-07 invariant). Phase 5A gate
    // criterion #6: "doctor reports a hard error (not a warning) when
    // no embedding provider is configured while eligible records are
    // pending".
    const providerConfigured = Boolean(config.embedding.provider?.trim());
    if (embeddingQueueCheck.status === 'ok') {
      if (!providerConfigured && pendingEmbeddingCount > 0) {
        embeddingQueueCheck = {
          status: 'error',
          message: `No embedding provider is configured and ${pendingEmbeddingCount} record${pendingEmbeddingCount === 1 ? '' : 's'} ${pendingEmbeddingCount === 1 ? 'is' : 'are'} pending. Run \`vector embeddings status\` to inspect the backlog; configure an embedding provider (P5A-09) to drain it.`,
          details: { pendingCount: pendingEmbeddingCount },
        };
      } else if (!providerConfigured && pendingEmbeddingCount === 0) {
        embeddingQueueCheck = {
          status: 'ok',
          message: 'No embedding provider is configured and no rows are pending; no operator action required yet.',
          details: { pendingCount: 0 },
        };
      } else {
        embeddingQueueCheck = {
          status: 'ok',
          message: 'Embedding provider is configured; pending backlog is the worker\'s responsibility, not a doctor error.',
          details: { pendingCount: pendingEmbeddingCount },
        };
      }
    }

    const apiKeyConfigured = Boolean(config.embedding.apiKey?.trim() || process.env.OPENROUTER_API_KEY?.trim());
    const credentialsRequired = config.embedding.provider !== 'local';
    try {
      const model = await context.embeddings.modelInfo();
      const configured = !credentialsRequired || apiKeyConfigured;
      const embeddingsCheck: DoctorCheck = configured
        ? { status: 'ok', message: `Embedding provider '${model.provider}' is configured for model '${model.model}'.`, details: { provider: model.provider, model: model.model, dimensions: model.dimensions, supportsBatch: model.supportsBatch } }
        : { status: 'warning', message: `Embedding provider '${model.provider}' is available but no API key is configured.`, details: { provider: model.provider, model: model.model } };
      const moduleRuntime: DoctorCheck = context.moduleStartupFailure ? { status: 'error', message: `Domain module activation failed: ${context.moduleStartupFailure.message}`, details: { error: context.moduleStartupFailure } } : { status: 'ok', message: 'Domain module runtime is active.' };
      const checks = { config: configCheck, database: databaseCheck, pgvector: pgvectorCheck, migrations: migrationsCheck, moduleInfrastructure: moduleInfrastructureCheck, assertionInfrastructure: assertionInfrastructureCheck, temporalInfrastructure: temporalInfrastructureCheck, temporalOperational: temporalOperationalCheck, namespace: namespaceCheck, embeddings: embeddingsCheck, embeddingQueue: embeddingQueueCheck, moduleRuntime };
      return {
        ok: [configCheck, databaseCheck, pgvectorCheck, migrationsCheck, moduleInfrastructureCheck, assertionInfrastructureCheck, temporalInfrastructureCheck, namespaceCheck, moduleRuntime].every(statusIsOk) && embeddingQueueCheck.status !== 'error',
        embeddingsReady: embeddingsCheck.status === 'ok' && embeddingQueueCheck.status !== 'error',
        namespace,
        health,
        checks,
      };
    } catch (error) {
      const embeddingsCheck: DoctorCheck = {
        status: 'warning',
        message: `Embedding provider could not report model information: ${error instanceof Error ? error.message : String(error)}`,
      };
      const moduleRuntime: DoctorCheck = context.moduleStartupFailure ? { status: 'error', message: `Domain module activation failed: ${context.moduleStartupFailure.message}`, details: { error: context.moduleStartupFailure } } : { status: 'ok', message: 'Domain module runtime is active.' };
      const checks = { config: configCheck, database: databaseCheck, pgvector: pgvectorCheck, migrations: migrationsCheck, moduleInfrastructure: moduleInfrastructureCheck, assertionInfrastructure: assertionInfrastructureCheck, temporalInfrastructure: temporalInfrastructureCheck, temporalOperational: temporalOperationalCheck, namespace: namespaceCheck, embeddings: embeddingsCheck, embeddingQueue: embeddingQueueCheck, moduleRuntime };
      return {
        ok: [configCheck, databaseCheck, pgvectorCheck, migrationsCheck, moduleInfrastructureCheck, assertionInfrastructureCheck, temporalInfrastructureCheck, namespaceCheck, moduleRuntime].every(statusIsOk) && embeddingQueueCheck.status !== 'error',
        embeddingsReady: false,
        namespace,
        health,
        checks,
      };
    }
  },

  exitCode(input: DoctorInput, result: DoctorResult): number | undefined {
    return input.assertHealthy && !result.ok ? 1 : undefined;
  },
};