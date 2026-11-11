import { architectureDecisionProposalInputSchema, ArchitectureDecisionProposalService } from './ArchitectureDecisionProposalService.mjs';

export function createArchitectureDecisionProposalCommands() {
  return [{
    apiVersion: 1,
    name: 'sdlc architecture decision proposals apply',
    command: 'sdlc architecture decision proposals apply',
    describe: 'Persist bounded architecture decision proposal material without selecting or finalizing the architecture',
    supportsCommandFile: true,
    inputSchema: architectureDecisionProposalInputSchema,
    builder: (yargs) => yargs.option('input', { type: 'string', demandOption: true }),
    parse: (argv) => JSON.parse(String(argv.input)),
    run: async (input, context) => new ArchitectureDecisionProposalService(context.records).apply(input, { namespace: context.namespace }),
  }];
}