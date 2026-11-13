/**
 * vdb init command
 *
 * Installs or upgrades core bootstrap schemas and relationship definitions on
 * an already-migrated database, then reports health. PostgreSQL migrations are
 * an explicit offline DevOps operation: `vector storage migrate`.
 */

import type { Argv } from 'yargs';
import type { VdbCommandModule } from '../core/contracts/VdbCommandModule.js';
import type { VdbCommandContext } from '../core/contracts/VdbCommandContext.js';
import type { HealthReport } from '../core/contracts/StorageProvider.js';
import { DefaultSchemaInstaller, type DefaultSchemaInstallResult } from '../core/schemas/DefaultSchemaInstaller.js';
import { RelationshipDefinitionService } from '../core/relationships/index.js';
import { loadCoreBootstrapContributions } from '../core/schemas/defaultSchemas.js';

/**
 * Parsed input for the init command.
 */
export interface InitInput {
  // Reserved for the stable result shape; reset is owned by `storage migrate`.
  reset: false;
}

/**
 * Result returned by the init command.
 */
export interface InitResult {
  reset: boolean;
  dryRun: boolean;
  database: string;
  health: HealthReport;
  schemas?: DefaultSchemaInstallResult;
  coreRelationshipDefinitions?: readonly { outcome: string; logicalId: string; recordId: string; version: number }[];
}

/**
 * The vdb `init` command module.
 */
export const initCommand: VdbCommandModule<InitInput, InitResult> = {
  apiVersion: 1,
  name: 'init',
  command: 'init',
  describe: 'Install or upgrade core bootstrap schemas and definitions after storage migration',
  authorityClass: 'admin',
  examples: [
    'vector init',
  ],
  supportsCommandFile: true,

  builder(yargs: Argv): Argv { return yargs; },

  parse(_argv: unknown): InitInput {
    return { reset: false };
  },

  async run(input: InitInput, context: VdbCommandContext): Promise<InitResult> {
    const { storage, config, dryRun } = context;

    if (dryRun) {
      const health = await storage.healthCheck();
      return {
        reset: input.reset,
        dryRun: true,
        database: config.database.database,
        health,
      };
    }

    const core = await loadCoreBootstrapContributions(config.cwd);
    const schemas = await new DefaultSchemaInstaller(context.schemas, core.schemas).install();
    if (!core.relationshipDefinitions.length) throw new Error('Protected core relationship definitions are missing from the core bootstrap catalog.');
    const definitionService = new RelationshipDefinitionService(context.storage, context.ids, context.clock, undefined, context.relationshipDefinitionResolver);
    const coreRelationshipDefinitions = await Promise.all(core.relationshipDefinitions.map((definition) => definitionService.install({ namespace: 'default', definition, installedBy: 'core-bootstrap', allowProtectedCoreDefault: true })));
    const health = await storage.healthCheck();

    return {
      reset: input.reset,
      dryRun: false,
      database: config.database.database,
      health,
      schemas,
      coreRelationshipDefinitions,
    };
  },
};
