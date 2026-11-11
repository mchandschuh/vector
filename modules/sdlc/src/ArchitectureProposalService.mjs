import { createHash } from 'node:crypto';
import { assertQualifiedRecordVersionRef, cloneQualifiedRecordVersionRef, sameQualifiedRecordVersionRef } from './QualifiedRecordVersionRef.mjs';

const PROPOSAL_FEEDBACK = Object.freeze({
  INPUT_INVALID: { field: 'proposal', requirement: 'Send one JSON object containing only the declared proposal fields.', nextAction: 'Retry with a schema-shaped proposal object.', message: 'The architecture proposal must be a JSON object containing the declared proposal fields.', retryable: true },
  SUMMARY_REQUIRED: { field: 'summary', requirement: 'Provide a bounded architecture-proposal summary.', nextAction: 'Add a concise summary and retry.', message: 'summary is required and must be non-empty.', retryable: true },
  ALTERNATIVES_INVALID: { field: 'alternatives', requirement: 'Provide one to five bounded alternatives for comparison.', nextAction: 'Add one to five bounded alternatives and retry.', message: 'alternatives must contain one to five bounded entries.', retryable: true },
  ALTERNATIVE_INVALID: { field: 'alternatives', requirement: 'Each alternative needs an id, description, trade-offs, assumptions, required spikes, and exact source references.', nextAction: 'Correct the named alternative and retry.', message: 'An architecture alternative is incomplete or invalid.', retryable: true },
  SOURCE_INVALID: { field: 'sourceRefs', requirement: 'Every source reference must be an exact current driver, requirement, or risk reference from the host context.', nextAction: 'Copy complete exact references from the bounded context and retry.', message: 'A proposal source reference is invalid or outside the host context.', retryable: true },
  HOST_CONTEXT_REQUIRED: { field: 'host context', requirement: 'The host must provide the bounded architecture context before validation.', nextAction: 'Wait for a valid bounded context; do not guess source references.', message: 'The architecture proposal host context is unavailable.', retryable: false },
  HOST_CONTEXT_INVALID: { field: 'host context', requirement: 'The host context must include exact driver, requirement, risk, repository, branch, and digest data.', nextAction: 'Request a fresh exact architecture context.', message: 'The architecture proposal host context is invalid or stale.', retryable: false },
});
const DIGEST = /^sha256:[0-9a-f]{64}$/u;
const MAX_TEXT = 2000;

export const architectureProposalResultSchema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'SDLC architecture proposal result',
  description: 'Closed proposal-only architecture material. It contains no technology selection, finalization, readiness, approval, evidence, or dispatch authority.',
  type: 'object',
  additionalProperties: false,
  properties: {
    status: { type: 'string', enum: ['accepted', 'rejected'] },
    authority: { const: 'deterministic-validation-required' },
    proposalRef: { type: 'string', pattern: '^proposal:[0-9a-f]{64}$' },
    provenance: {
      type: 'object', additionalProperties: false,
      required: ['attemptId', 'sessionId', 'profileId', 'profileDeclarationVersion', 'contextDigest', 'targetRef', 'sourceRefs', 'canonicalFingerprint'],
      properties: {
        attemptId: { type: 'string', minLength: 1 }, sessionId: { type: 'string', minLength: 1 }, profileId: { type: 'string', const: 'sdlc.architecture-proposer@1' }, profileDeclarationVersion: { type: 'integer', const: 1 }, contextDigest: { type: 'string', pattern: '^sha256:[0-9a-f]{64}$' }, targetRef: { type: 'string', minLength: 1 }, sourceRefs: { type: 'array', minItems: 1, items: { type: 'object', additionalProperties: false, required: ['namespace', 'logicalId', 'recordId', 'version'], properties: { namespace: { type: 'string', minLength: 1 }, logicalId: { type: 'string', minLength: 1 }, recordId: { type: 'string', minLength: 1 }, version: { type: 'integer', minimum: 1 } } } }, canonicalFingerprint: { type: 'string', pattern: '^sha256:[0-9a-f]{64}$' },
      },
    },
    proposal: {
      type: 'object', additionalProperties: false, required: ['summary', 'alternatives'],
      properties: {
        summary: { type: 'string', minLength: 1, maxLength: MAX_TEXT },
        alternatives: { type: 'array', minItems: 1, maxItems: 5, items: { type: 'object', additionalProperties: false, required: ['id', 'description', 'tradeOffs', 'assumptions', 'requiredSpikes', 'sourceRefs'], properties: { id: { type: 'string', pattern: '^ALT-[A-Za-z0-9][A-Za-z0-9._-]*$' }, description: { type: 'string', minLength: 1, maxLength: MAX_TEXT }, tradeOffs: { type: 'array', maxItems: 10, items: { type: 'string', minLength: 1, maxLength: MAX_TEXT } }, assumptions: { type: 'array', maxItems: 10, items: { type: 'string', minLength: 1, maxLength: MAX_TEXT } }, requiredSpikes: { type: 'array', maxItems: 10, items: { type: 'string', minLength: 1, maxLength: MAX_TEXT } }, sourceRefs: { type: 'array', minItems: 1, maxItems: 20, items: { type: 'object', additionalProperties: false, required: ['namespace', 'logicalId', 'recordId', 'version'], properties: { namespace: { type: 'string', minLength: 1 }, logicalId: { type: 'string', minLength: 1 }, recordId: { type: 'string', minLength: 1 }, version: { type: 'integer', minimum: 1 } } } } } } },
      },
    },
    feedbackVersion: { const: 1 }, errorCode: { type: 'string', minLength: 1 }, reasonCode: { type: 'string', minLength: 1 }, message: { type: 'string', minLength: 1, maxLength: 500 }, retryable: { type: 'boolean' },
    correction: { type: 'object', additionalProperties: false, required: ['field', 'requirement', 'nextAction'], properties: { field: { type: 'string', minLength: 1 }, requirement: { type: 'string', minLength: 1 }, nextAction: { type: 'string', minLength: 1 } } },
  },
  anyOf: [{ required: ['status', 'authority', 'proposalRef', 'provenance', 'proposal'] }, { required: ['status', 'authority', 'feedbackVersion', 'errorCode', 'reasonCode', 'message', 'retryable', 'correction'] }],
};

export class ArchitectureProposalError extends Error {
  constructor(reasonCode, message) { super(message); this.name = 'ArchitectureProposalError'; this.reasonCode = reasonCode; this.code = `SDLC_ARCHITECTURE_PROPOSAL_${reasonCode}`; }
}

export function architectureProposalFeedback(error) {
  const reasonCode = typeof error?.reasonCode === 'string' && PROPOSAL_FEEDBACK[error.reasonCode] ? error.reasonCode : 'INPUT_INVALID';
  const detail = PROPOSAL_FEEDBACK[reasonCode];
  return Object.freeze({ status: 'rejected', feedbackVersion: 1, authority: 'deterministic-validation-required', errorCode: typeof error?.code === 'string' ? error.code : `SDLC_ARCHITECTURE_PROPOSAL_${reasonCode}`, reasonCode, message: detail.message, retryable: detail.retryable, correction: Object.freeze({ field: detail.field, requirement: detail.requirement, nextAction: detail.nextAction }) });
}

export function submitArchitectureProposal(input, hostContext) { try { return validateArchitectureProposal(input, hostContext); } catch (error) { if (!(error instanceof ArchitectureProposalError)) throw error; return architectureProposalFeedback(error); } }

export function validateArchitectureProposal(input, hostContext) {
  const context = validateHostContext(hostContext);
  const proposal = normalizeProposal(input, context);
  const canonicalFingerprint = digest({ proposal, hostContext: stableContext(context) });
  return Object.freeze({ status: 'accepted', proposalRef: `proposal:${canonicalFingerprint.slice(7)}`, authority: 'deterministic-validation-required', provenance: Object.freeze({ attemptId: context.attemptId, sessionId: context.sessionId, profileId: context.profileId, profileDeclarationVersion: context.profileDeclarationVersion, contextDigest: context.contextDigest, targetRef: context.targetRef, sourceRefs: Object.freeze(context.sourceRefs.map(cloneQualifiedRecordVersionRef)), canonicalFingerprint }), proposal });
}

function validateHostContext(value) {
  if (!isObject(value)) fail('HOST_CONTEXT_REQUIRED', 'Architecture proposal host context is required.');
  for (const field of ['attemptId', 'sessionId', 'profileId', 'targetRef', 'branch']) if (!text(value[field])) fail('HOST_CONTEXT_INVALID', `Host context ${field} is required.`);
  if (value.profileId !== 'sdlc.architecture-proposer@1' || value.profileDeclarationVersion !== 1 || !DIGEST.test(value.contextDigest) || !Array.isArray(value.sourceRefs) || value.sourceRefs.length === 0 || !isObject(value.repository)) fail('HOST_CONTEXT_INVALID', 'Host context identity, digest, repository, or source refs are invalid.');
  const refs = [...value.sourceRefs, value.repository];
  for (const ref of refs) { try { assertQualifiedRecordVersionRef(ref, 'architecture source reference'); } catch { fail('HOST_CONTEXT_INVALID', 'Host context contains a malformed exact reference.'); } }
  return Object.freeze({ ...value, sourceRefs: Object.freeze(value.sourceRefs.map(cloneQualifiedRecordVersionRef)), repository: cloneQualifiedRecordVersionRef(value.repository) });
}

function normalizeProposal(input, hostContext) {
  if (!isObject(input)) fail('INPUT_INVALID', 'Architecture proposal input must be an object.');
  const allowed = new Set(['summary', 'alternatives']);
  if (Object.keys(input).some((key) => !allowed.has(key))) fail('INPUT_INVALID', 'Architecture proposal contains an unsupported field.');
  if (!text(input.summary) || input.summary.length > MAX_TEXT) fail('SUMMARY_REQUIRED', 'Architecture proposal summary must be bounded and non-empty.');
  if (!Array.isArray(input.alternatives) || input.alternatives.length < 1 || input.alternatives.length > 5) fail('ALTERNATIVES_INVALID', 'Architecture proposal requires one to five alternatives.');
  const ids = new Set();
  const alternatives = input.alternatives.map((value) => {
    if (!isObject(value) || !/^ALT-[A-Za-z0-9][A-Za-z0-9._-]*$/u.test(value.id ?? '') || ids.has(value.id) || !text(value.description) || value.description.length > MAX_TEXT) fail('ALTERNATIVE_INVALID', 'Each architecture alternative requires a unique ALT-* id and bounded description.');
    ids.add(value.id);
    const sourceRefs = exactRefs(value.sourceRefs, hostContext.sourceRefs);
    return Object.freeze({ id: value.id, description: value.description.trim(), tradeOffs: boundedStrings(value.tradeOffs, 'tradeOffs'), assumptions: boundedStrings(value.assumptions, 'assumptions'), requiredSpikes: boundedStrings(value.requiredSpikes, 'requiredSpikes'), sourceRefs: Object.freeze(sourceRefs) });
  });
  return Object.freeze({ summary: input.summary.trim(), alternatives: Object.freeze(alternatives) });
}

function exactRefs(value, allowed) {
  if (!Array.isArray(value) || value.length < 1 || value.length > 20) fail('SOURCE_INVALID', 'Each alternative must cite one to twenty exact source refs.');
  const result = value.map((item) => { try { assertQualifiedRecordVersionRef(item, 'proposal source reference'); } catch { fail('SOURCE_INVALID', 'Every proposal source must be an exact structured reference.'); } if (!allowed.some((candidate) => sameQualifiedRecordVersionRef(candidate, item))) fail('SOURCE_INVALID', 'Proposal source is outside the exact current architecture context.'); return cloneQualifiedRecordVersionRef(item); });
  if (result.some((item, index) => result.slice(0, index).some((prior) => sameQualifiedRecordVersionRef(prior, item)))) fail('SOURCE_INVALID', 'Proposal source refs must be unique.');
  return result.sort(compareRefs);
}
function boundedStrings(value, field) { if (!Array.isArray(value) || value.length > 10 || value.some((item) => !text(item) || item.length > MAX_TEXT)) fail('ALTERNATIVE_INVALID', `${field} must contain bounded non-empty strings.`); return Object.freeze([...new Set(value.map((item) => item.trim()))].sort()); }
function stableContext(value) { return { attemptId: value.attemptId, sessionId: value.sessionId, profileId: value.profileId, profileDeclarationVersion: value.profileDeclarationVersion, contextDigest: value.contextDigest, targetRef: value.targetRef, branch: value.branch, repository: value.repository, sourceRefs: [...value.sourceRefs].sort(compareRefs) }; }
function compareRefs(left, right) { return `${left.namespace}\u0000${left.logicalId}\u0000${left.recordId}\u0000${left.version}`.localeCompare(`${right.namespace}\u0000${right.logicalId}\u0000${right.recordId}\u0000${right.version}`); }
function digest(value) { return `sha256:${createHash('sha256').update(canonicalJson(value), 'utf8').digest('hex')}`; }
function canonicalJson(value) { if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`; return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => `${JSON.stringify(key)}:${canonicalJson(child)}`).join(',')}}`; }
function text(value) { return typeof value === 'string' && value.trim().length > 0; }
function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function fail(reasonCode, message) { throw new ArchitectureProposalError(reasonCode, message); }