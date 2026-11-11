import { HumanClarificationAnswerService } from './HumanClarificationAnswerService.mjs';
import { SuccessorPackageService } from './SuccessorPackageService.mjs';

const exactRef = { type: 'object', additionalProperties: false, required: ['namespace', 'logicalId', 'recordId', 'version'], properties: { namespace: { type: 'string', minLength: 1 }, logicalId: { type: 'string', minLength: 1 }, recordId: { type: 'string', minLength: 1 }, version: { type: 'integer', minimum: 1 } } };
const schema = {
  title: 'SDLC human clarification answer input', type: 'object', additionalProperties: false,
  required: ['clarificationRef', 'targetRef', 'questionId', 'expectedVersion', 'waitRef', 'waitId', 'attemptId', 'condition', 'actor', 'answer', 'selectedLanguage', 'sourceAuthority', 'sourceIdempotencyKey', 'predecessorRefs', 'successorInputs'],
  properties: {
    clarificationRef: exactRef, targetRef: exactRef, questionId: { type: 'string', minLength: 1 }, expectedVersion: { type: 'integer', minimum: 1 }, waitRef: exactRef,
    waitId: { type: 'string', minLength: 1 }, attemptId: { type: 'string', minLength: 1 }, condition: { type: 'object' }, actor: { type: 'object' }, answer: {}, selectedLanguage: { type: 'string', minLength: 1 }, explanation: { type: 'string' }, sourceAuthority: { type: 'string', minLength: 1 }, sourceIdempotencyKey: { type: 'string', minLength: 1 },
    predecessorRefs: { type: 'object' }, successorInputs: { type: 'object' }, languagePolicy: { type: 'object' }, predecessorWorkPayload: { type: 'object' }, successorRefs: { type: 'object' },
  },
};

export function createHumanClarificationAnswerCommands() {
  return [{
    apiVersion: 1, name: 'sdlc clarify answer', command: 'sdlc clarify answer', describe: 'Accept one intended-human clarification answer and delegate bounded successor readiness', supportsCommandFile: true, inputSchema: schema,
    builder: (yargs) => yargs.option('input', { type: 'string', demandOption: true }),
    parse: (argv) => JSON.parse(String(argv.input)),
    run: async (input, context) => new HumanClarificationAnswerService(context.records, context.workflowWaits, context.workflowReconciliation, new SuccessorPackageService(context.records, context.workflowTargets, () => context.clock.now()), () => context.clock.now()).answer(input),
  }];
}