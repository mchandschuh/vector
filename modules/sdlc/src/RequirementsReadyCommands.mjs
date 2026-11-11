import { evaluateRequirementsReady, requirementsReadyInputSchema } from './RequirementsReadyContract.mjs';

export function createRequirementsReadyCommands() {
  return [{
    apiVersion: 1,
    name: 'sdlc requirements ready',
    command: 'sdlc requirements ready',
    describe: 'Evaluate product-level requirements readiness from exact inputs without approval, repository binding, or Workflow authority',
    supportsCommandFile: true,
    inputSchema: requirementsReadyInputSchema,
    builder: (yargs) => yargs.option('input', { type: 'string', demandOption: true }),
    parse: (argv) => JSON.parse(String(argv.input)),
    run: async (input) => evaluateRequirementsReady(input),
  }];
}