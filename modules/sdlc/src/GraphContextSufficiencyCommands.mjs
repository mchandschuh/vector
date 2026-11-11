import { classifyGraphContext, graphContextSufficiencyInputSchema } from './GraphContextSufficiencyClassifier.mjs';

export function createGraphContextSufficiencyCommands() {
  return [{
    apiVersion: 1,
    name: 'sdlc graph classify-context',
    command: 'sdlc graph classify-context',
    describe: 'Classify exact graph context as sufficient, partial, conflicting, insufficient, or human-decision without resolving it',
    supportsCommandFile: true,
    inputSchema: graphContextSufficiencyInputSchema,
    builder: (yargs) => yargs.option('input', { type: 'string', demandOption: true }),
    parse: (argv) => JSON.parse(String(argv.input)),
    run: async (input) => classifyGraphContext(input),
  }];
}