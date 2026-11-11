import type { Argv } from 'yargs';
import type { VdbCommandContext } from '../core/contracts/VdbCommandContext.js';
import type { VdbCommandModule } from '../core/contracts/VdbCommandModule.js';
import { groupRelationships, type GroupedRelationships } from './relationshipViews.js';

export interface RelationshipsInput {
  logicalId: string;
  includeLineage: boolean;
}

export interface RelationshipsResult {
  namespace: string;
  logicalId: string;
  relationships: GroupedRelationships;
  total: number;
}

/** Lists first-order incoming and outgoing relationships for one record. */
export const relationshipsCommand: VdbCommandModule<RelationshipsInput, RelationshipsResult> = {
  apiVersion: 1,
  name: 'relationships',
  command: 'relationships <logical-id>',
  describe: 'List direct relationships for a record',
  examples: ['vector relationships log_decision_backend', 'vector relationships log_decision_backend --include-lineage'],
  supportsCommandFile: true,

  builder(yargs: Argv): Argv {
    return yargs
      .positional('logical-id', { type: 'string', description: 'Logical ID of the record', demandOption: 'Logical ID is required' })
      .option('include-lineage', { type: 'boolean', description: 'Include lineage relationships', default: false });
  },

  parse(argv: unknown): RelationshipsInput {
    const args = argv as { 'logical-id'?: string; includeLineage?: boolean };
    return { logicalId: args['logical-id'] || '', includeLineage: Boolean(args.includeLineage) };
  },

  async run(input: RelationshipsInput, context: VdbCommandContext): Promise<RelationshipsResult> {
    await context.records.get(input.logicalId, context.namespace);
    const relationships = await context.relationships.listByRecord(input.logicalId, context.namespace);
    const grouped = groupRelationships(input.logicalId, relationships, input.includeLineage);
    return {
      namespace: context.namespace,
      logicalId: input.logicalId,
      relationships: grouped,
      total: grouped.logical.length + grouped.evidentiary.length + grouped.lineage.length,
    };
  },
};