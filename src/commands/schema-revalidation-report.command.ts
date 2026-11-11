import type { Argv } from 'yargs';
import type { VdbCommandContext } from '../core/contracts/VdbCommandContext.js';
import type { VdbCommandModule } from '../core/contracts/VdbCommandModule.js';
import type { SchemaRevalidationReportRecord } from '../core/schemas/SchemaService.js';

export interface SchemaRevalidationReportInput {
  logicalId: string;
  namespace?: string;
}

export interface SchemaRevalidationReportResult {
  logicalId: string;
  report: SchemaRevalidationReportRecord | null;
}

export const schemaRevalidationReportCommand: VdbCommandModule<SchemaRevalidationReportInput, SchemaRevalidationReportResult> = {
  apiVersion: 1,
  name: 'schema revalidation-report',
  command: 'schema revalidation-report <logical-id>',
  describe: 'Show the latest durable compatibility report for a schema candidate',
  examples: ['vector schema revalidation-report schema_decision --namespace default --json'],
  supportsCommandFile: true,
  builder(yargs: Argv): Argv {
    return yargs.positional('logical-id', {
      type: 'string', description: 'Schema logical ID', demandOption: 'Schema logical ID is required',
    });
  },
  parse(argv: unknown): SchemaRevalidationReportInput {
    const args = argv as { 'logical-id'?: string; namespace?: string };
    return { logicalId: args['logical-id'] || '', namespace: args.namespace };
  },
  async run(input: SchemaRevalidationReportInput, context: VdbCommandContext): Promise<SchemaRevalidationReportResult> {
    return {
      logicalId: input.logicalId,
      report: context.dryRun ? null : await context.schemas.getLatestRevalidationReport(input.logicalId, input.namespace || context.namespace),
    };
  },
};