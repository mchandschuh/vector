import { createHash } from 'node:crypto';

const REQUIREMENT_KINDS = new Set(['functional', 'non-functional', 'constraint', 'interface', 'security', 'compliance', 'other']);
const CRITERION_ID = /^AC-[A-Za-z0-9][A-Za-z0-9._-]*$/u;

export class RequirementProposalError extends Error {
  constructor(reasonCode, message) {
    super(message);
    this.name = 'RequirementProposalError';
    this.code = `SDLC_REQUIREMENT_PROPOSAL_${reasonCode}`;
    this.reasonCode = reasonCode;
  }
}

export function validateRequirementProposal(input, { namespace } = {}) {
  const normalized = normalize(input, namespace);
  const fingerprint = `sha256:${sha256(canonicalJson(normalized))}`;
  return Object.freeze({
    status: 'valid',
    persisted: false,
    authoritative: false,
    finalized: false,
    ready: false,
    finalizationRequired: true,
    readinessEligible: false,
    proposal: Object.freeze(normalized),
    canonicalFingerprint: fingerprint,
  });
}

function normalize(input, namespace) {
  if (!isObject(input)) fail('INPUT_INVALID', 'Requirement proposal input must be an object.');
  const allowed = new Set(['kind', 'title', 'summary', 'description', 'acceptanceCriteria', 'invariants', 'sourceRefs', 'assumptionRefs', 'issueRefs', 'provenance', 'extensions']);
  if (Object.keys(input).some((key) => !allowed.has(key))) fail('UNKNOWN_FIELD', 'Requirement proposal contains an unsupported field.');
  if (!nonEmpty(input.title)) fail('TITLE_REQUIRED', 'Proposal title must be non-empty.');
  if (!REQUIREMENT_KINDS.has(input.kind)) fail('KIND_INVALID', 'Proposal kind must use an existing approved requirement kind.');
  if (!Array.isArray(input.acceptanceCriteria) || input.acceptanceCriteria.length === 0) fail('CRITERIA_REQUIRED', 'Proposal requires at least one addressable acceptance criterion.');
  if (input.invariants !== undefined && (!Array.isArray(input.invariants) || input.invariants.some((entry) => !isObject(entry) || !nonEmpty(entry.id) || !nonEmpty(entry.statement)))) fail('INVARIANTS_INVALID', 'Every invariant requires an id and statement.');
  const criteria = input.acceptanceCriteria.map((entry) => {
    if (!isObject(entry) || !CRITERION_ID.test(entry.id ?? '') || !nonEmpty(entry.statement)) fail('CRITERION_INVALID', 'Every criterion requires an existing AC-* identity and non-empty statement.');
    if (entry.status !== undefined && !['draft', 'verified', 'failed', 'waived'].includes(entry.status)) fail('CRITERION_STATUS_INVALID', 'Criterion status must use the existing requirement criterion vocabulary.');
    return { id: entry.id, statement: entry.statement.trim(), ...(entry.status ? { status: entry.status } : {}) };
  });
  if (new Set(criteria.map((entry) => entry.id)).size !== criteria.length) fail('CRITERION_DUPLICATE', 'Acceptance criterion identities must be unique within the proposal.');
  const sourceRefs = refs(input.sourceRefs, namespace, 'sourceRefs', true);
  const assumptionRefs = refs(input.assumptionRefs, namespace, 'assumptionRefs', false);
  const issueRefs = refs(input.issueRefs, namespace, 'issueRefs', false);
  const producer = actor(input.provenance?.producer, 'provenance.producer');
  if (!isObject(input.provenance) || !nonEmpty(input.provenance.profileId) || !Number.isInteger(input.provenance.profileDeclarationVersion) || input.provenance.profileDeclarationVersion < 1 || !nonEmpty(input.provenance.contextDigest) || !producer) fail('PROVENANCE_INVALID', 'Proposal provenance requires a producer, profile identity/version, and context digest.');
  if (!/^sha256:[0-9a-f]{64}$/u.test(input.provenance.contextDigest)) fail('CONTEXT_DIGEST_INVALID', 'Provenance contextDigest must be a sha256 digest.');
  if (producer.kind === 'human') fail('AUTHORITY_INVALID', 'Human authority cannot be implied by proposal provenance; finalization owns human authority.');
  if (input.extensions !== undefined && (!isObject(input.extensions) || Object.keys(input.extensions).some((key) => !/^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/u.test(key) || !isObject(input.extensions[key]))) ) fail('EXTENSIONS_INVALID', 'Extensions must be namespaced objects with stable namespace keys.');
  return {
    kind: input.kind,
    title: input.title.trim(),
    ...(input.summary !== undefined ? { summary: text(input.summary, 'SUMMARY_INVALID') } : {}),
    ...(input.description !== undefined ? { description: text(input.description, 'DESCRIPTION_INVALID') } : {}),
    acceptanceCriteria: criteria.sort((left, right) => left.id.localeCompare(right.id)),
    ...(input.invariants ? { invariants: input.invariants.map((entry) => ({ id: entry.id, statement: entry.statement.trim() })).sort((left, right) => left.id.localeCompare(right.id)) } : {}),
    sourceRefs,
    ...(assumptionRefs.length ? { assumptionRefs } : {}),
    ...(issueRefs.length ? { issueRefs } : {}),
    provenance: {
      producer,
      profileId: input.provenance.profileId.trim(),
      profileDeclarationVersion: input.provenance.profileDeclarationVersion,
      contextDigest: input.provenance.contextDigest,
    },
    ...(input.extensions ? { extensions: sortObject(input.extensions) } : {}),
  };
}

function refs(value, namespace, field, required) {
  if (value === undefined && !required) return [];
  if (!Array.isArray(value) || (required && value.length === 0)) fail(`${field.toUpperCase()}_INVALID`, `${field} must contain ${required ? 'at least one ' : ''}exact immutable reference.`);
  const result = value.map((ref) => {
    if (!isObject(ref) || !nonEmpty(ref.namespace) || !nonEmpty(ref.logicalId) || !nonEmpty(ref.recordId) || !Number.isInteger(ref.version) || ref.version < 1) fail(`${field.toUpperCase()}_INVALID`, `${field} contains an invalid exact reference.`);
    if (namespace && ref.namespace !== namespace) fail('NAMESPACE_MISMATCH', `${field} must remain in the selected namespace.`);
    return { namespace: ref.namespace.trim(), logicalId: ref.logicalId.trim(), recordId: ref.recordId.trim(), version: ref.version };
  });
  return result.sort((left, right) => `${left.namespace}\u0000${left.logicalId}\u0000${left.recordId}\u0000${left.version}`.localeCompare(`${right.namespace}\u0000${right.logicalId}\u0000${right.recordId}\u0000${right.version}`));
}

function actor(value, field) {
  if (!isObject(value) || !['agent', 'service', 'system'].includes(value.kind) || !nonEmpty(value.id)) fail('PROVENANCE_INVALID', `${field} must be an attributed non-human producer.`);
  return { kind: value.kind, id: value.id.trim() };
}
function text(value, reasonCode) { if (!nonEmpty(value)) fail(reasonCode, 'Text fields must be non-empty when supplied.'); return value.trim(); }
function fail(reasonCode, message) { throw new RequirementProposalError(reasonCode, message); }
function nonEmpty(value) { return typeof value === 'string' && value.trim().length > 0; }
function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function sortObject(value) { return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, child])); }
function sha256(value) { return createHash('sha256').update(value, 'utf8').digest('hex'); }
function canonicalJson(value) { if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value); if (typeof value === 'number') return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`; return `{${Object.entries(value).filter(([, child]) => child !== undefined).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => `${JSON.stringify(key)}:${canonicalJson(child)}`).join(',')}}`; }