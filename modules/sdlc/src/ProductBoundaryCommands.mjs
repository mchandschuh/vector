import { ProductBoundaryLifecycleService } from './ProductBoundaryLifecycleService.mjs';

const exactRef = {
  type: 'object',
  additionalProperties: false,
  required: ['namespace', 'logicalId', 'recordId', 'version'],
  properties: {
    namespace: { type: 'string', minLength: 1, description: 'Namespace containing the exact source record version.' },
    logicalId: { type: 'string', minLength: 1, description: 'Stable logical identity of an exact source record.' },
    recordId: { type: 'string', minLength: 1, description: 'Immutable physical identity of an exact source record version.' },
    version: { type: 'integer', minimum: 1, description: 'Positive immutable source version.' },
  },
};
const actorRef = {
  type: 'object', additionalProperties: false, required: ['kind', 'id'],
  properties: {
    kind: { type: 'string', minLength: 1, description: 'Authority kind recorded with the boundary successor.' },
    id: { type: 'string', minLength: 1, description: 'Authority identity recorded with the boundary successor.' },
  },
};
const bindingAuthority = {
  ...actorRef,
  properties: {
    ...actorRef.properties,
    kind: { type: 'string', enum: ['human', 'policy'], description: 'Reserved authority kind permitted to authorize a product-boundary successor.' },
  },
  description: 'Named human or adopted policy authority; agent and service attribution cannot authorize this successor.',
};
const boundaryEntry = (description) => ({
  type: 'object', additionalProperties: false, required: ['id', 'description'],
  properties: {
    id: { type: 'string', minLength: 1, description: 'Stable addressable boundary entry identifier.' },
    description: { type: 'string', minLength: 1, description },
  },
});
const productBoundary = {
  type: 'object', additionalProperties: false,
  description: 'Complete replacement product boundary; callers must resupply exclusions so successors cannot silently drop them.',
  required: ['intendedUsers', 'desiredOutcome', 'v1Inclusions', 'explicitExclusions', 'authority', 'repositoryDisposition'],
  properties: {
    intendedUsers: { type: 'array', minItems: 1, description: 'Non-empty intended-user entries.', items: boundaryEntry('Description of one intended user group without inferred authorization.') },
    desiredOutcome: { type: 'object', additionalProperties: false, required: ['statement', 'observableResult'], description: 'Observable desired product outcome.', properties: { statement: { type: 'string', minLength: 1, description: 'Human-approved outcome statement.' }, observableResult: { type: 'string', minLength: 1, description: 'Observable result that makes the outcome testable.' } } },
    v1Inclusions: { type: 'array', minItems: 1, description: 'Non-empty explicitly included v1 outcomes.', items: boundaryEntry('Description of one included v1 capability or outcome.') },
    explicitExclusions: { type: 'array', description: 'Explicit exclusions retained across successors unless deliberately changed.', items: boundaryEntry('Description of one excluded capability or outcome.') },
    authority: { ...bindingAuthority, description: 'Human or adopted policy authority accountable for this product boundary.' },
    repositoryDisposition: {
      type: 'object', additionalProperties: false, required: ['state'],
      description: 'Closed repo-less or exact single-repository branch disposition; it records scope and never grants readiness or Workflow authority.',
      properties: {
        state: { type: 'string', enum: ['unbound', 'bound'], description: 'Unbound keeps discovery repo-less; bound requires exactly one repository reference and branch.' },
        repository: { ...exactRef, description: 'Exact immutable repository record version required when state is bound.' },
        branch: { type: 'string', minLength: 1, description: 'Exact non-empty repository branch required when state is bound.' },
      },
      allOf: [
        {
          if: { properties: { state: { const: 'unbound', description: 'Selects repo-less discovery with no repository scope.' } } },
          then: { not: { anyOf: [{ required: ['repository'] }, { required: ['branch'] }] } },
        },
        {
          if: { properties: { state: { const: 'bound', description: 'Selects one exact repository and branch scope.' } } },
          then: { required: ['repository', 'branch'] },
        },
      ],
      examples: [{ state: 'unbound' }, { state: 'bound', repository: { namespace: 'team', logicalId: 'repository', recordId: 'repository-v1', version: 1 }, branch: 'main' }],
      'x-negativeExamples': [
        { name: 'unbound-repository', data: { state: 'unbound', repository: { namespace: 'team', logicalId: 'repository', recordId: 'repository-v1', version: 1 } }, reason: 'Repo-less discovery cannot carry repository scope.' },
        { name: 'bound-without-branch', data: { state: 'bound', repository: { namespace: 'team', logicalId: 'repository', recordId: 'repository-v1', version: 1 } }, reason: 'An exact branch is required for a bound disposition.' },
      ],
    },
  },
};
const commandSchema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'SDLC product-boundary successor input',
  description: 'Human-authorized complete product-boundary replacement for one exact product version; no partial field patch or Workflow dispatch is performed.',
  type: 'object', additionalProperties: false,
  required: ['logicalId', 'expectedVersion', 'sourceIdempotencyKey', 'authority', 'sourceRefs', 'productBoundary'],
  properties: {
    logicalId: { type: 'string', minLength: 1, description: 'Logical identity of the existing product receiving an immutable successor.' },
    expectedVersion: { type: 'integer', minimum: 1, description: 'Current product version required by optimistic concurrency; stale values are rejected without mutation.' },
    sourceIdempotencyKey: { type: 'string', minLength: 1, description: 'Stable retry identity for this authorized boundary successor request.' },
    authority: { ...bindingAuthority, description: 'Human or adopted policy authority accountable for the boundary change; agents and services cannot authorize it.' },
    sourceRefs: { type: 'array', description: 'Exact same-namespace source versions supporting the boundary change.', items: exactRef },
    productBoundary,
  },
};

export function createProductBoundaryCommands() {
  return [{
    apiVersion: 1, name: 'sdlc boundary update', command: 'sdlc boundary update',
    describe: 'Create an immutable exact product-boundary successor with optimistic concurrency', supportsCommandFile: true,
    inputSchema: commandSchema, builder: (yargs) => yargs.option('input', { type: 'string', demandOption: true }),
    parse: (argv) => JSON.parse(String(argv.input)),
    run: async (input, context) => new ProductBoundaryLifecycleService(context.records).update(input, context),
  }];
}