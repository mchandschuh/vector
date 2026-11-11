import { classifyRiskSignals, riskClassificationInputSchema } from './RiskClassificationContract.mjs';

export function createRiskClassificationCommands() {
  return [{
    apiVersion: 1,
    name: 'sdlc risk classify',
    command: 'sdlc risk classify',
    describe: 'Classify explicit product risk/domain signals without persistence, risk acceptance, or architecture selection',
    supportsCommandFile: true,
    inputSchema: riskClassificationInputSchema,
    builder: (yargs) => yargs.option('input', { type: 'string', demandOption: true }),
    parse: (argv) => JSON.parse(String(argv.input)),
    run: async (input, context) => classifyRiskSignals(input, { namespace: context.namespace }),
  }];
}