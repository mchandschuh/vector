import { sdlcGraphAnswerProvider } from './SdlcGraphAnswerProvider.mjs';

export function createGraphAnswerCommands() {
  return [{
    apiVersion: 1,
    name: 'sdlc graph answer',
    command: 'sdlc graph answer',
    describe: 'Return a bounded authorized graph fact result without human authority',
    supportsCommandFile: true,
    inputSchema: { title: 'SDLC bounded graph answer input', type: 'object', additionalProperties: false, required: ['anchor'], properties: { anchor: { type: 'string', minLength: 1 }, namespace: { type: 'string', minLength: 1 }, predicates: { type: 'array', items: { type: 'string', minLength: 1 } }, maxDepth: { type: 'integer', minimum: 0, maximum: 3 }, maxNodes: { type: 'integer', minimum: 1, maximum: 100 }, maxPaths: { type: 'integer', minimum: 1, maximum: 100 } } },
    builder: (yargs) => yargs.option('input', { type: 'string', demandOption: true }),
    parse: (argv) => JSON.parse(String(argv.input)),
    run: (input, context) => sdlcGraphAnswerProvider.answer(input, context),
  }];
}