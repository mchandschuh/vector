import { createHash } from 'node:crypto';

import { AggregateValidationError, aggregateError, verifyExactReference } from './AggregateValidation.mjs';
import { normalizeAggregateError } from './AggregateCommandContract.mjs';

const ALLOWED_TARGET_TYPES = Object.freeze(['product', 'feature', 'requirement', 'design-spec', 'planned-commit', 'test-case', 'work-item']);
const DISPOSITIONS = Object.freeze(['approved', 'changes-requested', 'commented', 'inconclusive']);
// Runtime definitionVersion is the immutable persisted policy-record version,
// not the checked-in artifact metadata revision. A fresh installation creates
// this policy at record version 1.
const REVIEW_OF_DEFINITION = Object.freeze({ kind: 'namespace-exact', definitionLogicalId: 'relationship_definition_sdlc_review_of', definitionVersion: 1, moduleId: 'sdlc', moduleVersion: '1.0.0' });
const exactRefSchema = {
  type: 'object', additionalProperties: false, required: ['namespace', 'logicalId', 'recordId', 'version'], description: 'Exact immutable planning target version observed by this review.',
  properties: {
    namespace: { type: 'string', minLength: 1, description: 'Namespace containing the exact target version.' },
    logicalId: { type: 'string', minLength: 1, description: 'Stable logical identity of the exact target.' },
    recordId: { type: 'string', minLength: 1, description: 'Immutable physical identity of the exact target version.' },
    version: { type: 'integer', minimum: 1, description: 'Positive immutable target version.' },
  },
};

export const planningReviewCommandSchema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'SDLC planning feature review command input',
  description: 'Closed immutable planning review input. It observes exact planning artifacts and may assert reviewOf links, but never updates feature lifecycle or grants approval/execution authority.',
  type: 'object', additionalProperties: false,
  required: ['sourceAuthority', 'sourceIdempotencyKey', 'reviewedRefs', 'round', 'reviewer', 'reviewedAt', 'disposition', 'completeness'],
  properties: {
    sourceAuthority: { type: 'string', minLength: 1, maxLength: 500, description: 'External authority owning the retry key; this is provenance, not approval.' },
    sourceIdempotencyKey: { type: 'string', minLength: 1, maxLength: 500, description: 'Stable retry identity for this immutable review observation.' },
    reviewedRefs: { type: 'array', minItems: 1, description: 'Exact current product/feature/planning artifact versions being observed.', items: exactRefSchema },
    reviewedSnapshot: { ...exactRefSchema, description: 'Optional exact code-oriented snapshot observed separately from planning targets.' },
    round: { type: 'integer', minimum: 1, description: 'Monotonic review round supplied by the authoritative review source.' },
    reviewer: { type: 'object', additionalProperties: false, required: ['kind', 'id'], description: 'Attributed reviewer identity; approved disposition requires human kind.', properties: { kind: { type: 'string', enum: ['human', 'agent', 'service'], description: 'Reviewer authority kind.' }, id: { type: 'string', minLength: 1, description: 'Reviewer authority identity.' } } },
    reviewedAt: { type: 'string', format: 'date-time', description: 'UTC instant at which the review observation was made.' },
    disposition: { type: 'string', enum: DISPOSITIONS, description: 'Observed review disposition; approved is still an observation and does not finalize a feature.' },
    completeness: { type: 'string', enum: ['complete', 'partial', 'unavailable'], description: 'Completeness classification for the observed review material.' },
    externalIdentity: { type: 'object', additionalProperties: false, required: ['system', 'externalId'], description: 'Optional external review identity retained for provenance.', properties: { system: { type: 'string', minLength: 1, description: 'External review system name.' }, externalId: { type: 'string', minLength: 1, description: 'External review identity.' } } },
  },
  allOf: [{ if: { required: ['disposition'], properties: { disposition: { const: 'approved' } } }, then: { properties: { reviewer: { properties: { kind: { const: 'human', description: 'Approved review disposition requires human authority.' } } } } } }],
  examples: [{ sourceAuthority: 'agent-planner', sourceIdempotencyKey: 'review-portal-v1', reviewedRefs: [{ namespace: 'team', logicalId: 'feature.portal', recordId: 'feature-v1', version: 1 }], round: 1, reviewer: { kind: 'human', id: 'reviewer.alice' }, reviewedAt: '2026-10-01T00:00:00Z', disposition: 'commented', completeness: 'complete' }],
  'x-negativeExamples': [
    { name: 'missing-exact-version', data: { sourceAuthority: 'agent-planner', sourceIdempotencyKey: 'review-portal-v1', reviewedRefs: [{ namespace: 'team', logicalId: 'feature.portal', recordId: 'feature-v1' }], round: 1, reviewer: { kind: 'human', id: 'reviewer.alice' }, reviewedAt: '2026-10-01T00:00:00Z', disposition: 'commented', completeness: 'complete' }, reason: 'Planning review targets require the full exact reference including version.' },
    { name: 'approval-with-agent', data: { sourceAuthority: 'agent-planner', sourceIdempotencyKey: 'review-portal-v1', reviewedRefs: [{ namespace: 'team', logicalId: 'feature.portal', recordId: 'feature-v1', version: 1 }], round: 1, reviewer: { kind: 'agent', id: 'agent.one' }, reviewedAt: '2026-10-01T00:00:00Z', disposition: 'approved', completeness: 'complete' }, reason: 'An approved review disposition requires a human reviewer authority.' },
  ],
};

export function createPlanningReviewCommands() {
  return [{
    apiVersion: 1,
    name: 'sdlc feature review',
    command: 'sdlc feature review',
    describe: 'Persist an immutable planning-scoped feature review and exact reviewOf observations',
    supportsCommandFile: true,
    inputSchema: planningReviewCommandSchema,
    builder: (yargs) => yargs.option('input', { type: 'string', demandOption: true, description: 'Closed planning review JSON document' }),
    parse: (argv) => JSON.parse(String(argv.input)),
    run: async (input, context) => {
      try {
        const normalized = normalizePlanningReviewInput(input, context.namespace);
        const targets = [];
        for (const [index, target] of normalized.reviewedRefs.entries()) {
          const resolved = await verifyExactReference(context.records, target, { namespace: context.namespace, path: `/reviewedRefs/${index}` });
          if (!ALLOWED_TARGET_TYPES.includes(resolved.logicalType)) throw planningError('SDLC_AGGREGATE_INVALID', 'Review target logical type is not an adopted planning scope.', false, 'fix-input', 'REVIEW_TARGET_TYPE_INVALID', `/reviewedRefs/${index}`);
          targets.push({ ...target, logicalType: resolved.logicalType });
        }
        if (normalized.reviewedSnapshot) await verifyExactReference(context.records, normalized.reviewedSnapshot, { namespace: context.namespace, expectedType: 'code-snapshot', path: '/reviewedSnapshot' });
        const plan = buildReviewPlan(normalized, targets, context.namespace);
        if (!context.mutationPlans || typeof context.mutationPlans.validate !== 'function') throw planningError('SDLC_AGGREGATE_BLOCKED', 'Review mutation validation façade is unavailable.', true, 'answer-clarification', 'MUTATION_PLAN_UNAVAILABLE');
        await context.mutationPlans.validate(plan);
        const base = { operationCount: plan.operations.length, planFingerprint: fingerprintPlan(plan), refs: Object.freeze(targets.map(stripType)), children: Object.freeze(plan.operations.map((operation) => ({ ref: operation.ref, status: 'planned' }))), warnings: Object.freeze([]) };
        if (context.dryRun) return Object.freeze({ status: 'planned', persisted: false, dryRun: true, ...base });
        if (typeof context.mutationPlans.execute !== 'function') throw planningError('SDLC_AGGREGATE_BLOCKED', 'Review mutation execution façade is unavailable.', true, 'answer-clarification', 'MUTATION_PLAN_UNAVAILABLE');
        const receipt = await context.mutationPlans.execute(plan);
        const reviewReceipt = receipt?.operationReceipts?.find((entry) => entry.ref === 'review');
        if (!reviewReceipt) throw planningError('SDLC_AGGREGATE_BLOCKED', 'Review persistence receipt did not contain the review record.', true, 'refresh-exact-ref', 'REVIEW_RECEIPT_MISSING');
        const reviewRef = await resolveReviewRef(context.records, plan, reviewReceipt.resultId);
        return Object.freeze({ status: 'created', persisted: true, dryRun: false, ...base, refs: Object.freeze([reviewRef, ...base.refs]), children: Object.freeze(base.children.map((child) => ({ ...child, status: 'created' }))), receipt });
      } catch (error) {
        if (error?.details?.aggregate) throw error;
        throw aggregateError(error);
      }
    },
  }];
}

function normalizePlanningReviewInput(value, namespace) {
  if (!isObject(value)) throw planningError('SDLC_AGGREGATE_INVALID', 'Planning review input must be an object.', false, 'fix-input', 'REVIEW_INPUT_INVALID');
  const reviewedRefs = Array.isArray(value.reviewedRefs) ? value.reviewedRefs.map((ref, index) => exactRef(ref, `/reviewedRefs/${index}`, namespace)) : failReview('REVIEW_TARGETS_REQUIRED', 'At least one exact planning target is required.');
  if (!Number.isInteger(value.round) || value.round < 1 || !isObject(value.reviewer) || !nonEmpty(value.reviewer.id) || !['human', 'agent', 'service'].includes(value.reviewer.kind) || !nonEmpty(value.reviewedAt) || !DISPOSITIONS.includes(value.disposition) || !['complete', 'partial', 'unavailable'].includes(value.completeness) || !nonEmpty(value.sourceAuthority) || !nonEmpty(value.sourceIdempotencyKey)) failReview('REVIEW_INPUT_INVALID', 'Planning review requires bounded authority, round, reviewer, time, disposition, completeness, and retry identity.');
  if (value.disposition === 'approved' && value.reviewer.kind !== 'human') throw planningError('SDLC_AGGREGATE_INVALID', 'Approved planning reviews require a human reviewer.', false, 'request-human-review', 'REVIEW_APPROVAL_REQUIRES_HUMAN');
  const reviewedSnapshot = value.reviewedSnapshot === undefined ? undefined : exactRef(value.reviewedSnapshot, '/reviewedSnapshot', namespace);
  return Object.freeze({ sourceAuthority: value.sourceAuthority.trim(), sourceIdempotencyKey: value.sourceIdempotencyKey.trim(), reviewedRefs: Object.freeze(reviewedRefs), reviewedSnapshot, round: value.round, reviewer: Object.freeze({ kind: value.reviewer.kind, id: value.reviewer.id.trim() }), reviewedAt: value.reviewedAt.trim(), disposition: value.disposition, completeness: value.completeness, ...(value.externalIdentity === undefined ? {} : { externalIdentity: Object.freeze({ system: value.externalIdentity.system, externalId: value.externalIdentity.externalId }) }) });
}

function buildReviewPlan(input, targets, namespace) {
  const reviewLogicalId = `review_${createHash('sha256').update(canonicalJson({ sourceAuthority: input.sourceAuthority, sourceIdempotencyKey: input.sourceIdempotencyKey, reviewedRefs: input.reviewedRefs, reviewedSnapshot: input.reviewedSnapshot, disposition: input.disposition })).digest('hex').slice(0, 32)}`;
  const payload = { round: input.round, reviewer: input.reviewer, reviewedAt: input.reviewedAt, disposition: input.disposition, completeness: input.completeness, reviewedRefs: input.reviewedRefs, ...(input.reviewedSnapshot ? { reviewedSnapshot: input.reviewedSnapshot } : {}), ...(input.externalIdentity ? { externalIdentity: input.externalIdentity } : {}) };
  const operations = [{ op: 'create-record', ref: 'review', input: { namespace, logicalType: 'review', logicalId: reviewLogicalId, title: `Planning review ${input.round}: ${input.disposition}`, payload } }];
  targets.forEach((target, index) => operations.push({ op: 'create-assertion', ref: `review_of_${index}`, input: { namespace, predicate: 'reviewOf', category: 'evidentiary', source: { ref: 'review' }, target: stripType(target), definition: { ...REVIEW_OF_DEFINITION, namespace }, actor: input.reviewer, reason: 'Planning-scoped immutable review observation.' } }));
  return Object.freeze({ operations: Object.freeze(operations), idempotency: Object.freeze({ namespace, sourceAuthority: input.sourceAuthority, key: input.sourceIdempotencyKey, canonicalPlanFingerprint: `sha256:${createHash('sha256').update(canonicalJson(operations)).digest('hex')}` }) });
}

async function resolveReviewRef(records, plan, recordId) { const operation = plan.operations.find((candidate) => candidate.ref === 'review'); const history = await records.getHistory(operation.input.logicalId, operation.input.namespace); const current = history.find((record) => record.recordId === recordId && record.isCurrent); if (!current) throw planningError('SDLC_AGGREGATE_BLOCKED', 'Persisted review could not be resolved exactly.', true, 'refresh-exact-ref', 'REVIEW_REFERENCE_UNRESOLVED'); return stripType(current); }
function exactRef(value, path, namespace) { if (!isObject(value) || !nonEmpty(value.namespace) || !nonEmpty(value.logicalId) || !nonEmpty(value.recordId) || !Number.isInteger(value.version) || value.version < 1) failReview('REVIEW_REFERENCE_INVALID', `Exact review reference at ${path} is invalid.`); if (namespace && value.namespace !== namespace) failReview('REVIEW_NAMESPACE_MISMATCH', `Exact review reference at ${path} is outside the selected namespace.`); return Object.freeze({ namespace: value.namespace.trim(), logicalId: value.logicalId.trim(), recordId: value.recordId.trim(), version: value.version }); }
function stripType(value) { return { namespace: value.namespace, logicalId: value.logicalId, recordId: value.recordId, version: value.version }; }
function planningError(code, message, retryable, nextAction, issueCode, path = '/') { const error = new Error(message); error.code = 'VALIDATION_FAILED'; error.details = { aggregate: normalizeAggregateError({ code, message, retryable, nextAction, issues: [{ path, code: issueCode, message }] }) }; return error; }
function failReview(code, message) { throw planningError('SDLC_AGGREGATE_INVALID', message, false, 'fix-input', code); }
function fingerprintPlan(plan) { return `sha256:${createHash('sha256').update(canonicalJson(plan.operations)).digest('hex')}`; }
function canonicalJson(value) { if (value === null || typeof value === 'boolean' || typeof value === 'string' || typeof value === 'number') return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`; return `{${Object.entries(value).filter(([, child]) => child !== undefined).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => `${JSON.stringify(key)}:${canonicalJson(child)}`).join(',')}}`; }
function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function nonEmpty(value) { return typeof value === 'string' && value.trim().length > 0; }
