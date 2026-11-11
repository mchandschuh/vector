import { createHash } from 'node:crypto';
import { SDLC_REVIEW_TARGET_PROVIDER_ID, SDLC_REVIEW_TARGET_PROVIDER_VERSION, validInput } from './ReviewWorkflowTargetProvider.mjs';

export const sdlcReviewWorkflowReadinessProvider = Object.freeze({
  providerId: SDLC_REVIEW_TARGET_PROVIDER_ID,
  version: SDLC_REVIEW_TARGET_PROVIDER_VERSION,
  async evaluateReadiness(target, records) {
    const review = await records.getExact(target.target); const packet = review?.metadata?.sdlcIndependentReview; const input = packet?.packet;
    if (!review || review.logicalType !== 'review' || !validInput(input) || packet.packetDigest !== input.packetDigest) return decision(target, 'unverifiable', ['REVIEW_PACKET_INVALID']);
    const refs = [target.target, input.candidate, input.snapshot, input.run, input.result, input.context, input.implementorProfile, input.reviewerProfile, input.repository];
    const resolved = await Promise.all(refs.map((ref) => records.getExact(ref)));
    const missing = refs.filter((_, index) => !resolved[index]);
    if (missing.length) return decision(target, 'unverifiable', ['REVIEW_PACKET_INPUT_MISSING']);
    return decision(target, 'auto-dispatch', []);
  },
  async findDirtyTargets(notification) { return (notification.changedRefs ?? []).filter((ref) => ref?.logicalId?.startsWith('review_')); },
});

function decision(target, outcome, codes) { return Object.freeze({ target, outcome, inputDigest: `sha256:${createHash('sha256').update(JSON.stringify({ target: target.target, outcome, codes })).digest('hex')}`, policy: { id: 'sdlc.independent-review', version: '1.0.0' }, evaluator: { id: SDLC_REVIEW_TARGET_PROVIDER_ID, version: SDLC_REVIEW_TARGET_PROVIDER_VERSION }, reasons: Object.freeze(codes.map((code) => Object.freeze({ code, refs: [target.target] }))), ...(outcome === 'auto-dispatch' ? { schedulingHint: Object.freeze({ priority: 1, tieBreaker: `${target.target.namespace}:${target.target.logicalId}` }) } : {}) }); }