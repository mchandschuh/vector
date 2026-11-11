import type { Argv } from 'yargs';
import type { VdbCommandModule } from '../core/contracts/VdbCommandModule.js';
import type { RetrievalEvaluationInput, RetrievalEvaluationResult } from '../core/retrieval/RetrievalEvaluationService.js';

export interface RetrievalEvaluateCommandInput extends Omit<RetrievalEvaluationInput, 'namespace'> {}
export const retrievalEvaluateCommand: VdbCommandModule<RetrievalEvaluateCommandInput, RetrievalEvaluationResult> = {
  apiVersion: 1, name: 'retrieval evaluate', command: 'retrieval evaluate', describe: 'Evaluate ranked retrieval results against a fixed gold fixture (P5B-11)', supportsCommandFile: true,
  inputSchema: { title: 'retrieval evaluate input', type: 'object', additionalProperties: false, required: ['configuration', 'cases'], properties: { configuration: { type: 'object' }, cases: { type: 'array', minItems: 1 } } },
  builder(yargs: Argv): Argv { return yargs.option('input', { type: 'string', demandOption: true, description: 'JSON evaluation fixture and exact configuration.' }); },
  parse(argv: unknown): RetrievalEvaluateCommandInput { const raw = (argv as Record<string, unknown>).input; try { return JSON.parse(String(raw)) as RetrievalEvaluateCommandInput; } catch { throw new Error('input must be valid evaluation JSON.'); } },
  async run(input, context) { return context.retrievalEvaluations.run({ ...input, namespace: context.namespace }, { dryRun: context.dryRun }); },
};