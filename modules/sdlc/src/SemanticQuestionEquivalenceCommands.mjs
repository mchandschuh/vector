import { createSemanticQuestionEquivalenceKey, semanticQuestionEquivalenceInputSchema } from './SemanticQuestionEquivalenceKey.mjs';

export function createSemanticQuestionEquivalenceCommands() {
  return [{
    apiVersion: 1,
    name: 'sdlc clarification equivalence-key',
    command: 'sdlc clarification equivalence-key',
    describe: 'Derive a semantic companion key for an existing clarification question without creating or mutating clarification state',
    supportsCommandFile: true,
    inputSchema: semanticQuestionEquivalenceInputSchema,
    builder: (yargs) => yargs.option('input', { type: 'string', demandOption: true }),
    parse: (argv) => JSON.parse(String(argv.input)),
    run: async (input) => createSemanticQuestionEquivalenceKey(input),
  }];
}