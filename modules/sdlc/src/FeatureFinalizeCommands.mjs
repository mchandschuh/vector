import { createHash } from 'node:crypto';

import { aggregateError, verifyExactReference } from './AggregateValidation.mjs';
import { normalizeAggregateError } from './AggregateCommandContract.mjs';

const exactRefSchema = (description) => ({
  type: 'object',
  additionalProperties: false,
  required: ['namespace', 'logicalId', 'recordId', 'version'],
  description,
  properties: {
    namespace: { type: 'string', minLength: 1, description: 'Namespace containing the exact immutable record version.' },
    logicalId: { type: 'string', minLength: 1, description: 'Stable logical identity of the exact record.' },
    recordId: { type: 'string', minLength: 1, description: 'Immutable physical identity of the exact record version.' },
    version: { type: 'integer', minimum: 1, description: 'Positive immutable record version.' },
  },
});

const authoritySchema = {
  type: 'object',
  additionalProperties: false,
  required: ['kind', 'id'],
  description: 'Named human or adopted policy authority allowed to authorize a feature successor; agents and services cannot authorize finalization.',
  properties: {
    kind: { type: 'string', enum: ['human', 'policy'], description: 'Authority kind permitted for feature finalization.' },
    id: { type: 'string', minLength: 1, maxLength: 500, description: 'Stable authority identity.' },
  },
};

export const featureFinalizeCommandSchema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'SDLC feature finalization command input',
  description: 'Closed separately authorized feature successor request. It requires an exact current draft feature and an accepted exact review, then transitions only that feature to the existing active lifecycle state.',
  type: 'object',
  additionalProperties: false,
  required: ['sourceAuthority', 'sourceIdempotencyKey', 'featureRef', 'acceptedReviewRef', 'authority', 'finalizationPolicy'],
  properties: {
    sourceAuthority: { type: 'string', minLength: 1, maxLength: 500, description: 'External authority owning the retry key; this is provenance, not lifecycle authority.' },
    sourceIdempotencyKey: { type: 'string', minLength: 1, maxLength: 500, description: 'Stable retry identity for this exact successor request.' },
    featureRef: exactRefSchema('Exact current draft feature version that must be the CAS predecessor.'),
    acceptedReviewRef: exactRefSchema('Exact current review version whose approved observation authorizes this request.'),
    authority: authoritySchema,
    finalizationPolicy: { type: 'string', minLength: 1, maxLength: 500, description: 'Exact adopted policy identity used to authorize this feature transition.' },
  },
  examples: [{ sourceAuthority: 'product-owner', sourceIdempotencyKey: 'feature-portal-finalize-v1', featureRef: { namespace: 'team', logicalId: 'feature.portal', recordId: 'feature-v1', version: 1 }, acceptedReviewRef: { namespace: 'team', logicalId: 'review.portal', recordId: 'review-v1', version: 1 }, authority: { kind: 'human', id: 'product-owner.alice' }, finalizationPolicy: 'phase09-feature-finalization@1.0.0' }],
  'x-negativeExamples': [
    { name: 'agent-authority', data: { sourceAuthority: 'agent', sourceIdempotencyKey: 'feature-portal-finalize-v1', featureRef: { namespace: 'team', logicalId: 'feature.portal', recordId: 'feature-v1', version: 1 }, acceptedReviewRef: { namespace: 'team', logicalId: 'review.portal', recordId: 'review-v1', version: 1 }, authority: { kind: 'agent', id: 'agent.one' }, finalizationPolicy: 'phase09-feature-finalization@1.0.0' }, reason: 'Feature finalization authority is limited to named human or policy authority.' },
    { name: 'authority-field', data: { sourceAuthority: 'product-owner', sourceIdempotencyKey: 'feature-portal-finalize-v1', featureRef: { namespace: 'team', logicalId: 'feature.portal', recordId: 'feature-v1', version: 1 }, acceptedReviewRef: { namespace: 'team', logicalId: 'review.portal', recordId: 'review-v1', version: 1 }, authority: { kind: 'human', id: 'product-owner.alice' }, finalizationPolicy: 'phase09-feature-finalization@1.0.0', approved: true }, reason: 'Approval claims are represented by the exact accepted review and authority, not arbitrary envelope fields.' },
  ],
};

export function createFeatureFinalizeCommands() {
  return [{
    apiVersion: 1,
    name: 'sdlc feature finalize',
    command: 'sdlc feature finalize',
    describe: 'Create a separately authorized active feature successor from an exact accepted review',
    supportsCommandFile: true,
    inputSchema: featureFinalizeCommandSchema,
    builder: (yargs) => yargs.option('input', { type: 'string', demandOption: true, description: 'Closed feature finalization JSON document' }),
    parse: (argv) => JSON.parse(String(argv.input)),
    run: async (input, context) => {
      try {
        const normalized = normalizeInput(input, context.namespace);
        const feature = await readExact(context.records, normalized.featureRef, 'feature', '/featureRef');
        const review = await readExact(context.records, normalized.acceptedReviewRef, 'review', '/acceptedReviewRef');
        assertFeatureCurrentDraft(feature, normalized.featureRef);
        assertAcceptedReview(review, normalized.featureRef);
        const successorPayload = buildSuccessorPayload(feature.payload, normalized);
        const digest = finalizationDigest(normalized, successorPayload);
        const plan = Object.freeze({
          operations: Object.freeze([{
            op: 'update-record',
            ref: 'feature_successor',
            namespace: normalized.featureRef.namespace,
            logicalId: normalized.featureRef.logicalId,
            input: { expectedVersion: normalized.featureRef.version, payload: successorPayload, changeReason: 'Separately authorized feature finalization.' },
          }]),
          idempotency: Object.freeze({ namespace: normalized.featureRef.namespace, sourceAuthority: normalized.sourceAuthority, key: normalized.sourceIdempotencyKey, canonicalPlanFingerprint: digest }),
        });
        if (!context.mutationPlans || typeof context.mutationPlans.validate !== 'function') throw finalizationError('SDLC_AGGREGATE_BLOCKED', 'Feature finalization validation façade is unavailable.', true, 'answer-clarification', 'MUTATION_PLAN_UNAVAILABLE');
        await context.mutationPlans.validate(plan);
        const base = { operationCount: 1, planFingerprint: digest, refs: Object.freeze([normalized.featureRef, normalized.acceptedReviewRef]), children: Object.freeze([{ ref: 'feature_successor', status: 'planned' }]), warnings: Object.freeze([]) };
        if (context.dryRun) return Object.freeze({ status: 'planned', persisted: false, dryRun: true, ...base });
        if (typeof context.mutationPlans.execute !== 'function') throw finalizationError('SDLC_AGGREGATE_BLOCKED', 'Feature finalization execution façade is unavailable.', true, 'answer-clarification', 'MUTATION_PLAN_UNAVAILABLE');
        const receipt = await context.mutationPlans.execute(plan);
        const resultId = receipt?.operationReceipts?.find((entry) => entry.ref === 'feature_successor')?.resultId;
        if (!resultId) throw finalizationError('SDLC_AGGREGATE_BLOCKED', 'Feature finalization receipt did not contain the successor result.', true, 'refresh-exact-ref', 'SUCCESSOR_RECEIPT_MISSING');
        const successor = await resolveSuccessor(context.records, normalized.featureRef, resultId);
        return Object.freeze({ status: 'created', persisted: true, dryRun: false, ...base, refs: Object.freeze([successor, normalized.acceptedReviewRef]), children: Object.freeze([{ ref: 'feature_successor', status: 'created', resultId }]), receipt });
      } catch (error) {
        if (error?.details?.aggregate) throw error;
        if (error?.code === 'MUTATION_PLAN_CONFLICT') throw finalizationError('SDLC_AGGREGATE_CONFLICT', 'Feature finalization idempotency key conflicts with prior semantic content.', false, 'use-new-idempotency-key', 'IDEMPOTENCY_CONFLICT');
        if (error?.code === 'MUTATION_PLAN_INVALID') throw finalizationError('SDLC_AGGREGATE_INVALID', 'Feature finalization CAS plan was rejected before persistence.', false, 'refresh-exact-ref', 'MUTATION_PLAN_INVALID');
        throw aggregateError(error);
      }
    },
  }];
}

function normalizeInput(value, namespace) {
  if (!isObject(value) || !nonEmpty(value.sourceAuthority) || !nonEmpty(value.sourceIdempotencyKey) || !nonEmpty(value.finalizationPolicy) || !validAuthority(value.authority)) throw finalizationError('SDLC_AGGREGATE_INVALID', 'Feature finalization requires bounded authority, policy, and retry identity.', false, 'fix-input', 'FINALIZATION_INPUT_INVALID');
  return Object.freeze({ sourceAuthority: value.sourceAuthority.trim(), sourceIdempotencyKey: value.sourceIdempotencyKey.trim(), featureRef: exactRef(value.featureRef, 'featureRef', namespace), acceptedReviewRef: exactRef(value.acceptedReviewRef, 'acceptedReviewRef', namespace), authority: Object.freeze({ kind: value.authority.kind, id: value.authority.id.trim() }), finalizationPolicy: value.finalizationPolicy.trim() });
}

async function readExact(records, ref, expectedType, path) {
  const verified = await verifyExactReference(records, ref, { namespace: ref.namespace, expectedType, path });
  const history = await records.getHistory(ref.logicalId, ref.namespace);
  const record = history.find((candidate) => candidate.recordId === ref.recordId && candidate.version === ref.version && candidate.isCurrent);
  if (!record) throw finalizationError('SDLC_AGGREGATE_INVALID', 'Exact finalization input could not be read after verification.', false, 'refresh-exact-ref', 'EXACT_READ_UNAVAILABLE', path);
  return record;
}
function assertFeatureCurrentDraft(feature, ref) { if (feature.logicalType !== 'feature' || feature.payload?.status !== 'draft') throw finalizationError('SDLC_AGGREGATE_INVALID', 'Only an exact current draft feature can be finalized.', false, 'refresh-exact-ref', 'FEATURE_NOT_DRAFT'); if (feature.recordId !== ref.recordId || feature.version !== ref.version) throw finalizationError('SDLC_AGGREGATE_INVALID', 'Feature reference is stale for finalization.', false, 'refresh-exact-ref', 'FEATURE_STALE'); }
function assertAcceptedReview(review, featureRef) { if (review.payload?.disposition !== 'approved') throw finalizationError('SDLC_AGGREGATE_INVALID', 'Finalization requires an approved review observation.', false, 'request-human-review', 'REVIEW_NOT_ACCEPTED'); if (review.payload?.reviewer?.kind !== 'human' && review.payload?.reviewer?.kind !== 'policy') throw finalizationError('SDLC_AGGREGATE_INVALID', 'Accepted review must be attributed to human or policy authority.', false, 'request-human-review', 'REVIEW_AUTHORITY_INVALID'); const reviewedRefs = review.payload?.reviewedRefs ?? []; if (!reviewedRefs.some((ref) => sameRef(ref, featureRef))) throw finalizationError('SDLC_AGGREGATE_INVALID', 'Accepted review does not target the exact feature predecessor.', false, 'refresh-exact-ref', 'REVIEW_FEATURE_MISMATCH'); }
function buildSuccessorPayload(payload, input) { return { ...structuredClone(payload ?? {}), status: 'active', extensions: { ...structuredClone(payload?.extensions ?? {}), 'sdlc.feature-finalization': { predecessor: input.featureRef, acceptedReview: input.acceptedReviewRef, authority: input.authority, policy: input.finalizationPolicy, sourceIdempotencyKey: input.sourceIdempotencyKey, finalizationDigest: finalizationDigest(input, payload) } } }; }
function finalizationDigest(input, payload) { return `sha256:${createHash('sha256').update(canonicalJson({ featureRef: input.featureRef, acceptedReviewRef: input.acceptedReviewRef, authority: input.authority, finalizationPolicy: input.finalizationPolicy, payload })).digest('hex')}`; }
async function resolveSuccessor(records, predecessor, recordId) { const history = await records.getHistory(predecessor.logicalId, predecessor.namespace); const successor = history.find((record) => record.recordId === recordId && record.isCurrent); if (!successor) throw finalizationError('SDLC_AGGREGATE_BLOCKED', 'Feature successor could not be resolved exactly.', true, 'refresh-exact-ref', 'SUCCESSOR_REFERENCE_UNRESOLVED'); return { namespace: successor.namespace, logicalId: successor.logicalId, recordId: successor.recordId, version: successor.version }; }
function exactRef(value, field, namespace) { if (!isObject(value) || !nonEmpty(value.namespace) || !nonEmpty(value.logicalId) || !nonEmpty(value.recordId) || !Number.isInteger(value.version) || value.version < 1) throw finalizationError('SDLC_AGGREGATE_INVALID', `${field} requires an exact immutable reference.`, false, 'fix-input', 'REFERENCE_INVALID'); if (namespace && value.namespace !== namespace) throw finalizationError('SDLC_AGGREGATE_INVALID', `${field} must remain in the selected namespace.`, false, 'refresh-exact-ref', 'REFERENCE_NAMESPACE_MISMATCH'); return Object.freeze({ namespace: value.namespace.trim(), logicalId: value.logicalId.trim(), recordId: value.recordId.trim(), version: value.version }); }
function sameRef(left, right) { return left?.namespace === right?.namespace && left?.logicalId === right?.logicalId && left?.recordId === right?.recordId && left?.version === right?.version; }
function validAuthority(value) { return isObject(value) && ['human', 'policy'].includes(value.kind) && nonEmpty(value.id); }
function finalizationError(code, message, retryable, nextAction, issueCode, path = '/') { const error = new Error(message); error.code = code === 'SDLC_AGGREGATE_CONFLICT' ? 'MUTATION_PLAN_CONFLICT' : code === 'SDLC_AGGREGATE_INVALID' ? 'MUTATION_PLAN_INVALID' : 'VALIDATION_FAILED'; error.details = { aggregate: normalizeAggregateError({ code, message, retryable, nextAction, issues: [{ path, code: issueCode, message }] }) }; return error; }
function canonicalJson(value) { if (value === null || typeof value === 'boolean' || typeof value === 'string' || typeof value === 'number') return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`; return `{${Object.entries(value).filter(([, child]) => child !== undefined).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => `${JSON.stringify(key)}:${canonicalJson(child)}`).join(',')}}`; }
function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function nonEmpty(value) { return typeof value === 'string' && value.trim().length > 0; }