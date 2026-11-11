import { createHash } from 'node:crypto';

const CLASSIFICATIONS = ['unclassified', 'low-risk', 'privacy-sensitive', 'security-sensitive', 'high-impact', 'operationally-critical'];
const DISPOSITIONS = ['continue', 'require-human-review', 'remain-unclassified', 'reject-unauthorized-transition'];
const POLICY_DISPOSITIONS = ['continue', 'require-human-review', 'remain-unclassified'];
const AUTHORITY_KINDS = ['human', 'policy'];
const DIGEST_PATTERN = /^sha256:[0-9a-f]{64}$/u;
const GATED_CLASSIFICATIONS = new Set(['privacy-sensitive', 'security-sensitive', 'high-impact', 'operationally-critical']);

export const riskPolicyEvaluationInputSchema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'SDLC deterministic risk-policy evaluation input',
  description: 'Closed exact-input contract for evaluating a P9-20 risk classification against an adopted policy without persistence, approval, or execution authority.',
  type: 'object',
  additionalProperties: false,
  required: ['classification', 'policy'],
  properties: {
    classification: { $ref: '#/$defs/classification', description: 'Exact non-authoritative P9-20 classification being evaluated.' },
    policy: { $ref: '#/$defs/policy', description: 'Exact adopted policy and deterministic disposition rules used for this evaluation.' },
    requestedDisposition: { type: 'string', enum: DISPOSITIONS, description: 'Optional caller-requested transition; conflicting or unauthorized requests are rejected rather than accepted as approval.', examples: ['require-human-review'] },
    requestedAuthority: { $ref: '#/$defs/authority', description: 'Optional authority-shaped caller metadata; it identifies a requested route but never supplies human acceptance.' },
  },
  $defs: {
    exactRef: {
      type: 'object', additionalProperties: false, required: ['namespace', 'logicalId', 'recordId', 'version'],
      description: 'Exact immutable Vector record-version reference carried into the evaluation dependency.',
      properties: {
        namespace: { type: 'string', minLength: 1, description: 'Namespace containing the exact referenced version.' },
        logicalId: { type: 'string', minLength: 1, description: 'Stable logical identity of the referenced record.' },
        recordId: { type: 'string', minLength: 1, description: 'Immutable physical identity of the referenced version.' },
        version: { type: 'integer', minimum: 1, description: 'Positive immutable version number.' },
      },
    },
    authority: {
      type: 'object', additionalProperties: false, required: ['kind', 'id'],
      description: 'Named human or policy authority route; this metadata is not an acceptance or approval assertion.',
      properties: {
        kind: { type: 'string', enum: AUTHORITY_KINDS, description: 'Authority category that owns the gated decision.' },
        id: { type: 'string', minLength: 1, description: 'Stable identifier of the authority route.' },
      },
    },
    classification: {
      type: 'object', additionalProperties: false,
      required: ['status', 'classification', 'productRef', 'inputRefs', 'policy', 'provenance', 'inputDigest', 'requiresHumanOrPolicyGate', 'authoritative', 'persistent'],
      description: 'Closed subset of the P9-20 result required to prove exact dependency and authority boundaries.',
      properties: {
        status: { type: 'string', enum: ['classified'], description: 'P9-20 result status; only completed classification results may be evaluated.' },
        classification: { type: 'string', enum: CLASSIFICATIONS, description: 'Closed P9-20 risk/domain state being evaluated.' },
        productRef: { $ref: '#/$defs/exactRef', description: 'Exact product version classified by P9-20.' },
        inputRefs: { type: 'array', minItems: 1, items: { $ref: '#/$defs/exactRef' }, description: 'Exact source versions used by P9-20 and carried into this dependency.' },
        policy: { $ref: '#/$defs/policyIdentity', description: 'Exact classification-policy identity cited by P9-20.' },
        provenance: { type: 'object', additionalProperties: false, required: ['producer', 'policyVersion', 'contextDigest'], description: 'Bounded P9-20 producer provenance required for exact evaluation input.', properties: { producer: { type: 'string', minLength: 1, description: 'Producer identity for the classification result.' }, policyVersion: { type: 'string', minLength: 1, description: 'Classification policy version used by the producer.' }, contextDigest: { type: 'string', pattern: '^sha256:[0-9a-f]{64}$', description: 'Digest of the bounded classification context.', examples: [`sha256:${'b'.repeat(64)}`] } } },
        inputDigest: { type: 'string', pattern: '^sha256:[0-9a-f]{64}$', description: 'P9-20 canonical digest; a changed exact classification input produces a changed dependency digest.', examples: [`sha256:${'c'.repeat(64)}`] },
        requiresHumanOrPolicyGate: { type: 'boolean', description: 'P9-20 gate signal; true means evaluation cannot silently use a low-risk path.' },
        authoritative: { const: false, description: 'P9-20 classification is informational and cannot authorize risk acceptance.' },
        persistent: { const: false, description: 'P9-20 classification is repo-less and non-persistent.' },
      },
    },
    policyIdentity: {
      type: 'object', additionalProperties: false, required: ['id', 'version', 'digest'],
      description: 'Exact adopted policy identity and content digest.',
      properties: {
        id: { type: 'string', minLength: 1, description: 'Stable adopted policy identity.' },
        version: { type: 'string', minLength: 1, description: 'Exact adopted policy version.' },
        digest: { type: 'string', pattern: '^sha256:[0-9a-f]{64}$', description: 'Canonical SHA-256 digest of the adopted policy content.', examples: [`sha256:${'a'.repeat(64)}`] },
      },
    },
    policy: {
      type: 'object', additionalProperties: false, required: ['id', 'version', 'digest', 'dispositions', 'humanAuthority'],
      description: 'Closed adopted policy rules that map classification states to bounded evaluation dispositions.',
      properties: {
        id: { type: 'string', minLength: 1, description: 'Stable adopted policy identity.' },
        version: { type: 'string', minLength: 1, description: 'Exact adopted policy version.' },
        digest: { type: 'string', pattern: '^sha256:[0-9a-f]{64}$', description: 'Canonical SHA-256 digest of the adopted policy content.', examples: [`sha256:${'d'.repeat(64)}`] },
        dispositions: { type: 'object', additionalProperties: false, required: ['lowRisk', 'unclassified', 'policySensitive', 'highImpact'], description: 'Explicit policy mapping; absence is invalid rather than an implicit low-risk default.', properties: { lowRisk: { type: 'string', enum: POLICY_DISPOSITIONS, description: 'Disposition for an explicit low-risk classification; policy must not silently broaden it.' }, unclassified: { type: 'string', enum: ['remain-unclassified'], description: 'Fail-closed disposition for an unclassified result.' }, policySensitive: { type: 'string', enum: ['require-human-review'], description: 'Disposition for privacy/security-sensitive classifications.' }, highImpact: { type: 'string', enum: ['require-human-review'], description: 'Disposition for high-impact and operationally critical classifications.' } } },
        humanAuthority: { $ref: '#/$defs/authority', description: 'Named authority route required before a gated transition can be considered by a later human-owned process.' },
      },
    },
  },
  examples: [{ classification: { status: 'classified', classification: 'privacy-sensitive', productRef: { namespace: 'team', logicalId: 'feature.portal', recordId: 'feature-v1', version: 1 }, inputRefs: [{ namespace: 'team', logicalId: 'intention.portal', recordId: 'intention-v1', version: 1 }], policy: { id: 'phase09-risk-classification', version: '1.0.0', digest: `sha256:${'e'.repeat(64)}` }, provenance: { producer: 'sdlc.risk-classifier', policyVersion: '1.0.0', contextDigest: `sha256:${'f'.repeat(64)}` }, inputDigest: `sha256:${'1'.repeat(64)}`, requiresHumanOrPolicyGate: true, authoritative: false, persistent: false }, policy: { id: 'phase09-risk-policy', version: '1.0.0', digest: `sha256:${'2'.repeat(64)}`, dispositions: { lowRisk: 'continue', unclassified: 'remain-unclassified', policySensitive: 'require-human-review', highImpact: 'require-human-review' }, humanAuthority: { kind: 'human', id: 'risk-owner' } }, requestedDisposition: 'require-human-review' }],
  'x-negativeExamples': [
    { name: 'approval-like-classification', data: { classification: { authoritative: true } }, reason: 'The closed classification contract rejects authoritative=true.' },
    { name: 'unclassified-low-risk-policy', data: { policy: { dispositions: { lowRisk: 'continue', unclassified: 'continue' } } }, reason: 'The unclassified policy branch is restricted to remain-unclassified.' },
    { name: 'extra-policy-field', data: { policy: { approval: true } }, reason: 'additionalProperties=false rejects authority-like policy extensions.' },
  ],
};

export class RiskPolicyEvaluationContractError extends Error {
  constructor(reasonCode, message) { super(message); this.name = 'RiskPolicyEvaluationContractError'; this.code = `SDLC_RISK_POLICY_EVALUATION_${reasonCode}`; this.reasonCode = reasonCode; }
}

export function evaluateRiskPolicy(input) {
  const normalized = normalizeInput(input);
  const expected = expectedDisposition(normalized.classification.classification, normalized.policy.dispositions);
  const requested = normalized.requestedDisposition;
  const unauthorized = requested === 'continue' && expected !== 'continue';
  const disposition = unauthorized ? 'reject-unauthorized-transition' : requested && requested !== expected ? 'reject-unauthorized-transition' : expected;
  const reasonCodes = unauthorized
    ? ['REQUIRED_AUTHORITY_NOT_SATISFIED', 'REQUESTED_DISPOSITION_CONFLICT']
    : requested && requested !== expected ? ['REQUESTED_DISPOSITION_CONFLICT'] : expected === 'remain-unclassified' ? ['CLASSIFICATION_UNCLASSIFIED'] : expected === 'require-human-review' ? ['POLICY_SENSITIVE_REQUIRES_AUTHORITY'] : ['POLICY_CONTINUE_ALLOWED'];
  const gated = GATED_CLASSIFICATIONS.has(normalized.classification.classification);
  return freeze({
    status: 'evaluated', disposition, classification: normalized.classification.classification,
    productRef: normalized.classification.productRef, inputRefs: normalized.classification.inputRefs,
    classificationDigest: normalized.classification.inputDigest, policy: normalized.policy,
    dependencyDigest: digest({ classification: normalized.classification, policy: normalized.policy }),
    reasonCodes, requiredAuthority: gated || disposition === 'require-human-review' || disposition === 'reject-unauthorized-transition' ? normalized.policy.humanAuthority : null,
    authorityStatus: gated || disposition === 'require-human-review' || disposition === 'reject-unauthorized-transition' ? 'required' : 'not-required',
    authoritative: false, persistent: false, providerFree: true, liveProviderEvidence: false,
  });
}

function normalizeInput(input) {
  if (!isObject(input)) fail('INPUT_INVALID', 'Risk policy evaluation input must be an object.');
  const allowed = new Set(['classification', 'policy', 'requestedDisposition', 'requestedAuthority']);
  if (Object.keys(input).some((key) => !allowed.has(key))) fail('UNKNOWN_FIELD', 'Risk policy evaluation input contains an unsupported or authority-like field.');
  const classification = normalizeClassification(input.classification);
  const policy = normalizePolicy(input.policy);
  if (input.requestedDisposition !== undefined && !DISPOSITIONS.includes(input.requestedDisposition)) fail('REQUESTED_DISPOSITION_INVALID', 'Requested disposition is outside the closed vocabulary.');
  const requestedAuthority = input.requestedAuthority === undefined ? undefined : authority(input.requestedAuthority, 'requestedAuthority');
  return { classification, policy, requestedDisposition: input.requestedDisposition, requestedAuthority };
}

function normalizeClassification(value) {
  if (!isObject(value) || value.status !== 'classified' || !CLASSIFICATIONS.includes(value.classification) || value.authoritative !== false || value.persistent !== false || typeof value.requiresHumanOrPolicyGate !== 'boolean') fail('CLASSIFICATION_INVALID', 'Evaluation requires an exact non-authoritative P9-20 classification result.');
  const productRef = exactRef(value.productRef, 'productRef');
  if (!Array.isArray(value.inputRefs) || value.inputRefs.length === 0) fail('CLASSIFICATION_INVALID', 'Classification requires at least one exact input reference.');
  const inputRefs = value.inputRefs.map((ref) => exactRef(ref, 'inputRef'));
  const policy = policyIdentity(value.policy, 'classification.policy');
  const provenance = value.provenance;
  if (!isObject(provenance) || !nonEmpty(provenance.producer) || !nonEmpty(provenance.policyVersion) || !DIGEST_PATTERN.test(provenance.contextDigest ?? '')) fail('CLASSIFICATION_INVALID', 'Classification provenance must remain exact and digestable.');
  if (!DIGEST_PATTERN.test(value.inputDigest ?? '')) fail('CLASSIFICATION_INVALID', 'Classification inputDigest must be a full SHA-256 digest.');
  return { status: 'classified', classification: value.classification, productRef, inputRefs, policy, provenance: { producer: provenance.producer.trim(), policyVersion: provenance.policyVersion.trim(), contextDigest: provenance.contextDigest }, inputDigest: value.inputDigest, requiresHumanOrPolicyGate: value.requiresHumanOrPolicyGate, authoritative: false, persistent: false };
}

function normalizePolicy(value) {
  if (!isObject(value)) fail('POLICY_INVALID', 'An adopted policy is required.');
  const policy = policyIdentity(value, 'policy');
  const dispositions = value.dispositions;
  if (!isObject(dispositions) || dispositions.lowRisk !== 'continue' || dispositions.unclassified !== 'remain-unclassified' || dispositions.policySensitive !== 'require-human-review' || dispositions.highImpact !== 'require-human-review') fail('POLICY_INVALID', 'Adopted policy must explicitly retain fail-closed and authority-gated dispositions.');
  return { ...policy, dispositions: { lowRisk: 'continue', unclassified: 'remain-unclassified', policySensitive: 'require-human-review', highImpact: 'require-human-review' }, humanAuthority: authority(value.humanAuthority, 'humanAuthority') };
}

function policyIdentity(value, field) { if (!isObject(value) || !nonEmpty(value.id) || !nonEmpty(value.version) || !DIGEST_PATTERN.test(value.digest ?? '')) fail('POLICY_INVALID', `${field} requires id, version, and a full SHA-256 digest.`); return { id: value.id.trim(), version: value.version.trim(), digest: value.digest }; }
function authority(value, field) { if (!isObject(value) || !AUTHORITY_KINDS.includes(value.kind) || !nonEmpty(value.id)) fail('AUTHORITY_INVALID', `${field} requires a named human or policy authority.`); return { kind: value.kind, id: value.id.trim() }; }
function exactRef(value, field) { if (!isObject(value) || !nonEmpty(value.namespace) || !nonEmpty(value.logicalId) || !nonEmpty(value.recordId) || !Number.isInteger(value.version) || value.version < 1) fail('REFERENCE_INVALID', `${field} requires an exact immutable reference.`); return { namespace: value.namespace.trim(), logicalId: value.logicalId.trim(), recordId: value.recordId.trim(), version: value.version }; }
function expectedDisposition(classification, dispositions) { if (classification === 'unclassified') return dispositions.unclassified; if (classification === 'low-risk') return dispositions.lowRisk; if (classification === 'high-impact' || classification === 'operationally-critical') return dispositions.highImpact; return dispositions.policySensitive; }
function digest(value) { return `sha256:${createHash('sha256').update(canonicalJson(value), 'utf8').digest('hex')}`; }
function canonicalJson(value) { if (value === null || typeof value === 'boolean' || typeof value === 'string' || typeof value === 'number') return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`; return `{${Object.entries(value).filter(([, child]) => child !== undefined).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => `${JSON.stringify(key)}:${canonicalJson(child)}`).join(',')}}`; }
function freeze(value) { return Object.freeze({ ...value, productRef: Object.freeze({ ...value.productRef }), inputRefs: Object.freeze(value.inputRefs.map((ref) => Object.freeze({ ...ref }))), policy: Object.freeze({ ...value.policy, dispositions: Object.freeze({ ...value.policy.dispositions }), humanAuthority: Object.freeze({ ...value.policy.humanAuthority }) }), reasonCodes: Object.freeze([...value.reasonCodes]) }); }
function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function nonEmpty(value) { return typeof value === 'string' && value.trim().length > 0; }
function fail(reasonCode, message) { throw new RiskPolicyEvaluationContractError(reasonCode, message); }

export { CLASSIFICATIONS, DISPOSITIONS };