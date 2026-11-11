import { evaluateRiskPolicy, riskPolicyEvaluationInputSchema } from './RiskPolicyEvaluationContract.mjs';

export function createRiskPolicyEvaluationCommands() {
  return [{
    apiVersion: 1,
    name: 'sdlc risk evaluate',
    command: 'sdlc risk evaluate',
    describe: 'Evaluate an exact risk classification against an adopted policy without persistence, approval, or execution authority',
    supportsCommandFile: true,
    inputSchema: riskPolicyEvaluationInputSchema,
    builder: (yargs) => yargs.option('input', { type: 'string', demandOption: true }),
    parse: (argv) => JSON.parse(String(argv.input)),
    run: async (input) => evaluateRiskPolicy(input),
  }];
}