import { createHash } from 'node:crypto';

const KINDS = new Set(['assumption', 'ambiguity', 'contradiction']);
const STATES = new Set(['active', 'review-required', 'expired', 'resolved']);
const MATERIALITY = new Set(['non-blocking', 'blocking']);

export class PlanningIssueRepresentationError extends Error {
  constructor(reasonCode, message) { super(message); this.name = 'PlanningIssueRepresentationError'; this.code = `SDLC_PLANNING_ISSUE_REPRESENTATION_${reasonCode}`; this.reasonCode = reasonCode; }
}

export function validatePlanningIssueRepresentation(input, { namespace } = {}) {
  const normalized = normalize(input, namespace);
  return Object.freeze({ status: 'valid', persisted: false, lifecycleAuthority: 'p9-19', relationshipPlan: Object.freeze([]), representation: Object.freeze(normalized), digest: `sha256:${sha256(canonicalJson(normalized))}` });
}

function normalize(input, namespace) {
  if (!isObject(input)) fail('INPUT_INVALID', 'Planning-issue representation input must be an object.');
  const allowed = new Set(['kind', 'state', 'materiality', 'statement', 'product', 'owner', 'sourceRefs', 'affectedRefs', 'affectedGates', 'provenance', 'assumption', 'ambiguity', 'contradiction', 'extensions']);
  if (Object.keys(input).some((key) => !allowed.has(key))) fail('UNKNOWN_FIELD', 'Planning-issue representation contains an unsupported field.');
  if (!KINDS.has(input.kind)) fail('KIND_INVALID', 'Planning-issue kind must be assumption, ambiguity, or contradiction.');
  if (!STATES.has(input.state)) fail('STATE_INVALID', 'Planning-issue state uses the existing bounded lifecycle vocabulary.');
  if (!MATERIALITY.has(input.materiality)) fail('MATERIALITY_INVALID', 'Planning-issue materiality must be blocking or non-blocking.');
  if (!nonEmpty(input.statement)) fail('STATEMENT_INVALID', 'Planning-issue statement must be non-empty.');
  const product = exact(input.product, namespace, 'product');
  const sourceRefs = refs(input.sourceRefs, namespace, 'sourceRefs', true);
  const affectedRefs = refs(input.affectedRefs, namespace, 'affectedRefs', true);
  const affectedGates = strings(input.affectedGates, 'affectedGates');
  const owner = actor(input.owner, 'owner');
  const provenance = normalizeProvenance(input.provenance);
  const details = input.kind === 'assumption' ? assumption(input.assumption) : input.kind === 'ambiguity' ? ambiguity(input.ambiguity) : contradiction(input.contradiction);
  return { kind: input.kind, state: input.state, materiality: input.materiality, statement: input.statement.trim(), product, owner, sourceRefs, affectedRefs, affectedGates, provenance, [input.kind]: details, ...(input.extensions ? { extensions: input.extensions } : {}) };
}
function assumption(value) { if (!isObject(value) || value.origin !== 'policy-default' || !nonEmpty(value.defaultId) || !value.policy || !nonEmpty(value.policy.id) || !nonEmpty(value.policy.version)) fail('ASSUMPTION_INVALID', 'Assumptions require B0010 policy-default origin, identity, and policy provenance.'); return { origin: 'policy-default', defaultId: value.defaultId.trim(), policy: { id: value.policy.id.trim(), version: value.policy.version.trim() } }; }
function ambiguity(value) { if (!isObject(value) || !nonEmpty(value.question) || !nonEmpty(value.rationale)) fail('AMBIGUITY_INVALID', 'Ambiguities require a bounded question and rationale.'); return { question: value.question.trim(), rationale: value.rationale.trim() }; }
function contradiction(value) { if (!isObject(value) || !Array.isArray(value.claims) || value.claims.length < 2 || value.claims.some((claim) => !nonEmpty(claim))) fail('CONTRADICTION_INVALID', 'Contradictions require at least two non-empty competing claims.'); return { claims: [...new Set(value.claims.map((claim) => claim.trim()))].sort(), resolutionRequired: value.resolutionRequired !== false }; }
function refs(value, namespace, field, required) { if (!Array.isArray(value) || (required && value.length === 0)) fail(`${field.toUpperCase()}_INVALID`, `${field} requires exact immutable refs.`); return value.map((item) => exact(item, namespace, field)).sort(compare); }
function exact(value, namespace, field) { if (!isObject(value) || !nonEmpty(value.namespace) || !nonEmpty(value.logicalId) || !nonEmpty(value.recordId) || !Number.isInteger(value.version) || value.version < 1) fail(`${field.toUpperCase()}_INVALID`, `${field} contains an invalid exact ref.`); if (namespace && value.namespace !== namespace) fail('NAMESPACE_MISMATCH', `${field} must remain in the selected namespace.`); return { namespace: value.namespace.trim(), logicalId: value.logicalId.trim(), recordId: value.recordId.trim(), version: value.version }; }
function strings(value, field) { if (!Array.isArray(value) || value.some((item) => !nonEmpty(item))) fail(`${field.toUpperCase()}_INVALID`, `${field} must contain non-empty strings.`); return [...new Set(value.map((item) => item.trim()))].sort(); }
function actor(value, field) { if (!isObject(value) || !nonEmpty(value.kind) || !nonEmpty(value.id)) fail(`${field.toUpperCase()}_INVALID`, `${field} requires an attributed actor.`); return { kind: value.kind, id: value.id.trim() }; }
function normalizeProvenance(value) { if (!isObject(value) || !nonEmpty(value.producer) || !nonEmpty(value.policyVersion) || !/^sha256:[0-9a-f]{64}$/u.test(value.contextDigest ?? '')) fail('PROVENANCE_INVALID', 'Planning-issue provenance requires producer, policyVersion, and contextDigest.'); return { producer: value.producer.trim(), policyVersion: value.policyVersion.trim(), contextDigest: value.contextDigest }; }
function compare(left, right) { return `${left.namespace}\u0000${left.logicalId}\u0000${left.recordId}\u0000${left.version}`.localeCompare(`${right.namespace}\u0000${right.logicalId}\u0000${right.recordId}\u0000${right.version}`); }
function fail(reasonCode, message) { throw new PlanningIssueRepresentationError(reasonCode, message); }
function nonEmpty(value) { return typeof value === 'string' && value.trim().length > 0; }
function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function sha256(value) { return createHash('sha256').update(value, 'utf8').digest('hex'); }
function canonicalJson(value) { if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value); if (typeof value === 'number') return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`; return `{${Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => `${JSON.stringify(key)}:${canonicalJson(child)}`).join(',')}}`; }