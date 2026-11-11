import { AtomicCriterionRequirementMutationService } from './AtomicCriterionRequirementMutationService.mjs';

const inputSchema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'SDLC atomic criterion requirement mutation input',
  description: 'Closed request that atomically advances a product-scoped criterion allocator and creates one draft requirement through the generic mutation-plan façade.',
  type: 'object', additionalProperties: false,
  required: ['productScope', 'statement', 'sourceIdempotencyKey'],
  properties: {
    productScope: { type: 'object', additionalProperties: false, required: ['namespace', 'logicalId'], description: 'Exact immutable product scope used to select the feature and allocator state.', properties: { namespace: { type: 'string', minLength: 1, description: 'Namespace containing the product and allocator records.' }, logicalId: { type: 'string', minLength: 1, description: 'Feature product logical identity.' } } },
    statement: { type: 'string', minLength: 1, maxLength: 2000, description: 'Criterion statement persisted into the new requirement.' },
    sourceIdempotencyKey: { type: 'string', minLength: 1, description: 'Stable compound-operation retry identity.' },
    requirementKind: { type: 'string', enum: ['functional', 'non-functional', 'constraint', 'interface', 'security', 'compliance', 'other'], description: 'Existing requirement kind used by the generic requirement schema.' },
    title: { type: 'string', minLength: 1, description: 'Draft requirement title.' },
    actorId: { type: 'string', minLength: 1, description: 'Attributed service actor for the governed product-to-requirement relationship.' },
  },
  examples: [{ productScope: { namespace: 'team', logicalId: 'feature.product' }, statement: 'The application starts without an error.', sourceIdempotencyKey: 'atomic-1', requirementKind: 'functional', title: 'Startup requirement', actorId: 'sdlc-service' }],
  'x-negativeExamples': [{ name: 'missing-statement', data: { productScope: { namespace: 'team', logicalId: 'feature.product' }, sourceIdempotencyKey: 'atomic-1' }, reason: 'The closed atomic request requires a non-empty statement.' }, { name: 'unknown-authority', data: { productScope: { namespace: 'team', logicalId: 'feature.product' }, statement: 'Works.', sourceIdempotencyKey: 'atomic-1', approved: true }, reason: 'The closed request rejects unsupported approval fields.' }],
};

export function createAtomicCriterionRequirementMutationCommands() {
  return [{ apiVersion: 1, name: 'sdlc criterion requirement create', command: 'sdlc criterion requirement create', describe: 'Atomically allocate one criterion and create its draft requirement through a generic mutation plan', supportsCommandFile: true, inputSchema, builder: (yargs) => yargs.option('input', { type: 'string', demandOption: true }), parse: (argv) => JSON.parse(String(argv.input)), run: async (input, context) => new AtomicCriterionRequirementMutationService(context.records, context.mutationPlans).mutate(input, context) }];
}