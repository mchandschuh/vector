import { describe, expect, it, vi } from 'vitest';

import { storageMigrateCommand } from '../../../src/commands/storage-migrate.command.js';
import type { VdbCommandContext } from '../../../src/core/contracts/VdbCommandContext.js';
import type { HealthReport } from '../../../src/core/contracts/StorageProvider.js';

function health(): HealthReport {
  return {
    ok: true,
    database: 'vdb_test',
    extensions: { vector: true, age: true },
    tables: { namespaces: true, logical_records: true, record_versions: true, relationships: true },
    moduleInfrastructure: { installedModulesTable: true, activeRelationshipDefinitionsTable: true, indexes: { installedModulesLogicalId: true, installedModulesStatusModule: true, installedModulesRuntimeIdentityActive: true, activeDefinitionsPredicate: true, activeDefinitionsDefault: true, activeDefinitionsLookup: true } },
    assertionInfrastructure: { relationshipAssertionsTable: true, assertionEvidenceRefsTable: true, indexes: { assertionsSourceExact: true, assertionsTargetExact: true, assertionsDefinitionRecord: true, assertionsIngestionSequence: true, evidenceReverseExact: true } },
    temporalInfrastructure: { tables: { recordTemporalRevisions: true, segments: true, revisions: true, events: true, projectionWork: true, projectionWatermarks: true, projectionRows: true, backfillRepairs: true } },
  };
}

function context(dryRun = false) {
  const migrate = vi.fn().mockResolvedValue(undefined);
  const execute = vi.fn().mockResolvedValue(0);
  const healthCheck = vi.fn().mockResolvedValue(health());
  return {
    context: { dryRun, config: { database: { database: 'vdb_test' } }, storage: { migrate, execute, healthCheck } } as unknown as VdbCommandContext,
    migrate,
    execute,
    healthCheck,
  };
}

describe('storageMigrateCommand', () => {
  it('parses only the destructive reset option', () => {
    expect(storageMigrateCommand.parse({ reset: true }, {} as VdbCommandContext)).toEqual({ reset: true });
    expect(storageMigrateCommand.parse({}, {} as VdbCommandContext)).toEqual({ reset: false });
    expect(storageMigrateCommand.supportsCommandFile).toBe(true);
  });

  it('migrates explicitly and reports post-migration health', async () => {
    const state = context();
    await expect(storageMigrateCommand.run({ reset: false }, state.context)).resolves.toEqual({ reset: false, dryRun: false, database: 'vdb_test', health: health() });
    expect(state.execute).not.toHaveBeenCalled();
    expect(state.migrate).toHaveBeenCalledOnce();
    expect(state.healthCheck).toHaveBeenCalledOnce();
  });

  it('performs reset before the explicit migration', async () => {
    const state = context();
    await storageMigrateCommand.run({ reset: true }, state.context);
    expect(state.execute).toHaveBeenCalledOnce();
    const resetSql = state.execute.mock.calls[0]![0] as string;
    expect(resetSql).toContain('DROP TABLE IF EXISTS namespaces CASCADE;');
    expect(resetSql).toContain('DROP TABLE IF EXISTS installed_modules CASCADE;');
    expect(resetSql).toContain('DROP TABLE IF EXISTS active_relationship_definitions CASCADE;');
    expect(resetSql).toContain('DROP TABLE IF EXISTS relationship_assertions CASCADE;');
    expect(resetSql).toContain('DROP TABLE IF EXISTS temporal_relationship_segments CASCADE;');
    expect(resetSql).toContain('DROP TABLE IF EXISTS embedding_queue CASCADE;');
    expect(resetSql).toContain('DROP TABLE IF EXISTS derived_retrieval_documents CASCADE;');
    for (const table of [
      'workflow_target_registrations',
      'workflow_dirty_targets',
      'workflow_readiness_projections',
      'workflow_queue',
      'workflow_attempts',
      'workflow_leases',
      'workflow_attempt_operations',
      'workflow_context_bundles',
      'workflow_candidates',
      'workflow_profile_declarations',
      'workflow_worker_registrations',
      'workflow_waits',
      'workflow_runner_sessions',
      'workflow_condition_notifications',
    ]) expect(resetSql).toContain(`DROP TABLE IF EXISTS ${table} CASCADE;`);
    expect(state.migrate).toHaveBeenCalledOnce();
    expect(state.execute.mock.invocationCallOrder[0]).toBeLessThan(state.migrate.mock.invocationCallOrder[0]);
  });

  it('reports health without reset or migration in dry-run mode', async () => {
    const state = context(true);
    await expect(storageMigrateCommand.run({ reset: true }, state.context)).resolves.toMatchObject({ reset: true, dryRun: true, database: 'vdb_test' });
    expect(state.execute).not.toHaveBeenCalled();
    expect(state.migrate).not.toHaveBeenCalled();
    expect(state.healthCheck).toHaveBeenCalledOnce();
  });
});