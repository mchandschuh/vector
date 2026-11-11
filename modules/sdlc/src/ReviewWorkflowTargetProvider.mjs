import { createHash } from 'node:crypto';

export const SDLC_REVIEW_TARGET_PROVIDER_ID = 'sdlc.independent-review-target';
export const SDLC_REVIEW_TARGET_PROVIDER_VERSION = '1.0.0';

export const sdlcReviewWorkflowTargetProvider = Object.freeze({
  providerId: SDLC_REVIEW_TARGET_PROVIDER_ID,
  version: SDLC_REVIEW_TARGET_PROVIDER_VERSION,
  async resolveTarget(record) {
    if (!record || record.logicalType !== 'review' || !validRef(record.ref)) return null;
    const packet = record.metadata?.sdlcIndependentReview;
    const input = packet?.packet;
    if (!validInput(input) || input.packetDigest !== packet?.packetDigest) return null;
    return Object.freeze({
      providerId: SDLC_REVIEW_TARGET_PROVIDER_ID,
      providerVersion: SDLC_REVIEW_TARGET_PROVIDER_VERSION,
      target: Object.freeze({ ...record.ref }),
      versionDigest: `sha256:${createHash('sha256').update(canonical({ ref: record.ref, payload: record.payload, packetDigest: packet.packetDigest })).digest('hex')}`,
      repositoryScope: Object.freeze({ repository: Object.freeze({ ...input.repository }), branch: input.branch }),
      executionRequirement: Object.freeze({ ...input.reviewerRequirement, providerId: SDLC_REVIEW_TARGET_PROVIDER_ID, providerVersion: SDLC_REVIEW_TARGET_PROVIDER_VERSION }),
    });
  },
});

export function validInput(input) {
  return isObject(input) && validRef(input.repository) && nonEmpty(input.branch) && validRef(input.candidate) && validRef(input.snapshot)
    && validRef(input.run) && validRef(input.result) && validRef(input.context) && validRef(input.implementorProfile)
    && validRef(input.reviewerProfile) && nonEmpty(input.implementorWorker) && nonEmpty(input.implementorSession)
    && isObject(input.reviewerRequirement) && nonEmpty(input.reviewerRequirement.profileId)
    && Number.isInteger(input.reviewerRequirement.profileDeclarationVersion) && Array.isArray(input.reviewerRequirement.requiredCapabilityIds)
    && input.reviewerRequirement.requiredCapabilityIds.length > 0 && input.reviewerRequirement.requiredCapabilityIds.every(nonEmpty)
    && nonEmpty(input.packetDigest) && Array.isArray(input.readOnlyToolOperationIds) && input.readOnlyToolOperationIds.length > 0;
}
function validRef(value) { return isObject(value) && nonEmpty(value.namespace) && nonEmpty(value.logicalId) && nonEmpty(value.recordId) && Number.isInteger(value.version) && value.version > 0; }
function nonEmpty(value) { return typeof value === 'string' && value.trim().length > 0; }
function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function canonical(value) { if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`; return `{${Object.entries(value).filter(([, child]) => child !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => `${JSON.stringify(key)}:${canonical(child)}`).join(',')}}`; }