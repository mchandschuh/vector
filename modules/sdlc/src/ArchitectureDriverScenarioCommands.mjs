import { architectureDriverScenarioInputSchema, ArchitectureDriverScenarioService } from './ArchitectureDriverScenarioService.mjs';

export function createArchitectureDriverScenarioCommands() {
  return [{
    apiVersion: 1,
    name: 'sdlc architecture drivers apply',
    command: 'sdlc architecture drivers apply',
    describe: 'Persist exact non-authoritative architecture-driver scenarios on an architecture decision without selecting technology or evaluating readiness',
    supportsCommandFile: true,
    inputSchema: architectureDriverScenarioInputSchema,
    builder: (yargs) => yargs.option('input', { type: 'string', demandOption: true }),
    parse: (argv) => JSON.parse(String(argv.input)),
    run: async (input, context) => new ArchitectureDriverScenarioService(context.records).apply(input, { namespace: context.namespace }),
  }];
}