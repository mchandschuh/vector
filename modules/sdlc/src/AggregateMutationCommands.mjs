import { buildAggregatePlan } from './AggregatePlanBuilder.mjs';
import { aggregateError, aggregateValidationInputSchema, validateAggregateInput, repositoryBootstrapInputSchema } from './AggregateValidation.mjs';
import { featureAggregateInputSchema, featureBatchInputSchema } from './FeatureAggregatePolicy.mjs';

const DRAFT_2020_12 = 'https://json-schema.org/draft/2020-12/schema';
const mutationEnvelopeSchema = (title, description, inputSchema) => ({
  $schema: DRAFT_2020_12,
  title,
  description,
  type: 'object',
  additionalProperties: false,
  required: ['sourceAuthority', 'sourceIdempotencyKey', 'input'],
  properties: {
    sourceAuthority: { type: 'string', minLength: 1, maxLength: 500, description: 'Stable external authority that owns the retry key; it is attribution, not approval.' },
    sourceIdempotencyKey: { type: 'string', minLength: 1, maxLength: 500, description: 'Opaque stable retry identity for this exact semantic aggregate request.' },
    input: { ...inputSchema, description: 'Closed aggregate-kind-specific mutation input.' },
  },
  examples: [{ sourceAuthority: 'agent-planner', sourceIdempotencyKey: 'bootstrap-portal-v1', input: inputSchema.examples?.[0] ?? {} }],
  'x-negativeExamples': [
    { name: 'missing-idempotency-key', data: { sourceAuthority: 'agent-planner', input: inputSchema.examples?.[0] ?? {} }, reason: 'A durable aggregate mutation requires an explicit source idempotency key.' },
    { name: 'authority-claim', data: { sourceAuthority: 'agent-planner', sourceIdempotencyKey: 'bootstrap-portal-v1', input: inputSchema.examples?.[0] ?? {}, approved: true }, reason: 'The mutation envelope is closed and does not accept approval authority.' },
  ],
});

export const repositoryBootstrapCommandSchema = mutationEnvelopeSchema('SDLC repository bootstrap command input', 'Closed atomic repository registration input with an optional draft product boundary. It never clones, initializes, observes, or executes a repository.', repositoryBootstrapInputSchema);
export const featureCreateCommandSchema = mutationEnvelopeSchema('SDLC feature create command input', 'Closed atomic draft feature aggregate input under an exact product boundary.', featureAggregateInputSchema);
export const featureCreateBatchCommandSchema = mutationEnvelopeSchema('SDLC feature create-batch command input', 'Closed atomic batch of draft feature aggregates. One command entry is one mutation plan; command-file arrays remain sequential.', featureBatchInputSchema);

export function createRepositoryBootstrapCommands() {
  return [createMutationCommand({ name: 'sdlc repository bootstrap', command: 'sdlc repository bootstrap', describe: 'Atomically register a repository and optional draft product boundary', aggregateKind: 'repository-bootstrap', inputSchema: repositoryBootstrapCommandSchema })];
}

export function createFeatureCreateCommands() {
  return [createMutationCommand({ name: 'sdlc feature create', command: 'sdlc feature create', describe: 'Atomically create a draft feature and nested requirements under an exact product', aggregateKind: 'feature-create', inputSchema: featureCreateCommandSchema })];
}

export function createFeatureCreateBatchCommands() {
  return [createMutationCommand({ name: 'sdlc feature create-batch', command: 'sdlc feature create-batch', describe: 'Atomically create multiple draft feature aggregates as one semantic mutation plan', aggregateKind: 'feature-create-batch', inputSchema: featureCreateBatchCommandSchema })];
}

function createMutationCommand({ name, command, describe, aggregateKind, inputSchema }) {
  return {
    apiVersion: 1,
    name,
    command,
    describe,
    supportsCommandFile: true,
    inputSchema,
    builder: (yargs) => yargs.option('input', { type: 'string', demandOption: true, description: 'Closed aggregate mutation JSON document' }),
    parse: (argv) => JSON.parse(String(argv.input)),
    run: async (input, context) => {
      try {
        const validated = await validateAggregateInput({ aggregateKind, input: input.input }, context);
        const built = buildAggregatePlan(validated, context.namespace);
        const plan = Object.freeze({
          ...built.plan,
          idempotency: Object.freeze({ namespace: context.namespace, sourceAuthority: input.sourceAuthority, key: input.sourceIdempotencyKey, canonicalPlanFingerprint: built.fingerprint }),
        });
        if (!context.mutationPlans || typeof context.mutationPlans.validate !== 'function') throw executionError('SDLC_AGGREGATE_BLOCKED', 'Aggregate mutation validation façade is unavailable.', true, 'answer-clarification', 'MUTATION_PLAN_UNAVAILABLE');
        await context.mutationPlans.validate(plan);
        const base = { operationCount: plan.operations.length, planFingerprint: built.fingerprint, refs: validated.refs, children: childResults(aggregateKind, built.preview.operations, undefined, 'planned'), warnings: [] };
        if (context.dryRun) return Object.freeze({ status: 'planned', persisted: false, dryRun: true, ...base, plan: built.preview });
        if (typeof context.mutationPlans.execute !== 'function') throw executionError('SDLC_AGGREGATE_BLOCKED', 'Aggregate mutation execution façade is unavailable.', true, 'answer-clarification', 'MUTATION_PLAN_UNAVAILABLE');
        const receipt = await context.mutationPlans.execute(plan);
        const refs = await resolveCreatedRefs(context.records, plan, receipt);
        return Object.freeze({ status: 'created', persisted: true, dryRun: false, ...base, refs, children: childResults(aggregateKind, built.preview.operations, receipt, 'created'), receipt, plan: built.preview });
      } catch (error) {
        if (error?.code === 'MUTATION_PLAN_CONFLICT') throw executionError('SDLC_AGGREGATE_CONFLICT', 'Aggregate idempotency key conflicts with prior semantic content.', false, 'use-new-idempotency-key', 'IDEMPOTENCY_CONFLICT', { originalCode: error.code });
        if (error?.code === 'MUTATION_PLAN_INVALID') throw executionError('SDLC_AGGREGATE_INVALID', 'Aggregate mutation plan was rejected before persistence.', false, 'fix-input', 'MUTATION_PLAN_INVALID', { actual: error.issues ?? [] });
        if (error?.details?.aggregate) throw error;
        throw aggregateError(error);
      }
    },
  };
}

function childResults(aggregateKind, operations, receipt, status) {
  if (aggregateKind !== 'feature-create-batch') return operations.map((operation) => ({ ref: operation.ref, status }));
  const receiptByRef = new Map((receipt?.operationReceipts ?? []).map((entry) => [entry.ref, entry.resultId]));
  return operations
    .filter((operation) => operation.op === 'create-record' && operation.effect?.logicalType === 'feature')
    .map((operation) => ({ ref: operation.ref, status, ...(receiptByRef.has(operation.ref) ? { resultId: receiptByRef.get(operation.ref) } : {}) }));
}

async function resolveCreatedRefs(records, plan, receipt) {
  if (!records || typeof records.getHistory !== 'function') throw executionError('SDLC_AGGREGATE_BLOCKED', 'Created aggregate references are unavailable after persistence.', true, 'refresh-exact-ref', 'EXACT_READ_UNAVAILABLE');
  const refs = [];
  for (const entry of receipt?.operationReceipts ?? []) {
    if (entry.op !== 'create-record') continue;
    const operation = plan.operations.find((candidate) => candidate.ref === entry.ref);
    if (!operation || operation.op !== 'create-record') continue;
    const history = await records.getHistory(operation.input.logicalId, operation.input.namespace);
    const exact = history.find((candidate) => candidate.recordId === entry.resultId && candidate.isCurrent);
    if (!exact) throw executionError('SDLC_AGGREGATE_BLOCKED', 'A persisted aggregate record could not be resolved exactly.', true, 'refresh-exact-ref', 'CREATED_REFERENCE_UNRESOLVED');
    refs.push({ namespace: exact.namespace, logicalId: exact.logicalId, recordId: exact.recordId, version: exact.version });
  }
  return Object.freeze(refs.sort((left, right) => `${left.namespace}:${left.logicalId}`.localeCompare(`${right.namespace}:${right.logicalId}`)));
}

function executionError(code, message, retryable, nextAction, issueCode, details = {}) { const error = new Error(message); error.name = 'AggregateMutationError'; error.code = code === 'SDLC_AGGREGATE_CONFLICT' ? 'MUTATION_PLAN_CONFLICT' : code === 'SDLC_AGGREGATE_INVALID' ? 'MUTATION_PLAN_INVALID' : 'VALIDATION_FAILED'; error.details = { aggregate: aggregateErrorEnvelope(code, message, retryable, nextAction, issueCode, details) }; return error; }
function aggregateErrorEnvelope(code, message, retryable, nextAction, issueCode, details) { return { code, message, retryable, nextAction, issues: [{ path: '/', code: issueCode, message, ...(details.actual === undefined ? {} : { actual: details.actual }) }] }; }