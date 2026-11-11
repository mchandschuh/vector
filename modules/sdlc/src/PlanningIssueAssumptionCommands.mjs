import { PlanningIssueAssumptionService } from './PlanningIssueAssumptionService.mjs';

const exactRef = {
  type: 'object', additionalProperties: false, required: ['namespace', 'logicalId', 'recordId', 'version'],
  properties: { namespace: { type: 'string', minLength: 1 }, logicalId: { type: 'string', minLength: 1 }, recordId: { type: 'string', minLength: 1 }, version: { type: 'integer', minimum: 1 } },
};
const actorRef = {
  type: 'object', additionalProperties: false, required: ['kind', 'id'],
  properties: { kind: { type: 'string', enum: ['human', 'team', 'service', 'agent', 'system'] }, id: { type: 'string', minLength: 1 } },
};
const policy = {
  type: 'object', additionalProperties: false, required: ['id', 'version', 'digest'],
  properties: { id: { type: 'string', minLength: 1 }, version: { type: 'string', minLength: 1 }, digest: { type: 'string', pattern: '^sha256:[0-9a-f]{64}$' } },
};
const applicability = {
  type: 'object', additionalProperties: false, required: ['evaluatorId', 'evaluatorVersion', 'result', 'inputRefs', 'inputDigest'],
  properties: { evaluatorId: { type: 'string', minLength: 1 }, evaluatorVersion: { type: 'string', minLength: 1 }, result: { type: 'string', enum: ['eligible-low-risk', 'blocked'] }, inputRefs: { type: 'array', minItems: 1, items: exactRef }, inputDigest: { type: 'string', pattern: '^sha256:[0-9a-f]{64}$' } },
};

const applySchema = {
  title: 'SDLC planning-issue assumption apply input', type: 'object', additionalProperties: false,
  required: ['sourceIdempotencyKey', 'statement', 'defaultId', 'materiality', 'product', 'owner', 'sourceRefs', 'affectedRefs', 'appliedValue', 'appliedValueDigest', 'policy', 'applicability', 'appliedBy', 'review', 'applicabilityDecision'],
  properties: {
    sourceIdempotencyKey: { type: 'string', minLength: 1 }, statement: { type: 'string', minLength: 1 }, defaultId: { type: 'string', minLength: 1 }, materiality: { type: 'string', enum: ['non-blocking', 'blocking'] },
    title: { type: 'string', minLength: 1 }, product: exactRef, owner: actorRef, sourceRefs: { type: 'array', minItems: 1, items: exactRef }, affectedRefs: { type: 'array', minItems: 1, items: exactRef }, affectedGates: { type: 'array', items: { type: 'string', minLength: 1 }, uniqueItems: true }, appliedValue: {}, appliedValueDigest: { type: 'string', pattern: '^sha256:[0-9a-f]{64}$' }, policy, applicability, appliedBy: actorRef,
    review: { type: 'object', additionalProperties: false, required: ['triggers'], properties: { triggers: { type: 'array', minItems: 1, items: { type: 'string', enum: ['policy-superseded', 'applicability-input-superseded', 'expires-at', 'explicit-review'] }, uniqueItems: true }, expiresAt: { type: 'string', format: 'date-time' } } },
    applicabilityDecision: { type: 'object', additionalProperties: false, required: ['outcome', 'policy'], properties: { outcome: { type: 'string', enum: ['applied', 'blocked'] }, policy, reasonCodes: { type: 'array', items: { type: 'string', minLength: 1 }, uniqueItems: true }, requiredAction: { type: 'string', enum: ['none', 'refresh-inputs', 'classify-context', 'human-review', 'use-matching-policy'] } } },
  },
};
const reviewSchema = {
  title: 'SDLC planning-issue assumption review input', type: 'object', additionalProperties: false,
  required: ['logicalId', 'expectedVersion', 'sourceIdempotencyKey', 'trigger', 'nextState'],
  properties: { logicalId: { type: 'string', minLength: 1 }, expectedVersion: { type: 'integer', minimum: 1 }, sourceIdempotencyKey: { type: 'string', minLength: 1 }, trigger: { type: 'string', enum: ['policy-superseded', 'applicability-input-superseded', 'expires-at', 'explicit-review'] }, nextState: { type: 'string', enum: ['active', 'review-required', 'expired', 'resolved'] }, expiresAt: { type: 'string', format: 'date-time' } },
};

const parse = (argv) => JSON.parse(String(argv.input));
const command = (name, schema, describe, run) => ({ apiVersion: 1, name, command: name, describe, supportsCommandFile: true, inputSchema: schema, builder: (yargs) => yargs.option('input', { type: 'string', demandOption: true }), parse, run });

export function createPlanningIssueAssumptionCommands() {
  return [
    command('sdlc assumption apply', applySchema, 'Apply one exact versioned low-risk default as a planning-issue assumption', async (input, context) => {
      if (input.applicabilityDecision?.outcome !== 'applied') return Object.freeze({ status: 'blocked', persisted: false, reasonCodes: Object.freeze([...(input.applicabilityDecision?.reasonCodes ?? ['APPLICABILITY_BLOCKED'])]), requiredAction: input.applicabilityDecision?.requiredAction ?? 'human-review' });
      if (input.appliedBy?.kind === 'agent') { const error = new Error('Agents cannot materialize planning-issue assumptions.'); error.code = 'SDLC_PLANNING_ISSUE_ASSUMPTION_AUTHORITY_INVALID'; error.reasonCode = 'AUTHORITY_INVALID'; throw error; }
      const service = context?.planningIssueAssumptions ?? (context?.records ? new PlanningIssueAssumptionService(context.records) : null);
      if (!service?.create) throw new Error('sdlc assumption apply requires the generic records façade');
      return service.create(input, { namespace: context.namespace });
    }),
    command('sdlc assumption review', reviewSchema, 'Review one planning-issue assumption through immutable CAS successor semantics', async (input, context) => {
      const service = context?.planningIssueAssumptions ?? (context?.records ? new PlanningIssueAssumptionService(context.records) : null);
      if (!service?.review) throw new Error('sdlc assumption review requires the generic records façade');
      return service.review(input, { namespace: context.namespace, dryRun: context.dryRun === true });
    }),
  ];
}