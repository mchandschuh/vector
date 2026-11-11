import { createHash } from 'node:crypto';

export const SDLC_COVERAGE_PROVIDER_ID = 'sdlc.policy-aware-coverage';
export const SDLC_COVERAGE_PROVIDER_VERSION = '1.0.0';

/** U4 deterministic coverage evaluation over caller-resolved exact U2 mappings and observations. */
export const sdlcCoverageEvaluator = Object.freeze({
  providerId: SDLC_COVERAGE_PROVIDER_ID,
  version: SDLC_COVERAGE_PROVIDER_VERSION,
  evaluate(request) {
    const input = normalize(request);
    if (input.error) return input.error;
    const mappingStates = input.mappings.map((mapping) => mapping.state ?? 'unmapped');
    const reasons = [];
    if (!input.mappings.length) reasons.push(reason('UNMAPPED', 'No exact traceability mapping was supplied.'));
    if (mappingStates.some((state) => state === 'unmapped' || state === 'unresolved')) reasons.push(reason('UNMAPPED', 'At least one exact mapping is absent or unresolved.'));
    if (mappingStates.includes('stale')) reasons.push(reason('STALE', 'At least one exact mapping cites a non-current input.'));
    if (mappingStates.includes('conflicting')) reasons.push(reason('CONFLICTING', 'Exact mappings contain a conflict that policy does not silently adjudicate.'));
    const observations = input.mappings.flatMap((mapping) => mapping.observations ?? []);
    if (!observations.length) reasons.push(reason('INSUFFICIENT', 'No captured result/evidence observation is available.'));
    if (observations.some((observation) => observation.applicability === 'stale')) reasons.push(reason('STALE', 'A captured observation is stale for the selected exact scope.'));
    if (observations.some((observation) => observation.applicability === 'conflicting')) reasons.push(reason('CONFLICTING', 'Captured observations conflict.'));
    if (observations.some((observation) => observation.applicability === 'unverifiable')) reasons.push(reason('UNVERIFIABLE', 'A required observation cannot be verified.'));
    if (input.policy.manualRequired === true || observations.some((observation) => observation.manualRequired === true)) reasons.push(reason('MANUAL_REQUIRED', 'Policy requires an attributable manual or compliance verification.'));
    if (input.policy.minimumPassingObservations > observations.filter((observation) => observation.applicability === 'eligible' && observation.outcome === 'passed').length) reasons.push(reason('INSUFFICIENT', 'Required eligible passing observation count was not met.'));
    const uniqueReasons = dedupeReasons(reasons);
    const state = uniqueReasons.length ? priorityState(uniqueReasons) : 'complete';
    return Object.freeze({ provider: { id: SDLC_COVERAGE_PROVIDER_ID, version: SDLC_COVERAGE_PROVIDER_VERSION }, state, inputDigest: digest({ mappings: input.mappings, policy: input.policy }), policy: { id: input.policy.id, version: input.policy.version }, evaluator: { id: SDLC_COVERAGE_PROVIDER_ID, version: SDLC_COVERAGE_PROVIDER_VERSION }, reasons: Object.freeze(uniqueReasons), requiredAction: state === 'complete' ? null : state === 'manual-required' ? 'request-manual-verification' : 'refresh-exact-inputs' });
  },
});

function normalize(request) {
  if (!isObject(request) || !Array.isArray(request.mappings) || !isObject(request.policy)) return { error: Object.freeze({ state: 'unverifiable', reasons: [reason('INPUT_INVALID', 'Coverage request requires mappings and a policy.')] }) };
  const policy = { id: nonEmpty(request.policy.id) ? request.policy.id : 'unverifiable', version: nonEmpty(request.policy.version) ? request.policy.version : 'unverifiable', minimumPassingObservations: Number.isInteger(request.policy.minimumPassingObservations) && request.policy.minimumPassingObservations >= 0 ? request.policy.minimumPassingObservations : 1, manualRequired: request.policy.manualRequired === true };
  return { mappings: request.mappings, policy };
}
function priorityState(reasons) { if (reasons.some((item) => item.code === 'CONFLICTING')) return 'conflicting'; if (reasons.some((item) => item.code === 'STALE')) return 'stale'; if (reasons.some((item) => item.code === 'MANUAL_REQUIRED')) return 'manual-required'; if (reasons.some((item) => item.code === 'UNVERIFIABLE')) return 'unverifiable'; return 'insufficient'; }
function reason(code, message) { return Object.freeze({ code, message }); }
function dedupeReasons(reasons) { return [...new Map(reasons.map((item) => [item.code, item])).values()].sort((a, b) => a.code.localeCompare(b.code)); }
function nonEmpty(value) { return typeof value === 'string' && value.trim().length > 0; }
function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function digest(value) { return `sha256:${createHash('sha256').update(canonical(value)).digest('hex')}`; }
function canonical(value) { if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`; return `{${Object.entries(value).filter(([, item]) => item !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`).join(',')}}`; }