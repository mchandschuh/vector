import type { Argv } from 'yargs';
import type { VdbCommandModule } from '../core/contracts/VdbCommandModule.js';
import { DEFAULT_LINEAGE_DEPTH, type LineageResult } from '../core/storage/RecordService.js';

export interface LineageInput { logicalId: string; depth: number; activeOnly: boolean; }

export const lineageCommand: VdbCommandModule<LineageInput, LineageResult> = {
  apiVersion: 1, name: 'lineage', command: 'lineage <logical-id>',
  describe: 'Show the lineage graph for a record',
  examples: ['vector lineage log_abc123', 'vector lineage log_abc123 --depth 5 --active-only'], supportsCommandFile: true,
  builder(yargs: Argv): Argv {
    return yargs.positional('logical-id', { type: 'string', description: 'Logical ID of the record', demandOption: 'Logical ID is required' })
      .option('depth', { type: 'number', description: 'Maximum lineage traversal depth', default: DEFAULT_LINEAGE_DEPTH })
      .option('active-only', { type: 'boolean', description: 'Only include active versions', default: false })
      .check((argv) => { if (!String(argv['logical-id'] ?? '').trim()) throw new Error('Logical ID is required'); if (!Number.isInteger(argv.depth) || Number(argv.depth) < 1) throw new Error('depth must be >= 1'); return true; });
  },
  parse(argv: unknown): LineageInput { const args = argv as { 'logical-id'?: string; depth?: number; 'active-only'?: boolean }; return { logicalId: args['logical-id'] ?? '', depth: args.depth ?? DEFAULT_LINEAGE_DEPTH, activeOnly: Boolean(args['active-only']) }; },
  run(input, context) { return context.records.getLineage(input.logicalId, { depth: input.depth, activeOnly: input.activeOnly }, context.namespace); },
};