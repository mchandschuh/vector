import { createHash } from 'node:crypto';

const CLASSIFICATIONS = ['unclassified', 'low-risk', 'privacy-sensitive', 'security-sensitive', 'high-impact', 'operationally-critical'];
const SIGNALS = ['explicit-low-risk', 'customer-financial-data', 'personal-data', 'authorization-required', 'high-impact-domain', 'security-sensitive', 'operationally-critical'];
const SIGNAL_SET = new Set(SIGNALS);
const CLASSIFICATION_SET = new Set(CLASSIFICATIONS);
const PRIORITY = ['high-impact-domain', 'customer-financial-data', 'personal-data', 'authorization-required', 'security-sensitive', 'operationally-critical', 'explicit-low-risk'];

export const riskClassificationInputSchema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'SDLC risk/domain classification input',
  description: 'Closed repo-less input for deterministic domain-risk classification; it records facts and provenance without accepting risk or selecting architecture.',
  type: 'object',
  additionalProperties: false,
  required: ['productRef', 'inputRefs', 'policy', 'provenance', 'signals'],
  properties: {
    productRef: { $ref: '#/$defs/exactRef', description: 'Exact immutable product version being classified.' },
    inputRefs: { type: 'array', minItems: 1, items: { $ref: '#/$defs/exactRef' }, description: 'Exact immutable input versions containing the classification facts.' },
    policy: { $ref: '#/$defs/policyRef', description: 'Versioned classification policy identity; this is provenance, not an approval decision.' },
    provenance: { $ref: '#/$defs/provenance', description: 'Attributed producer and bounded context used to produce this classification.' },
    signals: { type: 'array', uniqueItems: true, items: { type: 'string', enum: SIGNALS, description: 'Closed fact code supplied to the classification contract.' }, description: 'Explicit recognized risk/domain facts; an empty set remains unclassified.' },
  },
  $defs: {
    exactRef: {
      type: 'object', additionalProperties: false, required: ['namespace', 'logicalId', 'recordId', 'version'],
      description: 'Exact immutable Vector record-version reference.',
      properties: {
        namespace: { type: 'string', minLength: 1, description: 'Namespace containing the exact referenced version.' },
        logicalId: { type: 'string', minLength: 1, description: 'Stable logical identity of the referenced record.' },
        recordId: { type: 'string', minLength: 1, description: 'Immutable physical identity of the referenced version.' },
        version: { type: 'integer', minimum: 1, description: 'Positive immutable version number.' },
      },
    },
    policyRef: {
      type: 'object', additionalProperties: false, required: ['id', 'version', 'digest'],
      description: 'Exact classification policy identity and content digest.',
      properties: {
        id: { type: 'string', minLength: 1, description: 'Stable classification policy identity.' },
        version: { type: 'string', minLength: 1, description: 'Exact version of the classification policy.' },
        digest: { type: 'string', pattern: '^sha256:[0-9a-f]{64}$', description: 'Canonical SHA-256 digest of the classification policy content.', examples: [`sha256:${'a'.repeat(64)}`] },
      },
    },
    provenance: {
      type: 'object', additionalProperties: false, required: ['producer', 'policyVersion', 'contextDigest'],
      description: 'Bounded producer and context provenance for a classification result.',
      properties: {
        producer: { type: 'string', minLength: 1, description: 'Deterministic producer identity; this is not human risk acceptance.' },
        policyVersion: { type: 'string', minLength: 1, description: 'Policy version used by the producer and required to match policy.version.' },
        contextDigest: { type: 'string', pattern: '^sha256:[0-9a-f]{64}$', description: 'Digest of bounded source context supplied to the producer.', examples: [`sha256:${'b'.repeat(64)}`] },
      },
    },
  },
  examples: [{ productRef: { namespace: 'team', logicalId: 'feature.portal', recordId: 'feature-v1', version: 1 }, inputRefs: [{ namespace: 'team', logicalId: 'intention.portal', recordId: 'intention-v1', version: 1 }], policy: { id: 'phase09-risk-classification', version: '1.0.0', digest: `sha256:${'c'.repeat(64)}` }, provenance: { producer: 'sdlc.risk-classifier', policyVersion: '1.0.0', contextDigest: `sha256:${'d'.repeat(64)}` }, signals: ['customer-financial-data'] }],
  'x-negativeExamples': [
    { name: 'unknown-signal', data: { signals: ['not-a-risk-signal'] }, reason: 'The closed signal vocabulary rejects unrecognized facts.' },
    { name: 'approval-like-field', data: { approved: true }, reason: 'The contract does not accept risk or architecture approval authority.' },
    { name: 'invalid-policy-digest', data: { policy: { id: 'policy', version: '1.0.0', digest: 'sha256:bad' } }, reason: 'Policy provenance requires a full SHA-256 digest.' },
  ],
};

export class RiskClassificationContractError extends Error {
  constructor(reasonCode, message) { super(message); this.name = 'RiskClassificationContractError'; this.code = `SDLC_RISK_CLASSIFICATION_${reasonCode}`; this.reasonCode = reasonCode; }
}

export function classifyRiskSignals(input, { namespace } = {}) {
  const normalized = normalizeInput(input, namespace);
  const classification = deriveClassification(normalized.signals);
  const requiresHumanOrPolicyGate = classification !== 'low-risk';
  return Object.freeze({
    status: 'classified', persistent: false, authoritative: false,
    classification, classifications: Object.freeze([classification]),
    signals: Object.freeze(normalized.signals),
    reasonCodes: Object.freeze(reasonCodes(normalized.signals, classification)),
    requiresHumanOrPolicyGate,
    productRef: Object.freeze(normalized.productRef), inputRefs: Object.freeze(normalized.inputRefs),
    policy: Object.freeze(normalized.policy), provenance: Object.freeze(normalized.provenance),
    inputDigest: digest({ productRef: normalized.productRef, inputRefs: normalized.inputRefs, policy: normalized.policy, provenance: normalized.provenance, signals: normalized.signals }),
    authorityBoundary: 'classification-only; P9-21 owns policy disposition and later authority owns acceptance',
  });
}

function normalizeInput(input, namespace) {
  if (!isObject(input)) fail('INPUT_INVALID', 'Risk classification input must be an object.');
  const allowed = new Set(['productRef', 'inputRefs', 'policy', 'provenance', 'signals']);
  if (Object.keys(input).some((key) => !allowed.has(key))) fail('UNKNOWN_FIELD', 'Risk classification input contains an unsupported or authority-like field.');
  const productRef = exactRef(input.productRef, namespace, 'productRef');
  if (!Array.isArray(input.inputRefs) || input.inputRefs.length === 0) fail('INPUT_REFS_INVALID', 'Risk classification requires at least one exact input reference.');
  const inputRefs = input.inputRefs.map((ref) => exactRef(ref, namespace, 'inputRefs')).sort(compareRefs);
  const policy = policyRef(input.policy);
  const provenance = normalizeProvenance(input.provenance, policy.version);
  if (!Array.isArray(input.signals) || input.signals.some((signal) => !SIGNAL_SET.has(signal))) fail('SIGNALS_INVALID', 'Risk classification signals must use the closed vocabulary.');
  const signals = [...new Set(input.signals)].sort((left, right) => SIGNALS.indexOf(left) - SIGNALS.indexOf(right));
  return { productRef, inputRefs, policy, provenance, signals };
}

function exactRef(value, namespace, field) {
  if (!isObject(value) || !nonEmpty(value.namespace) || !nonEmpty(value.logicalId) || !nonEmpty(value.recordId) || !Number.isInteger(value.version) || value.version < 1) fail(`${field.toUpperCase()}_INVALID`, `${field} requires an exact immutable reference.`);
  if (namespace && value.namespace !== namespace) fail('NAMESPACE_MISMATCH', `${field} must remain in the selected namespace.`);
  return { namespace: value.namespace.trim(), logicalId: value.logicalId.trim(), recordId: value.recordId.trim(), version: value.version };
}

function policyRef(value) { if (!isObject(value) || !nonEmpty(value.id) || !nonEmpty(value.version) || !/^sha256:[0-9a-f]{64}$/u.test(value.digest ?? '')) fail('POLICY_INVALID', 'Classification policy requires id, version, and a full SHA-256 digest.'); return { id: value.id.trim(), version: value.version.trim(), digest: value.digest }; }
function normalizeProvenance(value, policyVersion) { if (!isObject(value) || !nonEmpty(value.producer) || value.policyVersion !== policyVersion || !/^sha256:[0-9a-f]{64}$/u.test(value.contextDigest ?? '')) fail('PROVENANCE_INVALID', 'Classification provenance requires producer, matching policyVersion, and a full context digest.'); return { producer: value.producer.trim(), policyVersion: value.policyVersion, contextDigest: value.contextDigest }; }
function deriveClassification(signals) { const signal = PRIORITY.find((candidate) => signals.includes(candidate)); if (signal === 'high-impact-domain') return 'high-impact'; if (signal === 'customer-financial-data' || signal === 'personal-data') return 'privacy-sensitive'; if (signal === 'authorization-required' || signal === 'security-sensitive') return 'security-sensitive'; if (signal === 'operationally-critical') return 'operationally-critical'; if (signal === 'explicit-low-risk') return 'low-risk'; return 'unclassified'; }
function reasonCodes(signals, classification) { const reasons = signals.map((signal) => `SIGNAL_${signal.toUpperCase().replaceAll('-', '_')}`); if (classification === 'unclassified') reasons.push('NO_RECOGNIZED_RISK_SIGNAL'); return [...new Set(reasons)].sort(); }
function compareRefs(left, right) { return `${left.namespace}\u0000${left.logicalId}\u0000${left.recordId}\u0000${left.version}`.localeCompare(`${right.namespace}\u0000${right.logicalId}\u0000${right.recordId}\u0000${right.version}`); }
function digest(value) { return `sha256:${createHash('sha256').update(canonicalJson(value), 'utf8').digest('hex')}`; }
function canonicalJson(value) { if (value === null || typeof value === 'boolean' || typeof value === 'string' || typeof value === 'number') return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`; return `{${Object.entries(value).filter(([, child]) => child !== undefined).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => `${JSON.stringify(key)}:${canonicalJson(child)}`).join(',')}}`; }
function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function nonEmpty(value) { return typeof value === 'string' && value.trim().length > 0; }
function fail(reasonCode, message) { throw new RiskClassificationContractError(reasonCode, message); }

export { CLASSIFICATIONS, SIGNALS, CLASSIFICATION_SET };