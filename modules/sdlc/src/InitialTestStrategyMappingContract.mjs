import { createHash } from 'node:crypto';

export const INITIAL_TEST_STRATEGY_MAPPING_CONTRACT_ID = 'sdlc.initial-test-strategy-mapping';
export const INITIAL_TEST_STRATEGY_MAPPING_CONTRACT_VERSION = '1.0.0';

const SOURCE_KINDS = new Set(['criterion', 'invariant', 'obligation']);
const OBLIGATION_CATEGORIES = new Set(['design', 'security', 'privacy', 'operability']);
const OBSERVATION_STATES = new Set(['eligible', 'executed-pending-evaluation', 'insufficient', 'stale', 'conflicting']);

export async function evaluateInitialTestStrategyMapping(request, records = null) {
  const normalized = normalizeRequest(request);
  if (normalized.error) return normalized.error;

  const issues = [];
  const sourceByKey = new Map();
  for (const source of normalized.sources) {
    const key = sourceKey(source.kind, source.id);
    if (sourceByKey.has(key)) issues.push(issue('DUPLICATE_REQUIRED_SOURCE', `Required source ${key} is declared more than once.`, key));
    sourceByKey.set(key, source);
  }

  const mappingsBySource = new Map();
  for (const mapping of normalized.mappings) {
    const key = sourceKey(mapping.source.kind, mapping.source.id);
    if (!sourceByKey.has(key)) {
      issues.push(issue('SOURCE_NOT_DECLARED', `Mapping source ${key} is not declared by the current requirement/obligation set.`, key));
      continue;
    }
    const existing = mappingsBySource.get(key) ?? [];
    existing.push(mapping);
    mappingsBySource.set(key, existing);
  }

  const reports = [];
  for (const source of normalized.sources) {
    const key = sourceKey(source.kind, source.id);
    const mappings = mappingsBySource.get(key) ?? [];
    if (mappings.length > 1) {
      reports.push(reportFor(source, mappings, 'conflicting', ['CONFLICTING_MAPPING']));
      continue;
    }
    if (!mappings.length) {
      reports.push(reportFor(source, [], 'uncovered', ['NO_MAPPING']))
      continue;
    }
    const mapping = mappings[0];
    const mappingIssues = intentIssues(mapping);
    if (mappingIssues.length) {
      issues.push(...mappingIssues.map((item) => issue(item.code, item.message, key)));
      reports.push(reportFor(source, [mapping], 'insufficient', mappingIssues.map((item) => item.code)));
      continue;
    }
    const referenceIssues = records ? await referenceIssuesFor(source, mapping, normalized.requirement.ref, records) : [];
    if (referenceIssues.length) {
      issues.push(...referenceIssues.map((item) => issue(item.code, item.message, key)));
      reports.push(reportFor(source, [mapping], referenceIssues.some((item) => item.code === 'CITED_REFERENCE_NOT_CURRENT') ? 'stale' : 'insufficient', referenceIssues.map((item) => item.code)));
      continue;
    }
    const state = mapping.observation?.state ?? (mapping.observation ? 'executed-pending-evaluation' : 'planned');
    reports.push(reportFor(source, [mapping], state, state === 'planned' ? ['PLANNED_NOT_EXECUTED'] : state === 'executed-pending-evaluation' ? ['EXECUTION_NOT_EVALUATED'] : []));
  }

  const gaps = reports.filter((item) => item.state !== 'eligible').map((item) => ({ source: item.source, state: item.state, reasons: item.reasons }));
  const state = issues.some((item) => item.code === 'CITED_REFERENCE_NOT_CURRENT') ? 'stale'
    : reports.some((item) => item.state === 'conflicting') ? 'conflicting'
      : reports.some((item) => item.state === 'uncovered') ? 'uncovered'
        : reports.some((item) => item.state === 'insufficient') ? 'insufficient'
          : reports.some((item) => item.state === 'executed-pending-evaluation') ? 'executed-pending-evaluation'
            : reports.some((item) => item.state === 'planned') ? 'planned' : 'eligible';
  return Object.freeze({
    contract: { id: INITIAL_TEST_STRATEGY_MAPPING_CONTRACT_ID, version: INITIAL_TEST_STRATEGY_MAPPING_CONTRACT_VERSION },
    state,
    requirement: normalized.requirement,
    obligations: normalized.obligations,
    mappings: Object.freeze(reports),
    gaps: Object.freeze(gaps),
    issues: Object.freeze(uniqueIssues(issues)),
    inputDigest: digest({ requirement: normalized.requirement, obligations: normalized.obligations, mappings: normalized.mappings }),
    authoritative: false,
    persisted: false,
  });
}

function normalizeRequest(request) {
  if (!isObject(request) || !isObject(request.requirement) || !validRef(request.requirement.ref)) return { error: rejection('REQUIREMENT_REF_INVALID', 'A current exact requirement reference is required.') };
  const criteria = normalizeSources(request.requirement.criteria, 'criterion');
  const invariants = normalizeSources(request.requirement.invariants, 'invariant');
  const obligations = Array.isArray(request.obligations) ? request.obligations.map((value) => normalizeObligation(value)).filter(Boolean) : [];
  const errors = [...criteria.errors, ...invariants.errors];
  if (Array.isArray(request.obligations) && obligations.length !== request.obligations.length) errors.push(issue('OBLIGATION_INVALID', 'Every obligation must have an exact reference, category, and stable ID.'));
  if (!Array.isArray(request.mappings)) errors.push(issue('MAPPINGS_INVALID', 'Mappings must be an array.'));
  const mappings = Array.isArray(request.mappings) ? request.mappings.map((value) => normalizeMapping(value)).filter(Boolean) : [];
  if (Array.isArray(request.mappings) && mappings.length !== request.mappings.length) errors.push(issue('MAPPING_INVALID', 'Every mapping must have an exact test-case, step, checkpoint, source, and verification intent.'));
  if (errors.length) return { error: rejection('INPUT_INVALID', 'Initial test-strategy mapping input is invalid.', errors) };
  const requirementRef = freezeRef(request.requirement.ref);
  return { requirement: Object.freeze({ ref: requirementRef, criteria: Object.freeze(criteria.values), invariants: Object.freeze(invariants.values) }), obligations: Object.freeze(obligations), sources: Object.freeze([...criteria.values.map((value) => ({ ...value, ref: requirementRef })), ...invariants.values.map((value) => ({ ...value, ref: requirementRef })), ...obligations.map((value) => ({ kind: 'obligation', id: value.id, ref: value.ref }))]), mappings: Object.freeze(mappings) };
}

function normalizeSources(values, kind) {
  if (!Array.isArray(values)) return { values: [], errors: [issue('REQUIRED_SOURCES_INVALID', `${kind} sources must be an array.`)] };
  const errors = [];
  const normalized = values.map((value) => {
    if (!isObject(value) || !nonEmpty(value.id)) { errors.push(issue('SOURCE_INVALID', `Every ${kind} source requires a stable ID.`)); return null; }
    return Object.freeze({ kind, id: value.id });
  }).filter(Boolean);
  return { values: normalized, errors };
}

function normalizeObligation(value) {
  if (!isObject(value) || !nonEmpty(value.id) || !validRef(value.ref) || !OBLIGATION_CATEGORIES.has(value.category)) return null;
  return Object.freeze({ id: value.id, category: value.category, ref: freezeRef(value.ref) });
}

function normalizeMapping(value) {
  if (!isObject(value) || !isObject(value.source) || !SOURCE_KINDS.has(value.source.kind) || !nonEmpty(value.source.id)
    || !isObject(value.test) || !validRef(value.test.testCase) || !stepId(value.test.stepId)
    || !isObject(value.checkpoint) || !validRef(value.checkpoint.plannedCommit) || !nonEmpty(value.checkpoint.id)
    || !isObject(value.verificationIntent)) return null;
  return Object.freeze({
    source: Object.freeze({ kind: value.source.kind, id: value.source.id }),
    test: Object.freeze({ testCase: freezeRef(value.test.testCase), stepId: value.test.stepId }),
    checkpoint: Object.freeze({ plannedCommit: freezeRef(value.checkpoint.plannedCommit), id: value.checkpoint.id }),
    verificationIntent: Object.freeze({ ...value.verificationIntent, nonFunctional: value.verificationIntent.nonFunctional === true }),
    observation: value.observation && (!nonEmpty(value.observation.state) || OBSERVATION_STATES.has(value.observation.state)) ? Object.freeze({ ...value.observation }) : null,
  });
}

function intentIssues(mapping) {
  const intent = mapping.verificationIntent;
  if (!intent.nonFunctional) return [];
  return [['dataset', 'DATASET_REQUIRED'], ['environment', 'ENVIRONMENT_REQUIRED'], ['operation', 'OPERATION_REQUIRED'], ['threshold', 'THRESHOLD_REQUIRED'], ['measurementMethod', 'MEASUREMENT_METHOD_REQUIRED']]
    .filter(([field]) => !nonEmpty(intent[field])).map(([field, code]) => ({ code, message: `Non-functional mapping requires verification intent field ${field}.` }));
}

async function referenceIssuesFor(source, mapping, requirementRef, records) {
  const issues = [];
  const refs = [requirementRef, mapping.test.testCase, mapping.checkpoint.plannedCommit, source.ref];
  const exact = await Promise.all(refs.map((ref) => records.getExact(ref)));
  if (exact.some((value) => !value)) issues.push({ code: 'EXACT_REFERENCE_UNRESOLVABLE', message: 'One or more exact mapping references cannot be resolved.' });
  if (records.getCurrent) {
    const current = await Promise.all(refs.map((ref) => records.getCurrent(ref.logicalId, ref.namespace)));
    if (current.some((value, index) => !value || key(value.ref ?? value) !== key(refs[index]))) issues.push({ code: 'CITED_REFERENCE_NOT_CURRENT', message: 'A requirement, test-case, or planned-commit reference is not current.' });
  }
  const requirement = exact[0]; const testCase = exact[1]; const plannedCommit = exact[2];
  if (requirement && source.kind === 'criterion' && !requirement.payload?.acceptanceCriteria?.some((entry) => entry.id === source.id)) issues.push({ code: 'CRITERION_NOT_OWNED_BY_REQUIREMENT', message: 'The exact requirement does not own the mapped criterion.' });
  if (requirement && source.kind === 'invariant' && !requirement.payload?.invariants?.some((entry) => entry.id === source.id)) issues.push({ code: 'INVARIANT_NOT_OWNED_BY_REQUIREMENT', message: 'The exact requirement does not own the mapped invariant.' });
  if (source.kind === 'obligation' && !exact[3]) issues.push({ code: 'OBLIGATION_REFERENCE_UNRESOLVABLE', message: 'The exact obligation reference cannot be resolved.' });
  if (testCase && !testCase.payload?.steps?.some((step) => step.id === mapping.test.stepId)) issues.push({ code: 'TEST_STEP_NOT_DECLARED', message: 'The mapped test step is not declared by the exact test case.' });
  if (plannedCommit && !plannedCommit.payload?.plannedTests?.some((planned) => sameRef(planned.test, mapping.test.testCase) && planned.stepId === mapping.test.stepId)) issues.push({ code: 'CHECKPOINT_UNDECLARED', message: 'The planned commit does not declare the exact mapped test step.' });
  if (plannedCommit && mapping.checkpoint.id !== mapping.test.stepId) issues.push({ code: 'CHECKPOINT_ID_MISMATCH', message: 'The checkpoint ID must equal the mapped test step ID for the initial contract.' });
  return issues;
}

function reportFor(source, mappings, state, reasons) { return Object.freeze({ source: Object.freeze({ ...source, ref: source.ref ? freezeRef(source.ref) : undefined }), state, mappings: Object.freeze(mappings), reasons: Object.freeze(reasons) }); }
function rejection(code, message, details = []) { return Object.freeze({ contract: { id: INITIAL_TEST_STRATEGY_MAPPING_CONTRACT_ID, version: INITIAL_TEST_STRATEGY_MAPPING_CONTRACT_VERSION }, status: 'rejected', state: 'unverifiable', code, message, details: Object.freeze(details), authoritative: false, persisted: false }); }
function issue(code, message, source = null) { return { code, message, ...(source ? { source } : {}) }; }
function uniqueIssues(items) { return [...new Map(items.map((item) => [`${item.code}:${item.source ?? ''}`, item])).values()].sort((a, b) => a.code.localeCompare(b.code)); }
function sourceKey(kind, id) { return `${kind}:${id}`; }
function validRef(value) { return isObject(value) && nonEmpty(value.namespace) && nonEmpty(value.logicalId) && nonEmpty(value.recordId) && Number.isInteger(value.version) && value.version > 0; }
function freezeRef(value) { return Object.freeze({ namespace: value.namespace, logicalId: value.logicalId, recordId: value.recordId, version: value.version }); }
function sameRef(left, right) { return validRef(left) && validRef(right) && key(left) === key(right); }
function key(value) { return `${value.namespace}\u0000${value.logicalId}\u0000${value.recordId}\u0000${value.version}`; }
function refKey(value) { return validRef(value) ? key(value) : ''; }
function stepId(value) { return typeof value === 'string' && /^STEP-[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value); }
function nonEmpty(value) { return typeof value === 'string' && value.trim().length > 0; }
function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function digest(value) { return `sha256:${createHash('sha256').update(canonical(value)).digest('hex')}`; }
function canonical(value) { if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`; return `{${Object.entries(value).filter(([, item]) => item !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([name, item]) => `${JSON.stringify(name)}:${canonical(item)}`).join(',')}}`; }
