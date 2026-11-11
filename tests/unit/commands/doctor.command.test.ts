import { describe, expect, it, vi } from 'vitest';
import { doctorCommand } from '../../../src/commands/doctor.command.js';
import type { HealthReport } from '../../../src/core/contracts/StorageProvider.js';
import type { VdbCommandContext } from '../../../src/core/contracts/VdbCommandContext.js';

const healthy = (): HealthReport => ({
  ok: true,
  database: 'vdb_test',
  extensions: { vector: true, age: true },
  tables: { namespaces: true, logical_records: true, record_versions: true, relationships: true },
  moduleInfrastructure: { installedModulesTable: true, activeRelationshipDefinitionsTable: true, indexes: { installedModulesLogicalId: true, installedModulesStatusModule: true, installedModulesRuntimeIdentityActive: true, activeDefinitionsPredicate: true, activeDefinitionsDefault: true, activeDefinitionsLookup: true } },
  assertionInfrastructure: { relationshipAssertionsTable: true, assertionEvidenceRefsTable: true, indexes: { assertionsSourceExact: true, assertionsTargetExact: true, assertionsDefinitionRecord: true, assertionsIngestionSequence: true, evidenceReverseExact: true } },
  temporalInfrastructure: { tables: { recordTemporalRevisions: true, segments: true, revisions: true, events: true, projectionWork: true, projectionWatermarks: true, backfillRepairs: true } },
  temporalOperational: {
    projection: { maxCanonicalSourceSequence: 10, pendingWork: 0, failedWork: 0, laggingWatermarks: 0, failedWatermarks: 0 },
    repairs: { openBackfillRepairs: 0 },
  },
});

function makeContext(overrides: Partial<VdbCommandContext> = {}): VdbCommandContext {
  return {
    config: { database: { host: 'localhost', port: 5432, database: 'vdb_test', user: 'postgres', password: '' }, embedding: { provider: 'openrouter', model: 'test-model', apiKey: 'test-key' } },
    namespace: 'default',
    storage: { healthCheck: vi.fn().mockResolvedValue(healthy()) },
    namespaces: { get: vi.fn().mockResolvedValue({ name: 'default' }) },
    embeddings: { modelInfo: vi.fn().mockResolvedValue({ provider: 'openrouter', model: 'test-model', dimensions: 1536, supportsBatch: true }) },
    ...overrides,
  } as unknown as VdbCommandContext;
}

describe('doctorCommand', () => {
  it('returns a safe, fully healthy read-only diagnostic report', async () => {
    const context = makeContext();
    expect(doctorCommand.parse({})).toEqual({ assertHealthy: false });

    const result = await doctorCommand.run({}, context);

    expect(result).toMatchObject({ ok: true, embeddingsReady: true, namespace: 'default' });
    expect(result.checks).toEqual(expect.objectContaining({
      config: expect.objectContaining({ status: 'ok' }),
      database: expect.objectContaining({ status: 'ok' }),
      pgvector: expect.objectContaining({ status: 'ok' }),
      migrations: expect.objectContaining({ status: 'ok' }),
      moduleInfrastructure: expect.objectContaining({ status: 'ok' }),
      assertionInfrastructure: expect.objectContaining({ status: 'ok' }),
      temporalInfrastructure: expect.objectContaining({ status: 'ok' }),
      temporalOperational: expect.objectContaining({ status: 'ok', details: expect.objectContaining({ maxCanonicalSourceSequence: 10 }) }),
      namespace: expect.objectContaining({ status: 'ok' }),
      embeddings: expect.objectContaining({ status: 'ok' }),
    }));
    expect(context.storage.healthCheck).toHaveBeenCalledOnce();
    expect(context.namespaces.get).toHaveBeenCalledWith('default');
    expect(context.embeddings.modelInfo).toHaveBeenCalledOnce();
  });

  it('distinguishes missing assertion infrastructure and reports the precise repair scope', async () => {
    const result = await doctorCommand.run({}, makeContext({
      storage: { healthCheck: vi.fn().mockResolvedValue({ ...healthy(), ok: false, assertionInfrastructure: { ...healthy().assertionInfrastructure, relationshipAssertionsTable: false, indexes: { ...healthy().assertionInfrastructure.indexes, evidenceReverseExact: false } } }) } as never,
    }));
    expect(result.ok).toBe(false);
    expect(result.checks.database.status).toBe('ok');
    expect(result.checks.assertionInfrastructure).toMatchObject({ status: 'error', details: { missingTables: ['relationship_assertions'], missingIndexes: ['evidenceReverseExact'] } });
  });

  it('distinguishes missing module projection infrastructure from database connectivity', async () => {
    const result = await doctorCommand.run({}, makeContext({
      storage: { healthCheck: vi.fn().mockResolvedValue({ ...healthy(), ok: false, moduleInfrastructure: { ...healthy().moduleInfrastructure, installedModulesTable: false, indexes: { ...healthy().moduleInfrastructure.indexes, activeDefinitionsDefault: false } } }) } as never,
    }));

    expect(result.ok).toBe(false);
    expect(result.checks.database.status).toBe('ok');
    expect(result.checks.migrations.status).toBe('ok');
    expect(result.checks.moduleInfrastructure).toMatchObject({ status: 'error', details: { missingTables: ['installed_modules'], missingIndexes: ['activeDefinitionsDefault'] } });
  });

  it('reports missing temporal stores with an actionable generic repair hint', async () => {
    const result = await doctorCommand.run({}, makeContext({ storage: { healthCheck: vi.fn().mockResolvedValue({ ...healthy(), ok: false, temporalInfrastructure: { tables: { ...healthy().temporalInfrastructure.tables, backfillRepairs: false, projectionWork: false } } }) } as never }));
    expect(result.ok).toBe(false);
    expect(result.checks.temporalInfrastructure).toMatchObject({ status: 'error', details: { missingTables: ['projectionWork', 'backfillRepairs'] } });
    expect(result.checks.temporalOperational).toMatchObject({ status: 'warning', details: { missingTables: ['projectionWork', 'backfillRepairs'] } });
  });

  it('reports lagging temporal projection posture as warning with actionable details', async () => {
    const result = await doctorCommand.run({}, makeContext({
      storage: {
        healthCheck: vi.fn().mockResolvedValue({
          ...healthy(),
          temporalOperational: {
            projection: { maxCanonicalSourceSequence: 33, pendingWork: 2, failedWork: 0, laggingWatermarks: 1, failedWatermarks: 0 },
            repairs: { openBackfillRepairs: 4 },
          },
        }),
      } as never,
    }));
    expect(result.ok).toBe(true);
    expect(result.checks.temporalOperational).toMatchObject({
      status: 'warning',
      details: {
        maxCanonicalSourceSequence: 33,
        pendingWork: 2,
        laggingWatermarks: 1,
        openBackfillRepairs: 4,
      },
    });
  });

  it('reports failed temporal projection posture as error with repair guidance', async () => {
    const result = await doctorCommand.run({}, makeContext({
      storage: {
        healthCheck: vi.fn().mockResolvedValue({
          ...healthy(),
          temporalOperational: {
            projection: { maxCanonicalSourceSequence: 12, pendingWork: 1, failedWork: 2, laggingWatermarks: 0, failedWatermarks: 1 },
            repairs: { openBackfillRepairs: 0 },
          },
        }),
      } as never,
    }));
    expect(result.ok).toBe(true);
    expect(result.checks.temporalOperational).toMatchObject({
      status: 'error',
      details: {
        failedWork: 2,
        failedWatermarks: 1,
        repairHint: expect.stringContaining('failed projection workers'),
      },
    });
  });

  it('reports missing pgvector, migrations, and namespace without changing state', async () => {
    const context = makeContext({
      namespace: 'missing',
      storage: { healthCheck: vi.fn().mockResolvedValue({ ...healthy(), ok: false, extensions: { vector: false, age: true }, tables: { namespaces: true, logical_records: false, record_versions: false, relationships: true } }) } as never,
      namespaces: { get: vi.fn().mockResolvedValue(null) } as never,
    });

    const result = await doctorCommand.run({}, context);

    expect(result.ok).toBe(false);
    expect(result.checks.pgvector.status).toBe('error');
    expect(result.checks.migrations).toMatchObject({ status: 'error', details: { missingTables: ['logical_records', 'record_versions'] } });
    expect(result.checks.namespace).toMatchObject({ status: 'error', details: { namespace: 'missing' } });
  });

  it('warns about absent embedding credentials without exposing a secret', async () => {
    vi.stubEnv('OPENROUTER_API_KEY', '');
    const context = makeContext({
      config: { database: { host: 'localhost', port: 5432, database: 'vdb_test', user: 'postgres', password: 'do-not-expose' }, embedding: { provider: 'openrouter', model: 'test-model' } } as never,
    });

    const result = await doctorCommand.run({}, context);

    expect(result.ok).toBe(true);
    expect(result.embeddingsReady).toBe(false);
    expect(result.checks.embeddings.status).toBe('warning');
    expect(JSON.stringify(result)).not.toContain('do-not-expose');
    vi.unstubAllEnvs();
  });

  it('keeps storage diagnostics available when model inspection fails', async () => {
    const context = makeContext({
      embeddings: { modelInfo: vi.fn().mockRejectedValue(new Error('provider unavailable')) } as never,
    });

    const result = await doctorCommand.run({}, context);

    expect(result.ok).toBe(true);
    expect(result.embeddingsReady).toBe(false);
    expect(result.checks.embeddings).toMatchObject({ status: 'warning', message: expect.stringContaining('provider unavailable') });
  });

  it('reports a captured module startup failure without suppressing core diagnostics', async () => {
    const result = await doctorCommand.run({}, makeContext({ moduleStartupFailure: { code: 'MODULE_CONFLICT', message: 'active module conflict', details: { moduleId: 'fixture' } } }));
    expect(result.ok).toBe(false);
    expect(result.checks.moduleRuntime).toMatchObject({ status: 'error', details: { error: { code: 'MODULE_CONFLICT' } } });
    expect(result.checks.database.status).toBe('ok');
  });

  it('provides an automation-safe non-zero exit only when assert-healthy observes a required failure', async () => {
    const unhealthy = await doctorCommand.run({ assertHealthy: true }, makeContext({ namespace: 'missing', namespaces: { get: vi.fn().mockResolvedValue(null) } as never }));
    expect(doctorCommand.exitCode?.({ assertHealthy: true }, unhealthy)).toBe(1);
    expect(doctorCommand.exitCode?.({ assertHealthy: false }, unhealthy)).toBeUndefined();
    const healthyResult = await doctorCommand.run({ assertHealthy: true }, makeContext());
    expect(doctorCommand.exitCode?.({ assertHealthy: true }, healthyResult)).toBeUndefined();
  });

  it('P5A-07: embeddingQueue fires hard error when no provider configured AND pending rows exist; stays ok otherwise', async () => {
    // Sub-case (a): provider absent + 1 pending row → hard error.
    const noProviderCtx = makeContext({
      config: { database: { host: 'localhost', port: 5432, database: 'vdb_test', user: 'postgres', password: '' }, embedding: { provider: '', model: '' } },
      storage: {
        healthCheck: vi.fn().mockResolvedValue(healthy()),
        query: vi.fn().mockImplementation(async <T = unknown>(sql: string): Promise<T[]> => {
          if (/SELECT COUNT\(\*\)::int AS n FROM embedding_queue WHERE status = 'pending'/i.test(sql)) {
            return [{ n: 1 } as unknown as T];
          }
          return [];
        }),
      },
    });
    const noProviderResult = await doctorCommand.run({}, noProviderCtx);
    expect(noProviderResult.checks.embeddingQueue, 'no provider + 1 pending → hard error').toMatchObject({
      status: 'error',
      details: { pendingCount: 1 },
    });
    expect(noProviderResult.checks.embeddingQueue.message, 'message includes the one-line pointer to the status command').toContain('vector embeddings status');
    expect(noProviderResult.ok, 'hard error flips result.ok to false').toBe(false);
    expect(noProviderResult.embeddingsReady, 'embeddingsReady is false (no provider)').toBe(false);

    // Sub-case (b): provider configured + 1 pending row → ok (worker responsibility, not doctor error).
    const providerConfiguredCtx = makeContext({
      storage: {
        healthCheck: vi.fn().mockResolvedValue(healthy()),
        query: vi.fn().mockImplementation(async <T = unknown>(sql: string): Promise<T[]> => {
          if (/SELECT COUNT\(\*\)::int AS n FROM embedding_queue WHERE status = 'pending'/i.test(sql)) {
            return [{ n: 1 } as unknown as T];
          }
          return [];
        }),
      },
    });
    const providerConfiguredResult = await doctorCommand.run({}, providerConfiguredCtx);
    expect(providerConfiguredResult.checks.embeddingQueue, 'with provider configured, embeddingQueue is ok').toMatchObject({
      status: 'ok',
      details: { pendingCount: 1 },
    });
    expect(providerConfiguredResult.ok, 'ok is true (no hard error)').toBe(true);

    // Sub-case (c): provider absent + 0 pending rows → ok (no backlog to flag; "backlog exists" is NOT conflated with "broken").
    const noProviderNoPendingCtx = makeContext({
      config: { database: { host: 'localhost', port: 5432, database: 'vdb_test', user: 'postgres', password: '' }, embedding: { provider: '', model: '' } },
      storage: {
        healthCheck: vi.fn().mockResolvedValue(healthy()),
        query: vi.fn().mockImplementation(async <T = unknown>(sql: string): Promise<T[]> => {
          if (/SELECT COUNT\(\*\)::int AS n FROM embedding_queue WHERE status = 'pending'/i.test(sql)) {
            return [{ n: 0 } as unknown as T];
          }
          return [];
        }),
      },
    });
    const noProviderNoPendingResult = await doctorCommand.run({}, noProviderNoPendingCtx);
    expect(noProviderNoPendingResult.checks.embeddingQueue, 'no provider + 0 pending → ok').toMatchObject({
      status: 'ok',
      details: { pendingCount: 0 },
    });
    expect(noProviderNoPendingResult.checks.embeddingQueue.message, 'message references no rows pending').toContain('no rows are pending');
  });
});