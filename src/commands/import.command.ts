import { readFile } from 'node:fs/promises';
import type { Argv } from 'yargs';
import type { VdbCommandModule } from '../core/contracts/VdbCommandModule.js';

export interface ImportInput { readonly file: string; readonly temporal?: boolean; }
export const importCommand: VdbCommandModule<ImportInput, import('../core/storage/JsonlTransferService.js').JsonlImportResult | { readonly dryRun: true; readonly file: string }> = {
  apiVersion: 1, name: 'import', command: 'import', describe: 'Atomically import a complete Phase 2 JSONL export including assertions', examples: ['vector import --file phase2.jsonl'], supportsCommandFile: true,
  builder(yargs: Argv): Argv { return yargs.option('file', { type: 'string', demandOption: true, description: 'Complete JSONL transfer file.' }).option('temporal', { type: 'boolean', default: false, description: 'Require a Phase 03 temporal JSONL document.' }); },
  parse(argv: unknown): ImportInput { const args = argv as { file?: string; temporal?: boolean }; return { file: args.file ?? '', temporal: args.temporal === true }; },
  async run(input, context) { const temporal = input.temporal === true; if (context.dryRun) return temporal ? { dryRun: true, file: input.file, temporal } : { dryRun: true, file: input.file }; const lines = (await readFile(input.file, 'utf8')).split(/\r?\n/); const result = await context.transfers.import({ lines }); if (temporal && !result.temporal) throw new Error('TEMPORAL_TRANSFER_REQUIRED'); return result; },
};