import { createHash } from 'node:crypto';

export const LOW_RISK_DEFAULT_REASON_CODES = Object.freeze([
  'POLICY_NOT_ADOPTED',
  'POLICY_VERSION_MISMATCH',
  'APPLICABILITY_UNCLASSIFIED',
  'APPLICABILITY_AMBIGUOUS',
  'MATERIAL_RISK',
  'INPUT_STALE',
  'UNAUTHORIZED',
]);

const REQUIRED_ACTIONS = new Set(['none', 'refresh-inputs', 'classify-context', 'human-review', 'use-matching-policy']);
const digestPattern = /^sha256:[0-9a-f]{64}$/u;

/**
 * Deterministic P9-07 policy-default evaluator. It only evaluates caller-supplied
 * policy facts and never reads or mutates persistence.
 */
export class LowRiskDefaultApplicabilityService {
  evaluate(input) {
    validateInput(input);
    const inputDigest = `sha256:${sha256(canonicalJson({
      defaultId: input.defaultId,
      inputs: input.inputs,
      policy: input.policy,
      product: input.product,
    }))}`;
    const blockedReasons = [...new Set(reasonCodes(input))].sort();
    const invalidReasons = blockedReasons.filter((code) => !LOW_RISK_DEFAULT_REASON_CODES.includes(code));
    if (invalidReasons.length) throw new LowRiskDefaultApplicabilityError('APPLICABILITY_REASON_INVALID', 'Applicability contains an unsupported blocker reason code.', { reasonCodes: invalidReasons });
    if (input.evaluation.result !== 'eligible-low-risk' || blockedReasons.length > 0) {
      const reasonCodes = blockedReasons.length ? blockedReasons : ['APPLICABILITY_UNCLASSIFIED'];
      return freeze({
        outcome: 'blocked', policy: input.policy, defaultId: input.defaultId, inputRefs: input.inputRefs,
        inputDigest, reasonCodes, requiredAction: requiredAction(reasonCodes),
      });
    }
    return freeze({ outcome: 'applied', policy: input.policy, defaultId: input.defaultId, inputRefs: input.inputRefs, inputDigest, reasonCodes: [], requiredAction: 'none' });
  }
}

export class LowRiskDefaultApplicabilityError extends Error {
  constructor(code, message, details = {}) { super(message); this.name = 'LowRiskDefaultApplicabilityError'; this.code = code; this.details = Object.freeze({ ...details }); }
}

function validateInput(input) {
  if (!input || typeof input !== 'object') throw new LowRiskDefaultApplicabilityError('APPLICABILITY_INPUT_INVALID', 'Applicability input must be an object.');
  if (!nonEmpty(input.defaultId)) throw new LowRiskDefaultApplicabilityError('APPLICABILITY_INPUT_INVALID', 'A stable defaultId is required.');
  if (!exactRef(input.product) || !Array.isArray(input.inputRefs) || input.inputRefs.length === 0 || input.inputRefs.some((ref) => !exactRef(ref))) throw new LowRiskDefaultApplicabilityError('APPLICABILITY_INPUT_INVALID', 'Applicability requires exact product and input references.');
  if (!input.policy || !nonEmpty(input.policy.id) || !nonEmpty(input.policy.version) || !digestPattern.test(input.policy.digest)) throw new LowRiskDefaultApplicabilityError('APPLICABILITY_INPUT_INVALID', 'Applicability requires an exact adopted policy id, version, and SHA-256 digest.');
  if (!input.evaluation || !['eligible-low-risk', 'blocked'].includes(input.evaluation.result)) throw new LowRiskDefaultApplicabilityError('APPLICABILITY_INPUT_INVALID', 'Applicability result must be eligible-low-risk or blocked.');
  if (input.evaluation.modelConfidence !== undefined) throw new LowRiskDefaultApplicabilityError('APPLICABILITY_INPUT_INVALID', 'Model confidence is not an applicability input.');
  if (input.inputs === undefined || input.inputs === null) throw new LowRiskDefaultApplicabilityError('APPLICABILITY_INPUT_INVALID', 'Exact policy input material is required.');
}

function reasonCodes(input) {
  const evaluation = input.evaluation;
  return [
    ...(input.blockedReasonCodes ?? []),
    ...(evaluation.policyAdopted === false ? ['POLICY_NOT_ADOPTED'] : []),
    ...(evaluation.policyVersionMatches === false ? ['POLICY_VERSION_MISMATCH'] : []),
    ...(evaluation.inputFresh === false ? ['INPUT_STALE'] : []),
    ...(evaluation.authorized === false ? ['UNAUTHORIZED'] : []),
    ...(evaluation.materialRisk === true ? ['MATERIAL_RISK'] : []),
    ...(evaluation.ambiguous === true ? ['APPLICABILITY_AMBIGUOUS'] : []),
    ...(evaluation.unclassified === true ? ['APPLICABILITY_UNCLASSIFIED'] : []),
  ];
}

function requiredAction(reasonCodes) {
  if (reasonCodes.includes('POLICY_NOT_ADOPTED') || reasonCodes.includes('POLICY_VERSION_MISMATCH')) return 'use-matching-policy';
  if (reasonCodes.includes('INPUT_STALE')) return 'refresh-inputs';
  if (reasonCodes.includes('APPLICABILITY_UNCLASSIFIED')) return 'classify-context';
  if (reasonCodes.includes('MATERIAL_RISK') || reasonCodes.includes('UNAUTHORIZED')) return 'human-review';
  return 'none';
}

function exactRef(value) { return value && typeof value === 'object' && nonEmpty(value.namespace) && nonEmpty(value.logicalId) && nonEmpty(value.recordId) && Number.isInteger(value.version) && value.version > 0; }
function nonEmpty(value) { return typeof value === 'string' && value.trim().length > 0; }
function sha256(value) { return createHash('sha256').update(value, 'utf8').digest('hex'); }
function canonicalJson(value) {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number') { if (!Number.isFinite(value)) throw new LowRiskDefaultApplicabilityError('APPLICABILITY_INPUT_INVALID', 'Applicability inputs cannot contain non-finite numbers.'); return JSON.stringify(value); }
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (typeof value === 'object') return `{${Object.entries(value).filter(([, child]) => child !== undefined).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => `${JSON.stringify(key)}:${canonicalJson(child)}`).join(',')}}`;
  throw new LowRiskDefaultApplicabilityError('APPLICABILITY_INPUT_INVALID', 'Applicability inputs must be JSON-compatible.');
}
function freeze(value) { return Object.freeze({ ...value, policy: Object.freeze({ ...value.policy }), inputRefs: Object.freeze(value.inputRefs.map((ref) => Object.freeze({ ...ref }))), reasonCodes: Object.freeze([...value.reasonCodes]) }); }