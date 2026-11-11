import { ambiguityDispositionInputSchema, evaluateAmbiguityDisposition } from './AmbiguityDispositionPolicy.mjs';

export function createAmbiguityDispositionCommands() {
  return [{
    apiVersion: 1,
    name: 'sdlc ambiguity disposition',
    command: 'sdlc ambiguity disposition',
    describe: 'Select a bounded ambiguity disposition without creating questions, applying defaults, resolving issues, or mutating state',
    supportsCommandFile: true,
    inputSchema: ambiguityDispositionInputSchema,
    builder: (yargs) => yargs.option('input', { type: 'string', demandOption: true }),
    parse: (argv) => JSON.parse(String(argv.input)),
    run: async (input) => evaluateAmbiguityDisposition(input),
  }];
}