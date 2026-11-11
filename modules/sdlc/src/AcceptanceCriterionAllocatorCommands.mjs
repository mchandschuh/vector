import { AcceptanceCriterionAllocatorService, acceptanceCriterionAllocatorSchema } from './AcceptanceCriterionAllocatorService.mjs';
import { DurableAcceptanceCriterionAllocatorService } from './DurableAcceptanceCriterionAllocatorService.mjs';

const durableAcceptanceCriterionAllocatorSchema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'SDLC durable acceptance criterion allocation input',
  description: 'Closed product-scoped request for durable acceptance criterion allocation through generic immutable records and bounded expected-version CAS.',
  type: 'object',
  additionalProperties: false,
  required: ['productScope', 'statement', 'sourceIdempotencyKey', 'allocatorState'],
  properties: {
    productScope: { type: 'object', additionalProperties: false, required: ['namespace', 'logicalId'], description: 'Immutable product scope independent of mutable product-record versions.', properties: { namespace: { type: 'string', minLength: 1, description: 'Namespace containing the product logical record.' }, logicalId: { type: 'string', minLength: 1, description: 'Stable product logical identity used to select one allocator record.' } } },
    statement: { type: 'string', minLength: 1, maxLength: 2000, description: 'Human-readable criterion statement used for deterministic identity readability.' },
    sourceIdempotencyKey: { type: 'string', minLength: 1, description: 'Stable retry identity for this exact scope and statement.' },
    allocatorState: {
      type: 'object',
      additionalProperties: false,
      description: 'Backward-compatible candidate state accepted by the command-file contract; durable execution reads the generic persisted allocator record instead.',
      required: ['productScope', 'nextNumber', 'allocations'],
      properties: {
        kind: { const: 'criterion-allocator-state', description: 'Optional durable state classification retained when a caller supplies a persisted candidate.' },
        productScope: acceptanceCriterionAllocatorSchema.properties.allocatorState.properties.productScope,
        nextNumber: acceptanceCriterionAllocatorSchema.properties.allocatorState.properties.nextNumber,
        allocationPolicyVersion: { const: 'phase09-criterion-allocator@1.0.0', description: 'Optional durable allocator policy version.' },
        maxRetries: { type: 'integer', minimum: 0, maximum: 8, description: 'Optional durable bounded retry budget.' },
        allocations: acceptanceCriterionAllocatorSchema.properties.allocatorState.properties.allocations,
      },
    },
    maxRetries: { type: 'integer', minimum: 0, maximum: 8, description: 'Bounded retry budget used only when creating a new allocator state record.' },
  },
  examples: [{ productScope: { namespace: 'team', logicalId: 'product-hello' }, statement: 'The application renders Hello World without an error.', sourceIdempotencyKey: 'criterion-hello-1', allocatorState: { productScope: { namespace: 'team', logicalId: 'product-hello' }, nextNumber: 1, allocations: [] }, maxRetries: 3 }],
  'x-negativeExamples': [
    { name: 'missing-product-scope-id', data: { productScope: { namespace: 'team' }, statement: 'Works.', sourceIdempotencyKey: 'key-1', allocatorState: { productScope: { namespace: 'team', logicalId: 'product-a' }, nextNumber: 1, allocations: [] } }, reason: 'A product scope requires both namespace and logicalId.' },
    { name: 'invalid-next-number', data: { productScope: { namespace: 'team', logicalId: 'product-a' }, statement: 'Works.', sourceIdempotencyKey: 'key-1', allocatorState: { productScope: { namespace: 'team', logicalId: 'product-a' }, nextNumber: 0, allocations: [] } }, reason: 'nextNumber must be a positive integer.' },
    { name: 'unknown-field', data: { productScope: { namespace: 'team', logicalId: 'product-a' }, statement: 'Works.', sourceIdempotencyKey: 'key-1', allocatorState: { productScope: { namespace: 'team', logicalId: 'product-a' }, nextNumber: 1, allocations: [] }, approved: true }, reason: 'The durable command request is closed and rejects authority-like unknown fields.' },
  ],
};

export function createAcceptanceCriterionAllocatorCommands() {
  return [{
    apiVersion: 1,
    name: 'sdlc criterion allocate',
    command: 'sdlc criterion allocate',
    describe: 'Allocate one durable product-scoped acceptance criterion identity through generic records and bounded CAS',
    supportsCommandFile: true,
    inputSchema: durableAcceptanceCriterionAllocatorSchema,
    builder: (yargs) => yargs.option('input', { type: 'string', demandOption: true }),
    parse: (argv) => JSON.parse(String(argv.input)),
    run: async (input, context) => context?.records
      ? new DurableAcceptanceCriterionAllocatorService(context.records).allocate(input, { namespace: context.namespace })
      : new AcceptanceCriterionAllocatorService().allocate({ ...input, allocatorState: input.allocatorState ?? { productScope: input.productScope, nextNumber: 1, allocations: [] } }),
  }];
}