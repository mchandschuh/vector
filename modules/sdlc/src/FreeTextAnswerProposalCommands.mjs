import { freeTextAnswerProposalInputSchema, interpretFreeTextAnswer } from './FreeTextAnswerProposalInterpreter.mjs';

export function createFreeTextAnswerProposalCommands() {
  return [{
    apiVersion: 1,
    name: 'sdlc free-text proposal interpret',
    command: 'sdlc free-text proposal interpret',
    describe: 'Interpret exact human free text into a bounded non-authoritative proposal without persistence or finalization',
    supportsCommandFile: true,
    inputSchema: freeTextAnswerProposalInputSchema,
    builder: (yargs) => yargs.option('input', { type: 'string', demandOption: true }),
    parse: (argv) => JSON.parse(String(argv.input)),
    run: async (input) => interpretFreeTextAnswer(input),
  }];
}