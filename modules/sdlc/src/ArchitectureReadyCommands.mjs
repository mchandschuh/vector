import { ArchitectureReadyService } from './ArchitectureReadyService.mjs';
import { architectureReadyInputSchema, normalizeArchitectureReadyInput } from './ArchitectureReadyContract.mjs';

export function createArchitectureReadyCommands() {
  return [{
    apiVersion: 1,
    name: 'sdlc architecture ready',
    command: 'sdlc architecture ready',
    describe: 'Evaluate exact current product architecture inputs without persistence, risk acceptance, repository binding, or Workflow authority',
    supportsCommandFile: true,
    inputSchema: architectureReadyInputSchema,
    builder: (yargs) => yargs.option('input', { type: 'string', demandOption: true }),
    parse: (argv) => JSON.parse(String(argv.input)),
    run: async (input, context) => new ArchitectureReadyService(context.records, context.relationships).evaluate(normalizeArchitectureReadyInput(input)),
  }];
}