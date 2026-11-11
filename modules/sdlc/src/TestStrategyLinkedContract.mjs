import { createHash } from 'node:crypto';

export const TEST_STRATEGY_LINKED_POLICY = Object.freeze({ id: 'phase09-test-strategy-linked', version: '1.0.0' });
export const TEST_STRATEGY_LINKED_EVALUATOR = Object.freeze({ id: 'sdlc.test-strategy-linked', version: '1.0.0' });
const STATES = new Set(['complete', 'stale', 'conflicting', 'insufficient', 'unverifiable', 'manual-required']);

export const testStrategyLinkedInputSchema = { $schema: 'https://json-schema.org/draft/2020-12/schema', title: 'SDLC product-level test-strategy-linked input', type: 'object', additionalProperties: false, required: ['productRef', 'requirementRefs', 'obligationRefs', 'traceabilityRefs', 'coverage'], properties: { productRef: { type: 'object' }, requirementRefs: { type: 'array', items: { type: 'object' } }, obligationRefs: { type: 'array', items: { type: 'object' } }, traceabilityRefs: { type: 'array', items: { type: 'object' } }, coverage: { type: 'object' } } };

export class TestStrategyLinkedError extends Error { constructor(reasonCode, message) { super(message); this.name = 'TestStrategyLinkedError'; this.code = `SDLC_TEST_STRATEGY_LINKED_${reasonCode}`; this.reasonCode = reasonCode; } }

export function normalizeTestStrategyLinkedInput(input, namespace) {
  if (!isObject(input) || !exact(input.productRef, namespace) || !Array.isArray(input.requirementRefs) || !Array.isArray(input.obligationRefs) || !Array.isArray(input.traceabilityRefs) || !isObject(input.coverage)) fail('INPUT_INVALID', 'Test-strategy-linked evaluation requires exact product, requirement, obligation, traceability, and coverage inputs.');
  const refs = [input.productRef, ...input.requirementRefs, ...input.obligationRefs, ...input.traceabilityRefs].map((value) => exact(value, namespace));
  const coverage = normalizeCoverage(input.coverage);
  return { productRef: refs[0], requirementRefs: refs.slice(1, input.requirementRefs.length + 1), obligationRefs: refs.slice(input.requirementRefs.length + 1, input.requirementRefs.length + input.obligationRefs.length + 1), traceabilityRefs: refs.slice(input.requirementRefs.length + input.obligationRefs.length + 1), coverage };
}

export function evaluateTestStrategyLinked(input, { namespace, records } = {}) {
  return resolveRefs(input, namespace, records).then(({ normalized, current, missing }) => {
    const blockers = [];
    if (missing.length) blockers.push(...missing.map((ref) => ({ code: 'EXACT_INPUT_UNRESOLVABLE', ref })));
    if (current.length) blockers.push(...current.map((ref) => ({ code: 'EXACT_INPUT_NOT_CURRENT', ref })));
    if (normalized.coverage.state !== 'complete') blockers.push(...normalized.coverage.reasons.map((reason) => ({ code: `COVERAGE_${reason.code}`, message: reason.message })));
    const status = blockers.length === 0 ? 'ready' : 'not-ready';
    const citations = { product: normalized.productRef, requirements: normalized.requirementRefs, obligations: normalized.obligationRefs, traceabilityMaps: normalized.traceabilityRefs, coverage: normalized.coverage, policy: TEST_STRATEGY_LINKED_POLICY, evaluator: TEST_STRATEGY_LINKED_EVALUATOR };
    return deepFreeze({ status, gate: 'test-strategy-linked', blockers, citations, inputDigest: digest({ citations, blockers }), policy: TEST_STRATEGY_LINKED_POLICY, evaluator: TEST_STRATEGY_LINKED_EVALUATOR, authoritative: false, persistent: false, executionEvidence: false, acceptance: false, compliance: false, readiness: false });
  });
}

async function resolveRefs(input, namespace, records) { const normalized = normalizeTestStrategyLinkedInput(input, namespace); if (!records?.getHistory) return { normalized, current: [], missing: [] }; const all = [normalized.productRef, ...normalized.requirementRefs, ...normalized.obligationRefs, ...normalized.traceabilityRefs]; const missing = []; const current = []; for (const ref of all) { const history = await records.getHistory(ref.logicalId, ref.namespace); const exactRecord = history.find((entry) => (entry.recordId === ref.recordId || entry.currentRecordId === ref.recordId) && (entry.version === ref.version || entry.currentVersion === ref.version)); const latest = history.find((entry) => entry.isCurrent); const latestRef = latest ? { namespace: latest.namespace, logicalId: latest.logicalId, recordId: latest.currentRecordId ?? latest.recordId, version: latest.currentVersion ?? latest.version } : null; if (!exactRecord) { if (latestRef) current.push(ref); else missing.push(ref); continue; } if (!same(latestRef, ref)) current.push(ref); } return { normalized, current, missing }; }
function normalizeCoverage(value) { if (!STATES.has(value.state) || !isObject(value.policy) || !isObject(value.evaluator) || !Array.isArray(value.reasons)) fail('COVERAGE_INVALID', 'Coverage must preserve the existing P7 state, policy/evaluator provenance, and reasons.'); return structuredClone(value); }
function exact(value, namespace) { if (!isObject(value) || !nonEmpty(value.namespace) || !nonEmpty(value.logicalId) || !nonEmpty(value.recordId) || !Number.isInteger(value.version) || value.version < 1 || (namespace && value.namespace !== namespace)) fail('REFERENCE_INVALID', 'All strategy-linked references must be exact and in the selected namespace.'); return { namespace: value.namespace, logicalId: value.logicalId, recordId: value.recordId, version: value.version }; }
function same(left, right) { return Boolean(left && right) && left.namespace === right.namespace && left.logicalId === right.logicalId && left.recordId === right.recordId && left.version === right.version; }
function digest(value) { return `sha256:${createHash('sha256').update(canonical(value), 'utf8').digest('hex')}`; }
function canonical(value) { if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`; return `{${Object.entries(value).filter(([, child]) => child !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => `${JSON.stringify(key)}:${canonical(child)}`).join(',')}}`; }
function deepFreeze(value) { if (value && typeof value === 'object' && !Object.isFrozen(value)) { for (const child of Object.values(value)) deepFreeze(child); Object.freeze(value); } return value; }
function nonEmpty(value) { return typeof value === 'string' && value.trim().length > 0; }
function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function fail(code, message) { throw new TestStrategyLinkedError(code, message); }