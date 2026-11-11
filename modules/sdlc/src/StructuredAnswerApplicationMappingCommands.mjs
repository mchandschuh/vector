import { createStructuredAnswerMapping, structuredAnswerMappingInputSchema } from './StructuredAnswerApplicationMapping.mjs';

export function createStructuredAnswerApplicationMappingCommands() {
  return [{
    apiVersion: 1,
    name: 'sdlc answer mapping validate',
    command: 'sdlc answer mapping validate',
    describe: 'Validate a structured human-answer mapping without applying the answer or mutating clarification state',
    supportsCommandFile: true,
    inputSchema: structuredAnswerMappingInputSchema,
    builder: (yargs) => yargs.option('input', { type: 'string', demandOption: true }),
    parse: (argv) => JSON.parse(String(argv.input)),
    run: async (input) => createStructuredAnswerMapping(input),
  }];
}