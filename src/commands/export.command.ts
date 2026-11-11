import { writeFile } from 'node:fs/promises';
import type { Argv } from 'yargs';
import type { VdbCommandModule } from '../core/contracts/VdbCommandModule.js';

export interface ExportInput { readonly namespace?: string; readonly file: string; readonly temporal?: boolean; }
export const exportCommand: VdbCommandModule<ExportInput, { readonly file: string; readonly namespace: string; readonly counts: Record<string, number> }> = {
  apiVersion: 1, name: 'export', command: 'export', describe: 'Export deterministic version-aware Phase 2 JSONL including assertions', examples: ['vector export --file phase2.jsonl'], supportsCommandFile: true,
  builder(yargs: Argv): Argv { return yargs.option('file', { type: 'string', demandOption: true, description: 'Destination JSONL file.' }).option('temporal', { type: 'boolean', default: false, description: 'Export complete Phase 03 temporal history and projection metadata.' }); },
  parse(argv: unknown): ExportInput { const args = argv as { namespace?: string; file?: string; temporal?: boolean }; return { namespace: args.namespace, file: args.file ?? '', temporal: args.temporal === true }; },
  async run(input, context) { const temporal = input.temporal === true; const result = await context.transfers.export({ namespace: input.namespace ?? context.namespace, temporal }); if (!context.dryRun) await writeFile(input.file, `${result.lines.join('\n')}\n`, 'utf8'); return { file: input.file, namespace: result.namespace, counts: result.counts, temporal }; },
};