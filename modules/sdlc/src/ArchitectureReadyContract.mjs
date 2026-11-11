import { createHash } from 'node:crypto';

const DIGEST_PATTERN = '^sha256:[0-9a-f]{64}$';
const DIGEST = new RegExp(DIGEST_PATTERN, 'u');
const POLICY_BODY = Object.freeze({
  id: 'phase09-architecture-readiness',
  version: '1.0.0',
  requirementsPolicy: 'phase09-requirements-ready@1.0.0',
  requirementsEvaluator: 'sdlc.requirements-ready@1.0.0',
  riskDispositions: Object.freeze({ lowRisk: 'continue', unclassified: 'remain-unclassified', policySensitive: 'require-human-review', highImpact: 'require-human-review' }),
  authority: 'read-only product architecture readiness; no risk acceptance or downstream authority',
});
const EVALUATOR_BODY = 'sdlc.architecture-ready@1.0.0: exact current product records and governed edges; recompute P9-22; verify P9-55/57/58 provenance; deterministic immutable read-only receipt';
const REQUIREMENTS_POLICY_BODY = Object.freeze({ id: 'phase09-requirements-ready', version: '1.0.0', rule: 'current product, approved requirements and criteria, exact planning issues, P9-21 continue only' });
const REQUIREMENTS_EVALUATOR_BODY = 'sdlc.requirements-ready@1.0.0: evaluateRequirementsReady closed exact input; canonical digest and deterministic blockers/warnings';

export const architectureReadyPolicy = Object.freeze({ id: POLICY_BODY.id, version: POLICY_BODY.version, digest: digest(POLICY_BODY) });
export const architectureReadyEvaluator = Object.freeze({ id: 'sdlc.architecture-ready', version: '1.0.0', digest: digest(EVALUATOR_BODY) });
export const requirementsReadyPolicyIdentity = Object.freeze({ id: REQUIREMENTS_POLICY_BODY.id, version: REQUIREMENTS_POLICY_BODY.version, digest: digest(REQUIREMENTS_POLICY_BODY) });
export const requirementsReadyEvaluatorIdentity = Object.freeze({ id: 'sdlc.requirements-ready', version: '1.0.0', digest: digest(REQUIREMENTS_EVALUATOR_BODY) });

const exactRefSchema = {
  type: 'object', additionalProperties: false, description: 'Exact immutable Vector record-version reference.',
  required: ['namespace', 'logicalId', 'recordId', 'version'],
  properties: {
    namespace: { type: 'string', minLength: 1, description: 'Namespace containing the exact product version.' },
    logicalId: { type: 'string', minLength: 1, description: 'Stable logical identity of the product record.' },
    recordId: { type: 'string', minLength: 1, description: 'Immutable physical identity of the exact product version.' },
    version: { type: 'integer', minimum: 1, description: 'Positive version number of the exact product record.' },
  },
};

export const architectureReadyInputSchema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'SDLC product-level architecture readiness input',
  description: 'Closed read-only request naming the exact product version. Requirements, issues, risk, drivers, selected decisions, spike outcomes, policy and evaluator identity are derived and checked by the service, never supplied as readiness claims.',
  type: 'object', additionalProperties: false,
  required: ['productRef'],
  properties: {
    productRef: { ...exactRefSchema, description: 'Exact current product version whose architecture inputs are evaluated.' },
  },
  examples: [{ productRef: { namespace: 'team', logicalId: 'feature.portal', recordId: 'feature.portal-v1', version: 1 } }],
  'x-negativeExamples': [
    { name: 'caller-readiness-claim', data: { productRef: { namespace: 'team', logicalId: 'feature.portal', recordId: 'feature.portal-v1', version: 1 }, ready: true }, reason: 'Root additionalProperties=false rejects caller-supplied readiness authority.' },
    { name: 'repository-binding', data: { productRef: { namespace: 'team', logicalId: 'feature.portal', recordId: 'feature.portal-v1', version: 1 }, repository: { logicalId: 'repository' } }, reason: 'Root additionalProperties=false rejects repository/Workflow scope.' },
    { name: 'missing-version', data: { productRef: { namespace: 'team', logicalId: 'feature.portal', recordId: 'feature.portal-v1' } }, reason: 'Exact product refs require a positive immutable version.' },
  ],
};

export class ArchitectureReadyContractError extends Error {
  constructor(reasonCode, message) { super(message); this.name = 'ArchitectureReadyContractError'; this.code = `SDLC_ARCHITECTURE_READY_${reasonCode}`; this.reasonCode = reasonCode; }
}

export function normalizeArchitectureReadyInput(input) {
  if (!isObject(input) || Object.keys(input).some((key) => key !== 'productRef')) fail('INPUT_INVALID', 'Architecture-readiness input must contain only the exact productRef.');
  return { productRef: exactRef(input.productRef, 'productRef') };
}

export function validateArchitectureReadyIdentity(value, field) {
  if (!isObject(value) || !nonEmpty(value.id) || !nonEmpty(value.version) || !DIGEST.test(value.digest ?? '')) fail('IDENTITY_INVALID', `${field} requires an exact versioned identity and full SHA-256 digest.`);
  return { id: value.id.trim(), version: value.version.trim(), digest: value.digest };
}

export function exactArchitectureRef(value, field) { return exactRef(value, field); }
export function sameArchitectureRef(left, right) { return Boolean(left && right) && refKey(left) === refKey(right); }
export function architectureRefKey(value) { return refKey(value); }
export function sortedUniqueRefs(values) { return [...new Map(values.map((value) => [refKey(value), value])).values()].sort((left, right) => refKey(left).localeCompare(refKey(right))); }
export function canonicalArchitectureDigest(value) { return digest(value); }

function exactRef(value, field) {
  if (!isObject(value) || !nonEmpty(value.namespace) || !nonEmpty(value.logicalId) || !nonEmpty(value.recordId) || !Number.isInteger(value.version) || value.version < 1) fail('REFERENCE_INVALID', `${field} requires namespace, logicalId, recordId, and a positive version.`);
  return { namespace: value.namespace.trim(), logicalId: value.logicalId.trim(), recordId: value.recordId.trim(), version: value.version };
}
function refKey(value) { return `${value.namespace}\u0000${value.logicalId}\u0000${value.recordId}\u0000${value.version}`; }
function digest(value) { return `sha256:${createHash('sha256').update(canonical(value), 'utf8').digest('hex')}`; }
function canonical(value) {
  if (value === undefined) return '"<undefined>"';
  if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  return `{${Object.entries(value).filter(([, child]) => child !== undefined).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => `${JSON.stringify(key)}:${canonical(child)}`).join(',')}}`;
}
function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function nonEmpty(value) { return typeof value === 'string' && value.trim().length > 0; }
function fail(reasonCode, message) { throw new ArchitectureReadyContractError(reasonCode, message); }