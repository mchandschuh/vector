import { createHash } from 'node:crypto';

export const SDLC_REVIEW_CONTEXT_PROVIDER_ID = 'sdlc.independent-review-target';
export const SDLC_REVIEW_CONTEXT_PROVIDER_VERSION = '1.0.0';

/** Bounded read-only context for an independently dispatched review packet. */
export const sdlcReviewWorkflowContextProvider = Object.freeze({
  providerId: SDLC_REVIEW_CONTEXT_PROVIDER_ID,
  version: SDLC_REVIEW_CONTEXT_PROVIDER_VERSION,
  async compileContext(target, records) {
    const review = await records.getExact(target.target);
    const input = review?.metadata?.sdlcIndependentReview?.packet;
    if (!review || review.logicalType !== 'review' || !input?.packetDigest) return result('unverifiable', target);
    const refs = [target.target, input.candidate, input.snapshot, input.run, input.result, input.context, input.implementorProfile, input.reviewerProfile, input.repository];
    const resolved = await Promise.all(refs.map((ref) => records.getExact(ref)));
    if (resolved.some((record) => !record)) return result('unverifiable', target);
    return Object.freeze({
      status: 'compiled', target, packageRef: target.target, policyRef: target.target, inputRefs: Object.freeze(refs),
      inputDigest: digest({ target: target.target, packetDigest: input.packetDigest }),
      selectionWatermark: digest(resolved.map((record) => ({ ref: record.ref, logicalType: record.logicalType }))),
      compiler: Object.freeze({ id: 'sdlc-independent-review-context', version: SDLC_REVIEW_CONTEXT_PROVIDER_VERSION }),
      sections: Object.freeze([
        section('review-scope', 10, true, `candidate=${input.candidate.logicalId}; repository=${input.repository.logicalId}; branch=${input.branch}`, [input.candidate, input.repository]),
        section('review-authority', 20, true, `reviewer=${input.reviewerProfileId}; read-only-tools=${(input.readOnlyToolOperationIds ?? []).join(',')}`, [input.reviewerProfile]),
        section('review-inputs', 30, true, refs.slice(1).map((ref) => `${ref.logicalId}@${ref.recordId}`).join('\n'), refs.slice(1)),
      ]), omissions: Object.freeze([]), inference: Object.freeze([]),
    });
  },
});

function result(status, target) { return Object.freeze({ status, target, packageRef: target.target, policyRef: target.target, inputRefs: Object.freeze([]), inputDigest: digest({ status, target: target.target }), selectionWatermark: 'unavailable', compiler: Object.freeze({ id: 'sdlc-independent-review-context', version: SDLC_REVIEW_CONTEXT_PROVIDER_VERSION }), sections: Object.freeze([]), omissions: Object.freeze([{ sectionId: 'review-context', reasonCode: 'EXACT_INPUT_UNRESOLVABLE' }]), inference: Object.freeze([]) }); }
function section(sectionId, order, required, content, sourceRefs) { return Object.freeze({ sectionId, order, required, content, sourceRefs: Object.freeze(sourceRefs) }); }
function digest(value) { return `sha256:${createHash('sha256').update(canonical(value)).digest('hex')}`; }
function canonical(value) { if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`; return `{${Object.entries(value).filter(([, item]) => item !== undefined).sort(([left], [right]) => left.localeCompare(right)).map(([name, item]) => `${JSON.stringify(name)}:${canonical(item)}`).join(',')}}`; }