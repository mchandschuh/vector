import { architectureDecisionFinalizationInputSchema, ArchitectureDecisionFinalizationService } from './ArchitectureDecisionFinalizationService.mjs';

export function createArchitectureDecisionFinalizationCommands() {
  return [{
    apiVersion: 1,
    name: 'sdlc architecture decision finalize',
    command: 'sdlc architecture decision finalize',
    describe: 'Apply one exact named-human selection to a complete current architecture decision proposal using generic CAS',
    supportsCommandFile: true,
    inputSchema: architectureDecisionFinalizationInputSchema,
    builder: (yargs) => yargs.option('input', { type: 'string', demandOption: true }),
    parse: (argv) => JSON.parse(String(argv.input)),
    run: async (input, context) => new ArchitectureDecisionFinalizationService(context.records, context.relationships, context.mutationPlans).finalize(input, { namespace: context.namespace }),
  }];
}