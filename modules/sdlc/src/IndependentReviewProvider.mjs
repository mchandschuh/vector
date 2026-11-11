export const SDLC_INDEPENDENT_REVIEW_PROVIDER_ID = 'sdlc.independent-review';
export const SDLC_INDEPENDENT_REVIEW_PROVIDER_VERSION = '1.0.0';

/** Deterministic review transition evaluator; it consumes U4 facts and never self-accepts. */
export const sdlcIndependentReviewProvider = Object.freeze({
  providerId: SDLC_INDEPENDENT_REVIEW_PROVIDER_ID,
  version: SDLC_INDEPENDENT_REVIEW_PROVIDER_VERSION,
  evaluate(request) {
    if (!isObject(request) || !isObject(request.candidate) || !isObject(request.reviewer) || !isObject(request.coverage)) return reject('REVIEW_INPUT_INVALID');
    if (!nonEmpty(request.candidate.id) || !nonEmpty(request.reviewer.id)) return reject('REVIEW_IDENTITY_INVALID');
    if (request.candidate.implementorId === request.reviewer.id || request.candidate.implementorKind === request.reviewer.kind && request.candidate.implementorId === request.reviewer.id) return reject('SELF_REVIEW_FORBIDDEN');
    if (request.reviewer.kind !== 'human' && request.reviewer.kind !== 'service') return reject('REVIEWER_AUTHORITY_INVALID');
    if (!Array.isArray(request.exactRefs) || request.exactRefs.length === 0) return reject('EXACT_REVIEW_INPUTS_REQUIRED');
    if (request.coverage.state === 'complete' && request.disposition === 'accept') return result('accepted', 'REVIEW_ACCEPTED');
    if (request.coverage.state === 'technical-failure' && request.disposition === 'retry') return result('technical-retry', 'TECHNICAL_RETRY_REQUIRED');
    if (request.coverage.state === 'failed-terminal' || request.disposition === 'fail') return result('failed-terminal', 'REVIEW_TERMINAL_FAILURE');
    return result('revision-required', request.coverage.state === 'complete' ? 'REVIEW_CHANGES_REQUESTED' : 'COVERAGE_NOT_ACCEPTABLE');
  },
});
function result(state, reason) { return Object.freeze({ provider: { id: SDLC_INDEPENDENT_REVIEW_PROVIDER_ID, version: SDLC_INDEPENDENT_REVIEW_PROVIDER_VERSION }, state, reasons: Object.freeze([reason]), authority: { independent: true, accepted: state === 'accepted', implementorMayAccept: false } }); }
function reject(reason) { return Object.freeze({ provider: { id: SDLC_INDEPENDENT_REVIEW_PROVIDER_ID, version: SDLC_INDEPENDENT_REVIEW_PROVIDER_VERSION }, state: 'rejected', reasons: Object.freeze([reason]), authority: { independent: false, accepted: false, implementorMayAccept: false } }); }
function nonEmpty(value) { return typeof value === 'string' && value.trim().length > 0; }
function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }