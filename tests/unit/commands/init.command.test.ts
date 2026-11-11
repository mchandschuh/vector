/**
 * Unit tests for the init command module.
 */

import { describe, it, expect, vi } from 'vitest';
import { initCommand } from '../../../src/commands/init.command.js';
import type { VdbCommandContext } from '../../../src/core/contracts/VdbCommandContext.js';
import type { HealthReport } from '../../../src/core/contracts/StorageProvider.js';
import { SchemaNotFoundError } from '../../../src/core/schemas/SchemaService.js';
import { loadCoreBootstrapContributions } from '../../../src/core/schemas/defaultSchemas.js';

function healthyReport(): HealthReport {
  return {
    ok: true,
    database: 'vdb_test',
    extensions: { vector: true, age: true },
    tables: {
      namespaces: true,
      logical_records: true,
      record_versions: true,
      relationships: true,
    },
    moduleInfrastructure: { installedModulesTable: true, activeRelationshipDefinitionsTable: true, indexes: { installedModulesLogicalId: true, installedModulesStatusModule: true, installedModulesRuntimeIdentityActive: true, activeDefinitionsPredicate: true, activeDefinitionsDefault: true, activeDefinitionsLookup: true } },
  };
}

function makeContext(opts: { dryRun?: boolean } = {}) {
  const migrate = vi.fn(async () => {});
  const execute = vi.fn(async () => 0);
  const healthCheck = vi.fn(async () => healthyReport());
  const query = vi.fn(async () => []);
  const transactionExecute = vi.fn(async () => 0);
  const withTransaction = vi.fn(async (fn: (tx: { query: typeof query; execute: typeof transactionExecute }) => Promise<unknown>) => fn({ query, execute: transactionExecute }));
  const ids = { generateRecordId: vi.fn(() => 'core-policy-record'), generate: vi.fn(() => 'id') };
  const clock = { now: vi.fn(() => '2026-01-01T00:00:00.000Z') };
  const schemas = {
    get: vi.fn(async () => { throw new SchemaNotFoundError('missing'); }),
    register: vi.fn(async () => ({})),
  };

  const context = {
    config: { database: { database: 'vdb_test' }, cwd: process.cwd() },
    dryRun: opts.dryRun ?? false,
    storage: { migrate, execute, query, withTransaction, healthCheck },
    schemas,
    ids,
    clock,
  } as unknown as VdbCommandContext;

  return { context, migrate, execute, query, transactionExecute, withTransaction, healthCheck, schemas, ids, clock };
}

describe('initCommand', () => {
  it('has no storage-reset option; reset belongs to storage migrate', () => {
    expect(initCommand.parse({ reset: true }, {} as VdbCommandContext)).toEqual({ reset: false });
    expect(initCommand.parse({}, {} as VdbCommandContext)).toEqual({ reset: false });
  });

  it('installs core bootstrap definitions and returns the health report without migrating', async () => {
    const { context, migrate, execute, healthCheck, schemas } = makeContext();
    const bootstrap = await loadCoreBootstrapContributions();

    const result = await initCommand.run({ reset: false }, context);

    expect(execute).not.toHaveBeenCalled();
    expect(migrate).not.toHaveBeenCalled();
    expect(healthCheck).toHaveBeenCalledOnce();
    expect(result).toEqual({
      reset: false,
      dryRun: false,
      database: 'vdb_test',
      health: healthyReport(),
      schemas: { installed: bootstrap.schemas.map((definition) => definition.logicalId), upgraded: [], unchanged: [] },
      coreRelationshipDefinitions: expect.arrayContaining([
        expect.objectContaining({ logicalId: 'relationship_definition_core_default', outcome: 'installed' }),
        expect.objectContaining({ logicalId: 'relationship_definition_core_evidentiary_default', outcome: 'installed' }),
      ]),
    });
    expect(schemas.register).toHaveBeenCalledTimes(bootstrap.schemas.length);
  });

  it('does not migrate in dry-run mode and only reports health', async () => {
    const { context, migrate, execute, healthCheck, schemas } = makeContext({ dryRun: true });

    const result = await initCommand.run({ reset: true }, context);

    expect(migrate).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
    expect(healthCheck).toHaveBeenCalledOnce();
    expect(schemas.register).not.toHaveBeenCalled();
    expect(result.dryRun).toBe(true);
  });
});
