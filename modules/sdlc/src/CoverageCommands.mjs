import { sdlcCoverageEvaluator } from './SdlcCoverageEvaluator.mjs';

export function createCoverageCommands() {
  return [{ apiVersion: 1, name: 'sdlc coverage evaluate', command: 'sdlc coverage evaluate', describe: 'Evaluate exact mapped coverage without accepting work or manufacturing evidence', supportsCommandFile: true, inputSchema: { title: 'SDLC coverage evaluation input', type: 'object', additionalProperties: false, required: ['mappings', 'policy'], properties: { mappings: { type: 'array', items: { type: 'object' } }, policy: { type: 'object' } } }, builder: (yargs) => yargs.option('input', { type: 'string', demandOption: true }), parse: (argv) => JSON.parse(String(argv.input)), run: async (input) => sdlcCoverageEvaluator.evaluate(input) }];
}