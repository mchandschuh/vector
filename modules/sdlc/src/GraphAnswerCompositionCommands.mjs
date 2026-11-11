import { composeGraphAnswerForPhase09, graphAnswerCompositionInputSchema } from './GraphAnswerCompositionAdapter.mjs';

export function createGraphAnswerCompositionCommands() {
  return [{
    apiVersion: 1,
    name: 'sdlc graph compose',
    command: 'sdlc graph compose',
    describe: 'Compose the existing bounded P7 graph answer for Phase 09 without resolving issues or exercising human authority',
    supportsCommandFile: true,
    inputSchema: graphAnswerCompositionInputSchema,
    builder: (yargs) => yargs.option('input', { type: 'string', demandOption: true }),
    parse: (argv) => JSON.parse(String(argv.input)),
    run: (input, context) => composeGraphAnswerForPhase09(input, context),
  }];
}