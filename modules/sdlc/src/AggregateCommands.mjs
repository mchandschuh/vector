import { aggregateError, aggregateValidationInputSchema, aggregateValidationResultSchema, validateAggregateInput } from './AggregateValidation.mjs';
import { buildAggregatePlan } from './AggregatePlanBuilder.mjs';
import { AGGREGATE_KINDS } from './AggregateValidation.mjs';

const parseJson = (value) => {
  try { return JSON.parse(String(value)); } catch { throw aggregateError(new Error('Aggregate input must be valid JSON.')); }
};

export function createAggregateCommands() {
  return [
    {
      apiVersion: 1,
      name: 'sdlc aggregate validate',
      command: 'sdlc aggregate validate',
      describe: 'Validate a trusted SDLC aggregate input without persistence, allocation, or authority effects',
      supportsCommandFile: true,
      inputSchema: aggregateValidationInputSchema,
      resultSchema: aggregateValidationResultSchema,
      builder: (yargs) => yargs
        .option('aggregate-kind', { type: 'string', choices: AGGREGATE_KINDS, demandOption: true, description: 'Trusted module-owned aggregate compiler kind' })
        .option('input', { type: 'string', demandOption: true, description: 'Closed aggregate JSON document' }),
      parse: (argv) => ({ aggregateKind: String(argv['aggregate-kind']), input: parseJson(argv.input) }),
      run: async (input, context) => {
        try {
          const validated = await validateAggregateInput(input, context);
          return Object.freeze({ status: 'validated', aggregateKind: validated.aggregateKind, persisted: false, dryRun: true, refs: validated.refs, warnings: Object.freeze([]) });
        } catch (error) {
          throw aggregateError(error);
        }
      },
    },
    {
      apiVersion: 1,
      name: 'sdlc aggregate plan',
      command: 'sdlc aggregate plan',
      describe: 'Preview a deterministic trusted SDLC aggregate mutation plan without persistence or allocation',
      supportsCommandFile: true,
      inputSchema: aggregateValidationInputSchema,
      resultSchema: aggregateValidationResultSchema,
      builder: (yargs) => yargs
        .option('aggregate-kind', { type: 'string', choices: AGGREGATE_KINDS, demandOption: true, description: 'Trusted module-owned aggregate compiler kind' })
        .option('input', { type: 'string', demandOption: true, description: 'Closed aggregate JSON document' }),
      parse: (argv) => ({ aggregateKind: String(argv['aggregate-kind']), input: parseJson(argv.input) }),
      run: async (input, context) => {
        try {
          const validated = await validateAggregateInput(input, context);
          const built = buildAggregatePlan(validated, context.namespace);
          if (!context.mutationPlans || typeof context.mutationPlans.validate !== 'function') throw new Error('Aggregate plan validation façade is unavailable.');
          await context.mutationPlans.validate(built.plan);
          return Object.freeze({ status: 'planned', persisted: false, dryRun: true, operationCount: built.plan.operations.length, planFingerprint: built.fingerprint, refs: validated.refs, children: Object.freeze(built.preview.operations.map((operation) => ({ ref: operation.ref, status: 'planned' }))), warnings: Object.freeze([]), plan: built.preview });
        } catch (error) {
          throw aggregateError(error);
        }
      },
    },
  ];
}