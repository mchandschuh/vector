import { createHash } from 'node:crypto';

export const REVIEW_READ_ONLY_TOOL_OPERATION_IDS = Object.freeze(['review.packet.read', 'review.snapshot.read', 'review.receipts.read']);
export class IndependentReviewDispatchService {
  constructor(records, workflowTargets, reconciliation, clock = () => new Date()) { this.records = records; this.workflowTargets = workflowTargets; this.reconciliation = reconciliation; this.clock = clock; }

  async dispatch(input) {
    validate(input);
    if (input.implementorProfileId === input.reviewerProfileId || input.implementorWorker === input.reviewerWorker || input.implementorSession === input.reviewerSession) throw error('SELF_REVIEW_FORBIDDEN');
    if (input.reviewerDisposition === 'accept' || input.reviewerMayAccept === true) throw error('REVIEW_ACCEPTANCE_REQUIRES_HUMAN');
    const packet = packetFor(input); const logicalId = `review_${packet.packetDigest.slice(7, 39)}`;
    const existing = await findExisting(this.records, logicalId, input.namespace);
    if (existing) return Object.freeze({ status: 'unchanged', review: ref(existing, input.namespace, logicalId), packetDigest: packet.packetDigest, reconciliation: undefined });
    const reviewedAt = this.clock().toISOString();
    const stored = await this.records.create({ namespace: input.namespace, logicalType: 'review', recordKind: 'internal', logicalId, title: `Independent review ${input.candidate.logicalId}`, metadata: { sdlcIndependentReview: { packetDigest: packet.packetDigest, createdAt: reviewedAt, packet } }, payload: { round: 1, reviewer: { kind: 'agent', id: input.reviewerWorker }, reviewedAt, disposition: 'inconclusive', completeness: 'unavailable', reviewedSnapshot: { namespace: input.snapshot.namespace, logicalId: input.snapshot.logicalId, recordId: input.snapshot.recordId, version: input.snapshot.version } } });
    const review = ref(stored, input.namespace, logicalId);
    await this.workflowTargets.register({ providerId: 'sdlc.independent-review-target', target: review, sourceIdempotencyKey: `review-target:${packet.packetDigest}` });
    const reconciliation = await this.reconciliation.reconcileBatch({ maxTargets: 1, targetRefs: [review], batchKey: `review-reconcile:${packet.packetDigest}` });
    return Object.freeze({ status: 'created', review, packetDigest: packet.packetDigest, reconciliation });
  }
}
async function findExisting(records, logicalId, namespace) {
  try { return await records.get(logicalId, namespace); }
  catch (caught) { if (caught?.code === 'NOT_FOUND') return null; throw caught; }
}
function packetFor(input) {
  const value = {
    repository: exactRef(input.repository, 'repository'),
    branch: boundedString(input.branch, 'branch'),
    candidate: exactRef(input.candidate, 'candidate'),
    snapshot: exactRef(input.snapshot, 'snapshot'),
    run: exactRef(input.run, 'run'),
    result: exactRef(input.result, 'result'),
    context: exactRef(input.context, 'context'),
    implementorProfile: exactRef(input.implementorProfile, 'implementorProfile'),
    reviewerProfile: exactRef(input.reviewerProfile, 'reviewerProfile'),
    implementorWorker: boundedString(input.implementorWorker, 'implementorWorker'),
    implementorSession: boundedString(input.implementorSession, 'implementorSession'),
    reviewerWorker: boundedString(input.reviewerWorker, 'reviewerWorker'),
    reviewerSession: boundedString(input.reviewerSession, 'reviewerSession'),
    reviewerRequirement: {
      profileId: boundedString(input.reviewerProfileId, 'reviewerProfileId'),
      profileDeclarationVersion: input.reviewerProfileDeclarationVersion,
      requiredCapabilityIds: [...input.reviewerCapabilityIds].sort(),
    },
    readOnlyToolOperationIds: [...REVIEW_READ_ONLY_TOOL_OPERATION_IDS],
  };
  return { ...value, packetDigest: `sha256:${createHash('sha256').update(canonical(value)).digest('hex')}` };
}
function validate(input) {
  if (!input || !nonEmpty(input.namespace) || !nonEmpty(input.branch) || !input.repository || !input.candidate || !input.snapshot || !input.run || !input.result || !input.context || !input.implementorProfile || !input.reviewerProfile || !nonEmpty(input.implementorProfileId) || !nonEmpty(input.reviewerProfileId) || !Number.isInteger(input.reviewerProfileDeclarationVersion) || !Array.isArray(input.reviewerCapabilityIds) || input.reviewerCapabilityIds.length === 0 || input.reviewerCapabilityIds.length > 32 || !input.reviewerCapabilityIds.every((value) => nonEmpty(value) && value.length <= 128) || !nonEmpty(input.implementorWorker) || !nonEmpty(input.implementorSession) || !nonEmpty(input.reviewerWorker) || !nonEmpty(input.reviewerSession)) throw error('REVIEW_DISPATCH_INPUT_INVALID');
  for (const [field, value] of Object.entries({ repository: input.repository, candidate: input.candidate, snapshot: input.snapshot, run: input.run, result: input.result, context: input.context, implementorProfile: input.implementorProfile, reviewerProfile: input.reviewerProfile })) exactRef(value, field);
  for (const [field, value] of Object.entries({ namespace: input.namespace, branch: input.branch, implementorProfileId: input.implementorProfileId, reviewerProfileId: input.reviewerProfileId, implementorWorker: input.implementorWorker, implementorSession: input.implementorSession, reviewerWorker: input.reviewerWorker, reviewerSession: input.reviewerSession })) boundedString(value, field);
}
function exactRef(value, field) { if (!value || typeof value !== 'object' || Array.isArray(value) || !boundedString(value.namespace, `${field}.namespace`) || !boundedString(value.logicalId, `${field}.logicalId`) || !boundedString(value.recordId, `${field}.recordId`) || !Number.isInteger(value.version) || value.version < 1 || value.version > 2147483647) throw error('REVIEW_DISPATCH_INPUT_INVALID'); return { namespace: value.namespace, logicalId: value.logicalId, recordId: value.recordId, version: value.version }; }
function boundedString(value, field) { if (!nonEmpty(value) || value.length > 256) throw error('REVIEW_DISPATCH_INPUT_INVALID'); return value; }
function ref(result, namespace, logicalId) { return exactRef({ namespace, logicalId, recordId: result.recordId ?? result.currentRecordId ?? `${logicalId}-v1`, version: result.version ?? result.currentVersion ?? 1 }, 'review'); }
function nonEmpty(value) { return typeof value === 'string' && value.trim().length > 0; }
function error(code) { const value = new Error(code); value.code = code; value.reasonCode = code; return value; }
function canonical(value) { if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`; return `{${Object.entries(value).filter(([, child]) => child !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => `${JSON.stringify(key)}:${canonical(child)}`).join(',')}}`; }