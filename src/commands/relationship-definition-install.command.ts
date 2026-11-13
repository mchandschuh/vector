import type { Argv } from 'yargs';
import type { VdbCommandContext } from '../core/contracts/VdbCommandContext.js';
import type { VdbCommandModule } from '../core/contracts/VdbCommandModule.js';
import type { RelationshipTypeDefinition } from '../core/relationships/relationshipDefinition.js';

export interface RelationshipDefinitionInstallInput { readonly definition: string; }

/** Installs or upgrades one immutable, core-governed relationship-policy definition. */
export const relationshipDefinitionInstallCommand: VdbCommandModule<RelationshipDefinitionInstallInput, unknown> = {
  apiVersion: 1,
  name: 'relationship definition install',
  command: 'relationship definition install',
  describe: 'Install or upgrade an immutable relationship policy definition',
  authorityClass: 'admin',
  examples: ['vector relationship definition install --definition \'{"logicalId":"policy-always","predicate":"carries","category":"logical","carryPolicy":"always","ownerModuleId":"audit","ownerModuleVersion":"1"}\' --json'],
  supportsCommandFile: true,
  builder(yargs: Argv): Argv { return yargs.option('definition', { type: 'string', demandOption: 'Definition JSON is required', description: 'Complete relationship policy definition JSON' }); },
  parse(argv: unknown): RelationshipDefinitionInstallInput { return { definition: (argv as { definition?: string }).definition ?? '' }; },
  async run(input: RelationshipDefinitionInstallInput, context: VdbCommandContext) {
    let definition: RelationshipTypeDefinition;
    try { definition = JSON.parse(input.definition) as RelationshipTypeDefinition; }
    catch { throw new Error('definition must be valid JSON'); }
    if (context.dryRun) return { dryRun: true, namespace: context.namespace, logicalId: definition.logicalId };
    return context.relationshipDefinitions.install({ namespace: context.namespace, definition, installedBy: 'cli' });
  },
};