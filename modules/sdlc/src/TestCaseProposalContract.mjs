import { createHash } from 'node:crypto';

export const TEST_CASE_PROPOSAL_CONTRACT_ID = 'sdlc.test-case-proposal.v1';
const KINDS = new Set(['unit', 'integration', 'system', 'acceptance', 'regression', 'performance', 'security', 'manual', 'other']);
const SOURCES = new Set(['criterion', 'invariant', 'obligation']);
const AUTHORITY = new Set(['human', 'policy']);
const PROPOSAL_FEEDBACK = Object.freeze({
  INPUT_INVALID: { field: 'proposal', requirement: 'Send one JSON object containing only kind, title, targetScope, automation, steps, sourceRefs, verificationIntent, and provenance.', nextAction: 'Retry with a JSON object using only those declared fields.', message: 'The proposal must be one JSON object. Use only these fields: kind, title, targetScope, automation, steps, sourceRefs, verificationIntent, and provenance.', retryable: true },
  UNKNOWN_FIELD: { field: 'proposal', requirement: 'Use only kind, title, targetScope, automation, steps, sourceRefs, verificationIntent, and provenance.', nextAction: 'Remove unsupported fields and retry.', message: 'The proposal contains an unsupported field. Allowed fields are kind, title, targetScope, automation, steps, sourceRefs, verificationIntent, and provenance.', retryable: true },
  KIND_INVALID: { field: 'kind', requirement: 'Use exactly one approved kind: unit, integration, system, acceptance, regression, performance, security, manual, or other.', nextAction: 'Set kind exactly to security for this owner and retry.', message: 'kind is invalid. Allowed kinds are unit, integration, system, acceptance, regression, performance, security, manual, and other. This test-planner owner requires security.', retryable: true },
  SHAPE_INVALID: { field: 'proposal', requirement: 'Use an approved kind, non-empty title, at least one complete step, exact source refs, and valid provenance.', nextAction: 'Correct the proposal shape and retry once.', message: 'The proposal shape is invalid. Provide kind, a non-empty title, at least one step, exact sourceRefs, and valid provenance; use only the declared fields.', retryable: true },
  AUTOMATION_INVALID: { field: 'automation', requirement: 'If supplied, automation must be manual, automated, or hybrid.', nextAction: 'Choose an allowed automation value or omit the field and retry.', message: 'automation is invalid. Allowed values are manual, automated, and hybrid; omit automation when no mode is supplied.', retryable: true },
  STEP_INVALID: { field: 'steps', requirement: 'Every step must contain a STEP-* ID, non-empty action, expected result, and exact source refs.', nextAction: 'Correct every step and retry.', message: 'A step is invalid. Every step must be an object with an id beginning STEP-, a non-empty action, a non-empty expected result, and at least one exact source reference.', retryable: true },
  NFR_INTENT_INVALID: { field: 'verificationIntent', requirement: 'Non-functional verification intent must include dataset, environment, operation, threshold, and measurementMethod.', nextAction: 'Complete the non-functional verification intent and retry.', message: 'Non-functional verification is incomplete. Include dataset, environment, operation, threshold, and measurementMethod.', retryable: true },
  PROVENANCE_INVALID: { field: 'provenance', requirement: 'Provenance must identify the producer, profile, declaration version, and sha256 context digest.', nextAction: 'Copy provenance values from the bounded host context and retry.', message: 'provenance is invalid. Include producer.kind and producer.id, profileId, profileDeclarationVersion, and a contextDigest matching ^sha256:[0-9a-f]{64}$ from the bounded host context.', retryable: true },
  EXACT_REF_INVALID: { field: 'sourceRefs', requirement: 'Every source reference must contain namespace, logicalId, recordId, and positive version.', nextAction: 'Copy exact immutable source references and retry.', message: 'A source reference is invalid. Each sourceRefs entry must contain the exact namespace, logicalId, recordId, and positive integer version.', retryable: true },
  NAMESPACE_MISMATCH: { field: 'sourceRefs', requirement: 'Every source reference must use the host-selected namespace.', nextAction: 'Use only source references from the bounded host context and retry.', message: 'A source reference uses the wrong namespace. Copy source references from the bounded host context and keep their namespace unchanged.', retryable: true },
});

export class TestCaseProposalError extends Error {
  constructor(reasonCode, message) { super(message); this.name = 'TestCaseProposalError'; this.code = `SDLC_TEST_CASE_PROPOSAL_${reasonCode}`; this.reasonCode = reasonCode; }
}

export function validateTestCaseProposal(input, { namespace } = {}) {
  const proposal = normalizeProposal(input, namespace);
  return Object.freeze({ status: 'valid', authority: 'deterministic-validation-required', persisted: false, authoritative: false, finalized: false, executionEvidence: false, finalizationRequired: true, proposal, canonicalFingerprint: digest(proposal) });
}

/** Return schema-valid, non-authoritative feedback for an expected model-correctable rejection. */
export function testCaseProposalFeedback(error, { retryable = undefined } = {}) {
  const reasonCode = typeof error?.reasonCode === 'string' && PROPOSAL_FEEDBACK[error.reasonCode] ? error.reasonCode : 'INPUT_INVALID';
  const detail = PROPOSAL_FEEDBACK[reasonCode];
  return Object.freeze({
    status: 'rejected',
    authority: 'deterministic-validation-required',
    feedbackVersion: 1,
    errorCode: typeof error?.code === 'string' ? error.code : `SDLC_TEST_CASE_PROPOSAL_${reasonCode}`,
    reasonCode,
    message: detail.message,
    retryable: retryable ?? detail.retryable,
    correction: Object.freeze({ field: detail.field, requirement: detail.requirement, nextAction: detail.nextAction }),
  });
}

/** Validate one proposal while returning expected correction feedback instead of throwing. */
export function submitTestCaseProposal(input, { namespace } = {}) {
  try {
    return validateTestCaseProposal(input, { namespace });
  } catch (error) {
    if (!(error instanceof TestCaseProposalError)) throw error;
    return testCaseProposalFeedback(error);
  }
}

export function normalizeFinalizationInput(input, namespace) {
  if (!isObject(input) || !exact(input.testCaseRef, namespace) || !Array.isArray(input.sourceRefs) || input.sourceRefs.length === 0 || !isObject(input.authority) || !AUTHORITY.has(input.authority.kind) || !nonEmpty(input.authority.id) || !nonEmpty(input.sourceIdempotencyKey)) fail('FINALIZATION_INPUT_INVALID', 'Finalization requires an exact test-case, source refs, human/policy authority, and idempotency key.');
  const proposal = normalizeProposal(input.proposal, namespace);
  return { testCaseRef: exact(input.testCaseRef, namespace), sourceRefs: uniqueRefs(input.sourceRefs.map((value) => exact(value, namespace))), authority: { kind: input.authority.kind, id: input.authority.id.trim() }, sourceIdempotencyKey: input.sourceIdempotencyKey.trim(), proposal };
}

function normalizeProposal(input, namespace) {
  if (!isObject(input)) fail('INPUT_INVALID', 'Test-case proposal must be an object.');
  const allowed = new Set(['kind', 'title', 'targetScope', 'automation', 'steps', 'sourceRefs', 'verificationIntent', 'provenance']);
  if (Object.keys(input).some((key) => !allowed.has(key))) fail('UNKNOWN_FIELD', 'Test-case proposal contains an unsupported field.');
  if (!KINDS.has(input.kind)) fail('KIND_INVALID', 'Proposal kind is outside the approved test-case contract.');
  if (!nonEmpty(input.title) || !Array.isArray(input.steps) || input.steps.length === 0 || !Array.isArray(input.sourceRefs) || input.sourceRefs.length === 0) fail('SHAPE_INVALID', 'Proposal requires an approved kind, title, at least one step, exact source refs, and valid provenance.');
  if (input.automation !== undefined && !['manual', 'automated', 'hybrid'].includes(input.automation)) fail('AUTOMATION_INVALID', 'Automation must be manual, automated, or hybrid.');
  const steps = input.steps.map((value) => {
    if (!isObject(value) || !stepId(value.id) || !nonEmpty(value.action) || !nonEmpty(value.expected) || !Array.isArray(value.sourceRefs) || value.sourceRefs.length === 0) fail('STEP_INVALID', 'Every step requires a STEP-* ID, action, expected result, and exact source refs.');
    const verificationIntent = value.verificationIntent ?? input.verificationIntent;
    if (verificationIntent?.nonFunctional === true) for (const field of ['dataset', 'environment', 'operation', 'threshold', 'measurementMethod']) if (!nonEmpty(verificationIntent[field])) fail('NFR_INTENT_INVALID', `Non-functional step requires ${field}.`);
    return { id: value.id, action: value.action.trim(), expected: value.expected.trim(), sourceRefs: uniqueRefs(value.sourceRefs.map((ref) => exact(ref, namespace))), ...(verificationIntent ? { verificationIntent: structuredClone(verificationIntent) } : {}) };
  });
  const sourceRefs = uniqueRefs(input.sourceRefs.map((value) => exact(value, namespace)));
  const provenance = normalizeProvenance(input.provenance);
  return { kind: input.kind, title: input.title.trim(), ...(input.targetScope ? { targetScope: text(input.targetScope, 'TARGET_SCOPE_INVALID') } : {}), ...(input.automation ? { automation: input.automation } : {}), steps, sourceRefs, ...(input.verificationIntent ? { verificationIntent: structuredClone(input.verificationIntent) } : {}), provenance };
}

function normalizeProvenance(value) {
  if (!isObject(value) || !isObject(value.producer) || !['agent', 'service', 'system', 'human'].includes(value.producer.kind) || !nonEmpty(value.producer.id) || !nonEmpty(value.profileId) || !Number.isInteger(value.profileDeclarationVersion) || value.profileDeclarationVersion < 1 || !/^sha256:[0-9a-f]{64}$/u.test(value.contextDigest ?? '')) fail('PROVENANCE_INVALID', 'Proposal provenance requires producer, profile, declaration version, and sha256 context digest.');
  return { producer: { kind: value.producer.kind, id: value.producer.id.trim() }, profileId: value.profileId.trim(), profileDeclarationVersion: value.profileDeclarationVersion, contextDigest: value.contextDigest };
}

function exact(value, namespace) { if (!isObject(value) || !nonEmpty(value.namespace) || !nonEmpty(value.logicalId) || !nonEmpty(value.recordId) || !Number.isInteger(value.version) || value.version < 1) fail('EXACT_REF_INVALID', 'Every reference must be an exact immutable record version.'); if (namespace && value.namespace !== namespace) fail('NAMESPACE_MISMATCH', 'Every reference must use the selected namespace.'); return { namespace: value.namespace, logicalId: value.logicalId, recordId: value.recordId, version: value.version }; }
function uniqueRefs(refs) { return [...new Map(refs.map((value) => [key(value), value])).values()].sort((left, right) => key(left).localeCompare(key(right))); }
function stepId(value) { return typeof value === 'string' && /^STEP-[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value); }
function text(value, code) { if (!nonEmpty(value)) fail(code, 'Text must be non-empty.'); return value.trim(); }
function nonEmpty(value) { return typeof value === 'string' && value.trim().length > 0; }
function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function key(value) { return `${value.namespace}\u0000${value.logicalId}\u0000${value.recordId}\u0000${value.version}`; }
function digest(value) { return `sha256:${createHash('sha256').update(canonical(value)).digest('hex')}`; }
function canonical(value) { if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`; return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([name, child]) => `${JSON.stringify(name)}:${canonical(child)}`).join(',')}}`; }
function fail(code, message) { throw new TestCaseProposalError(code, message); }