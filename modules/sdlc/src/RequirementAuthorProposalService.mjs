import { createHash } from 'node:crypto';
import { cloneQualifiedRecordVersionRef, sameQualifiedRecordVersionRef, assertQualifiedRecordVersionRef } from './QualifiedRecordVersionRef.mjs';

const PROPOSAL_KINDS = new Set(['requirement', 'ambiguity', 'contradiction']);
const DIGEST = /^sha256:[0-9a-f]{64}$/u;
const PROPOSAL_FEEDBACK = Object.freeze({
  INPUT_INVALID: { field: 'proposal', requirement: 'Send one JSON object containing only the declared proposal fields.', nextAction: 'Retry with a schema-shaped proposal object.', message: 'The proposal must be a JSON object containing the declared proposal fields.', retryable: true },
  KIND_INVALID: { field: 'proposalKind', requirement: 'Use exactly one of: requirement, ambiguity, contradiction.', nextAction: 'Choose one allowed proposalKind and retry.', message: 'proposalKind is not allowed; choose requirement, ambiguity, or contradiction.', retryable: true },
  STATEMENT_REQUIRED: { field: 'statement', requirement: 'Provide a non-empty proposed requirement or issue statement.', nextAction: 'Add a concise statement and retry.', message: 'statement is required and must be non-empty.', retryable: true },
  RATIONALE_REQUIRED: { field: 'rationale', requirement: 'Provide a non-empty explanation grounded in the supplied context.', nextAction: 'Add the supporting rationale and retry.', message: 'rationale is required and must be non-empty.', retryable: true },
  AFFECTED_REFS_INVALID: { field: 'affectedRefs', requirement: 'Provide one to twenty affected references.', nextAction: 'Use a non-empty array containing one to twenty references from the host context.', message: 'affectedRefs must contain one to twenty host-selected references.', retryable: true },
  AFFECTED_REF_INVALID: { field: 'affectedRefs', requirement: 'Every reference must be an object containing namespace, logicalId, recordId, and positive version.', nextAction: 'Copy one exact structured reference object from allowedAffectedRefs and retry.', message: 'Every affectedRefs entry must be a qualified record-version object.', retryable: true },
  AFFECTED_REF_OUT_OF_SCOPE: { field: 'affectedRefs', requirement: 'Use only exact { namespace, logicalId, recordId, version } objects present in allowedAffectedRefs; do not invent or transform fields.', nextAction: 'Copy the complete structured reference object from allowedAffectedRefs and retry.', message: 'One or more affectedRefs are outside the host-selected context.', retryable: true },
  AFFECTED_REF_DUPLICATE: { field: 'affectedRefs', requirement: 'Each affected reference must appear exactly once.', nextAction: 'Remove duplicate references and retry.', message: 'affectedRefs must contain unique references.', retryable: true },
  ACCEPTANCE_CRITERIA_INVALID: { field: 'acceptanceCriteria', requirement: 'If supplied, use at most twenty non-empty strings, each at most 1000 characters.', nextAction: 'Remove invalid criteria or omit acceptanceCriteria and retry.', message: 'acceptanceCriteria is optional but must contain bounded non-empty strings.', retryable: true },
  HOST_CONTEXT_REQUIRED: { field: 'host context', requirement: 'The host must provide the bounded proposal context before validation.', nextAction: 'Do not retry with altered proposal fields; wait for a valid host context.', message: 'The host proposal context is unavailable.', retryable: false },
  HOST_CONTEXT_INVALID: { field: 'host context', requirement: 'The host context must include valid attempt, session, profile, digest, target, and allowed-reference data.', nextAction: 'Do not guess host context values; request a fresh bounded context.', message: 'The host proposal context is invalid or stale.', retryable: false },
});

export class RequirementAuthorProposalError extends Error {
  constructor(reasonCode, message) {
    super(message);
    this.name = 'RequirementAuthorProposalError';
    this.code = `SDLC_REQUIREMENT_AUTHOR_PROPOSAL_${reasonCode}`;
    this.reasonCode = reasonCode;
  }
}

/**
 * Validate one manifest-authorized requirement-author proposal without writing
 * a record, changing Workflow state, or assigning criterion identity.
 */
export function requirementAuthorProposalFeedback(error) {
  const reasonCode = typeof error?.reasonCode === 'string' && PROPOSAL_FEEDBACK[error.reasonCode] ? error.reasonCode : 'INPUT_INVALID';
  const detail = PROPOSAL_FEEDBACK[reasonCode];
  return Object.freeze({
    status: 'rejected',
    feedbackVersion: 1,
    authority: 'deterministic-validation-required',
    errorCode: typeof error?.code === 'string' ? error.code : `SDLC_REQUIREMENT_AUTHOR_PROPOSAL_${reasonCode}`,
    reasonCode,
    message: detail.message,
    retryable: detail.retryable,
    correction: Object.freeze({ field: detail.field, requirement: detail.requirement, nextAction: detail.nextAction }),
  });
}

export function submitRequirementAuthorProposal(input, hostContext) {
  try {
    return validateRequirementAuthorProposal(input, hostContext);
  } catch (error) {
    if (!(error instanceof RequirementAuthorProposalError)) throw error;
    return requirementAuthorProposalFeedback(error);
  }
}

export function validateRequirementAuthorProposal(input, hostContext) {
  validateHostContext(hostContext);
  const proposal = normalizeProposal(input, hostContext);
  const canonicalFingerprint = `sha256:${sha256(canonicalJson({ proposal, hostContext: stableHostContext(hostContext) }))}`;
  return Object.freeze({
    status: 'accepted',
    proposalRef: `proposal:${canonicalFingerprint.slice('sha256:'.length)}`,
    authority: 'deterministic-validation-required',
    provenance: Object.freeze({
      attemptId: hostContext.attemptId,
      sessionId: hostContext.sessionId,
      profileId: hostContext.profileId,
      profileDeclarationVersion: hostContext.profileDeclarationVersion,
      contextDigest: hostContext.contextDigest,
      targetRef: hostContext.targetRef,
      canonicalFingerprint,
    }),
  });
}

function normalizeProposal(input, hostContext) {
  if (!isObject(input)) fail('INPUT_INVALID', 'Requirement-author proposal input must be an object.');
  if (!PROPOSAL_KINDS.has(input.proposalKind)) fail('KIND_INVALID', 'Proposal kind is outside the requirement-author contract.');
  if (!text(input.statement)) fail('STATEMENT_REQUIRED', 'Proposal statement must be non-empty.');
  if (!text(input.rationale)) fail('RATIONALE_REQUIRED', 'Proposal rationale must be non-empty.');
  if (!Array.isArray(input.affectedRefs) || input.affectedRefs.length < 1 || input.affectedRefs.length > 20) fail('AFFECTED_REFS_INVALID', 'Proposal must cite one to twenty host-selected affected references.');
  const affectedRefs = input.affectedRefs.map((value) => {
    try { assertQualifiedRecordVersionRef(value, 'affected reference'); } catch { fail('AFFECTED_REF_INVALID', 'Every affected reference must be a qualified record-version object.'); }
    if (!hostContext.allowedAffectedRefs.some((allowed) => sameQualifiedRecordVersionRef(allowed, value))) fail('AFFECTED_REF_OUT_OF_SCOPE', 'Proposal references a record version outside the host-selected context.');
    return cloneQualifiedRecordVersionRef(value);
  });
  if (affectedRefs.some((value, index) => affectedRefs.some((other, otherIndex) => otherIndex < index && sameQualifiedRecordVersionRef(value, other)))) fail('AFFECTED_REF_DUPLICATE', 'Affected references must be unique.');
  if (input.acceptanceCriteria !== undefined) {
    if (!Array.isArray(input.acceptanceCriteria) || input.acceptanceCriteria.length > 20 || input.acceptanceCriteria.some((value) => !text(value) || value.length > 1000)) fail('ACCEPTANCE_CRITERIA_INVALID', 'Acceptance-criterion suggestions must be bounded non-empty strings.');
  }
  return Object.freeze({
    proposalKind: input.proposalKind,
    statement: input.statement.trim(),
    rationale: input.rationale.trim(),
    ...(input.acceptanceCriteria?.length ? { acceptanceCriteria: Object.freeze(input.acceptanceCriteria.map((value) => value.trim())) } : {}),
    affectedRefs: Object.freeze(affectedRefs.sort(compareRefs)),
  });
}

function validateHostContext(value) {
  if (!isObject(value)) fail('HOST_CONTEXT_REQUIRED', 'Host proposal context is required.');
  for (const field of ['attemptId', 'sessionId', 'profileId', 'targetRef']) if (!text(value[field])) fail('HOST_CONTEXT_INVALID', `Host context ${field} is required.`);
  if (!Number.isInteger(value.profileDeclarationVersion) || value.profileDeclarationVersion < 1) fail('HOST_CONTEXT_INVALID', 'Host profile declaration version must be positive.');
  if (!DIGEST.test(value.contextDigest)) fail('HOST_CONTEXT_INVALID', 'Host context digest must be a sha256 digest.');
  if (!Array.isArray(value.allowedAffectedRefs) || value.allowedAffectedRefs.length === 0) fail('HOST_CONTEXT_INVALID', 'Host context must provide exact allowed affected references.');
  for (const ref of value.allowedAffectedRefs) { try { assertQualifiedRecordVersionRef(ref, 'allowed affected reference'); } catch { fail('HOST_CONTEXT_INVALID', 'Host context allowed affected references must be qualified record-version objects.'); } }
}

function stableHostContext(value) {
  return { attemptId: value.attemptId, sessionId: value.sessionId, profileId: value.profileId, profileDeclarationVersion: value.profileDeclarationVersion, contextDigest: value.contextDigest, targetRef: value.targetRef, allowedAffectedRefs: [...value.allowedAffectedRefs].map(cloneQualifiedRecordVersionRef).sort(compareRefs) };
}
function text(value) { return typeof value === 'string' && value.trim().length > 0; }
function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function fail(reasonCode, message) { throw new RequirementAuthorProposalError(reasonCode, message); }
function compareRefs(left, right) { return `${left.namespace}\u0000${left.logicalId}\u0000${left.recordId}\u0000${left.version}`.localeCompare(`${right.namespace}\u0000${right.logicalId}\u0000${right.recordId}\u0000${right.version}`); }
function sha256(value) { return createHash('sha256').update(value, 'utf8').digest('hex'); }
function canonicalJson(value) { if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value); if (typeof value === 'number') return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`; return `{${Object.entries(value).filter(([, child]) => child !== undefined).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => `${JSON.stringify(key)}:${canonicalJson(child)}`).join(',')}}`; }