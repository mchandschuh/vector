import { planQuestions, questionPlanningInputSchema } from './QuestionPlanningPolicy.mjs';

export function createQuestionPlanningCommands() {
  return [{
    apiVersion: 1,
    name: 'sdlc clarification plan',
    command: 'sdlc clarification plan',
    describe: 'Order and batch exact clarification candidates under explicit dependency and budget policy without persistence or human-answer authority',
    supportsCommandFile: true,
    inputSchema: questionPlanningInputSchema,
    builder: (yargs) => yargs.option('input', { type: 'string', demandOption: true }),
    parse: (argv) => JSON.parse(String(argv.input)),
    run: async (input) => planQuestions(input),
  }];
}