import type { Argv } from 'yargs';
import type { VdbCommandContext } from '../core/contracts/VdbCommandContext.js';
import type { VdbCommandModule } from '../core/contracts/VdbCommandModule.js';
import type { RecordOutput } from '../core/storage/RecordService.js';
import { groupRelationships, type GroupedRelationships } from './relationshipViews.js';

export interface ExplainInput {
  logicalId: string;
  query?: string;
  includeLineage: boolean;
}

export interface ExplainResult {
  record: RecordOutput;
  explanation: {
    evaluated: boolean;
    query?: string;
    searchMode?: 'keyword';
    score?: number | null;
    matched: boolean;
  };
  relationships: GroupedRelationships;
}

/** Shows a record's stored context, direct relationships, and optional keyword-search score. */
export const explainCommand: VdbCommandModule<ExplainInput, ExplainResult> = {
  apiVersion: 1,
  name: 'explain',
  command: 'explain <logical-id>',
  describe: 'Explain a record and its direct relationship context',
  examples: ['vector explain log_decision_backend', 'vector explain log_decision_backend --for-query "why pgvector"'],
  supportsCommandFile: true,

  builder(yargs: Argv): Argv {
    return yargs
      .positional('logical-id', { type: 'string', description: 'Logical ID of the record', demandOption: 'Logical ID is required' })
      .option('for-query', { type: 'string', description: 'Keyword query whose exact search score should be shown' })
      .option('include-lineage', { type: 'boolean', description: 'Include lineage relationships', default: false });
  },

  parse(argv: unknown): ExplainInput {
    const args = argv as { 'logical-id'?: string; forQuery?: string; includeLineage?: boolean };
    return { logicalId: args['logical-id'] || '', query: args.forQuery?.trim() || undefined, includeLineage: Boolean(args.includeLineage) };
  },

  async run(input: ExplainInput, context: VdbCommandContext): Promise<ExplainResult> {
    const record = await context.records.get(input.logicalId, context.namespace);
    const relationships = await context.relationships.listByRecord(input.logicalId, context.namespace);
    const explanation: ExplainResult['explanation'] = { evaluated: false, matched: false };

    if (input.query) {
      const hits = await context.search.keywordSearch({ query: input.query, namespace: context.namespace });
      const hit = hits.find((candidate) => candidate.logicalId === record.logicalId);
      explanation.query = input.query;
      explanation.searchMode = 'keyword';
      explanation.evaluated = true;
      explanation.score = hit?.score ?? null;
      explanation.matched = hit !== undefined;
    }

    return { record, explanation, relationships: groupRelationships(input.logicalId, relationships, input.includeLineage) };
  },
};