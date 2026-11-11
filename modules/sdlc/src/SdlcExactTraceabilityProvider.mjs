import { createHash } from 'node:crypto';

export const SDLC_EXACT_TRACEABILITY_PROVIDER_ID = 'sdlc.exact-traceability';
export const SDLC_EXACT_TRACEABILITY_PROVIDER_VERSION = '1.0.0';

/** Validates and traverses immutable P7-02 tuples; it never evaluates coverage sufficiency or acceptance. */
export function createSdlcExactTraceabilityProvider() {
  return Object.freeze({
    providerId: SDLC_EXACT_TRACEABILITY_PROVIDER_ID,
    version: SDLC_EXACT_TRACEABILITY_PROVIDER_VERSION,
    async validateMapping(mapping, records) {
      const payload = mapping?.payload ?? mapping;
      const shapeIssues = shapeIssuesFor(payload);
      if (shapeIssues.length) return verdict('unresolved', shapeIssues, []);
      const refs = refsFor(payload);
      const resolved = await Promise.all(refs.map((ref) => records.getExact(ref)));
      const missing = refs.filter((_, index) => !resolved[index]);
      if (missing.length) return verdict('unresolved', ['EXACT_REFERENCE_UNRESOLVABLE'], missing);
      const byKey = new Map(resolved.map((record) => [key(record.ref), record]));
      const issues = semanticIssues(payload, byKey);
      if (issues.length) return verdict('unresolved', issues, refs);
      if (records.getCurrent) {
        const current = await Promise.all(refs.map((ref) => records.getCurrent(ref.logicalId, ref.namespace)));
        const stale = refs.filter((ref, index) => !current[index] || key(current[index].ref) !== key(ref));
        if (stale.length) return verdict('stale', ['CITED_REFERENCE_NOT_CURRENT'], stale);
      }
      return verdict('mapped', [], refs);
    },
    async traverse(query, records) {
      const maps = (await records.listMaps(query.namespace)).filter((record) => record.logicalType === 'traceability-map').sort(compareRecord);
      const selected = maps.filter((record) => matches(query, record.payload));
      if (!selected.length) return Object.freeze({ state: 'unmapped', direction: query.direction ?? 'forward', mappings: Object.freeze([]), reasons: Object.freeze(['NO_EXACT_MAPPING']) });
      const resolved = await Promise.all(selected.map(async (record) => ({ record, verdict: await this.validateMapping(record, records) })));
      const conflict = conflicting(resolved.map(({ record }) => record.payload));
      const state = conflict ? 'conflicting' : resolved.some(({ verdict: value }) => value.state === 'stale') ? 'stale' : resolved.some(({ verdict: value }) => value.state === 'unresolved') ? 'unresolved' : 'mapped';
      return Object.freeze({ state, direction: query.direction ?? 'forward', mappings: Object.freeze(resolved.map(({ record, verdict: value }) => Object.freeze({ ref: record.ref, payload: record.payload, state: value.state, reasons: value.reasons }))), reasons: Object.freeze(conflict ? ['CONFLICTING_EXACT_MAPPING'] : resolved.flatMap(({ verdict: value }) => value.reasons).filter((value, index, all) => all.indexOf(value) === index).sort()) });
    },
    validateRequirementSuccessor(previous, successor) {
      const prior = identifiers(previous?.payload); const next = identifiers(successor?.payload);
      const issues = [];
      for (const [id, statement] of prior) if (next.has(id) && next.get(id) !== statement) issues.push('IMMUTABLE_IDENTIFIER_MEANING_CHANGED');
      const priorNumbers = [...prior.keys()].map(criterionNumber).filter(Number.isFinite);
      const maximum = priorNumbers.length ? Math.max(...priorNumbers) : 0;
      for (const id of next.keys()) if (!prior.has(id) && Number.isFinite(criterionNumber(id)) && criterionNumber(id) <= maximum) issues.push('CRITERION_NUMBER_NOT_MONOTONIC');
      return Object.freeze({ state: issues.length ? 'unresolved' : 'mapped', reasons: Object.freeze([...new Set(issues)].sort()) });
    },
    mappingLogicalId(payload) { return `traceability_${digest(canonical(payload)).slice(7)}`; },
  });
}

export const sdlcExactTraceabilityProvider = createSdlcExactTraceabilityProvider();
function verdict(state, reasons, refs) { return Object.freeze({ state, reasons: Object.freeze([...new Set(reasons)].sort()), refs: Object.freeze(sortRefs(refs)) }); }
function shapeIssuesFor(value) {
  if (!isObject(value) || !isObject(value.subject) || !isObject(value.test) || !isObject(value.checkpoint)) return ['MAPPING_SHAPE_INVALID'];
  const subject = value.subject;
  if (!validRef(subject.requirement) || !validRef(value.test.testCase) || !validRef(value.checkpoint.plannedCommit) || !nonEmpty(value.test.stepId) || !nonEmpty(value.checkpoint.id)) return ['MAPPING_SHAPE_INVALID'];
  if (subject.kind === 'criterion') return validCriterion(subject.criterionId) && subject.invariantId === undefined ? [] : ['CRITERION_IDENTIFIER_INVALID'];
  if (subject.kind === 'invariant') return nonEmpty(subject.invariantId) && subject.criterionId === undefined ? [] : ['INVARIANT_IDENTIFIER_INVALID'];
  return ['MAPPING_SUBJECT_INVALID'];
}
function refsFor(value) { return sortRefs([value.subject.requirement, value.test.testCase, value.checkpoint.plannedCommit, ...['result', 'snapshot', 'evidence', 'review', 'completionDecision'].flatMap((name) => value.observed?.[name] ? [value.observed[name]] : [])]); }
function semanticIssues(value, records) {
  const subject = records.get(key(value.subject.requirement)); const test = records.get(key(value.test.testCase)); const plan = records.get(key(value.checkpoint.plannedCommit)); const observed = value.observed ?? {}; const issues = [];
  if (subject?.logicalType !== 'requirement') issues.push('REQUIREMENT_TYPE_INVALID');
  else if (value.subject.kind === 'criterion' && !subject.payload?.acceptanceCriteria?.some((entry) => entry?.id === value.subject.criterionId)) issues.push('CRITERION_NOT_OWNED_BY_REQUIREMENT');
  else if (value.subject.kind === 'invariant' && !subject.payload?.invariants?.some((entry) => entry?.id === value.subject.invariantId)) issues.push('INVARIANT_NOT_OWNED_BY_REQUIREMENT');
  if (test?.logicalType !== 'test-case') issues.push('TEST_CASE_TYPE_INVALID'); else if (!test.payload?.steps?.some((entry) => entry?.id === value.test.stepId)) issues.push('TEST_STEP_UNRESOLVABLE');
  if (plan?.logicalType !== 'planned-commit') issues.push('CHECKPOINT_PLAN_TYPE_INVALID');
  else if (value.checkpoint.id !== value.test.stepId
    || (value.subject.kind === 'criterion' && !plan.payload?.acceptanceCriteria?.some((entry) => sameRef(entry?.requirement, value.subject.requirement) && entry.criterionId === value.subject.criterionId))
    || (value.subject.kind === 'invariant' && !plan.payload?.invariants?.some((entry) => sameRef(entry?.requirement, value.subject.requirement) && entry.invariantId === value.subject.invariantId))
    || !plan.payload?.plannedTests?.some((entry) => sameRef(entry?.test, value.test.testCase) && entry.stepId === value.test.stepId)) issues.push('CHECKPOINT_UNDECLARED');
  for (const [name, type] of [['result', 'execution-result'], ['snapshot', 'code-snapshot'], ['evidence', 'evidence'], ['review', 'review'], ['completionDecision', 'decision']]) if (observed[name] && records.get(key(observed[name]))?.logicalType !== type) issues.push(`${name.toUpperCase()}_TYPE_INVALID`);
  return issues.sort();
}
function matches(query, payload) {
  if (!isObject(query) || !isObject(payload)) return false;
  const anchor = query.anchor;
  if (!anchor) return true;
  if (anchor.kind === 'subject') return sameRef(anchor.requirement, payload.subject?.requirement) && (anchor.identifier === payload.subject?.criterionId || anchor.identifier === payload.subject?.invariantId);
  if (anchor.kind === 'test-step') return sameRef(anchor.testCase, payload.test?.testCase) && anchor.stepId === payload.test?.stepId;
  return refsFor(payload).some((ref) => sameRef(anchor.ref, ref));
}
function conflicting(payloads) { const keys = new Set(); for (const payload of payloads) { const value = `${key(payload.subject.requirement)}:${payload.subject.criterionId ?? payload.subject.invariantId}:${key(payload.test.testCase)}:${payload.test.stepId}:${key(payload.checkpoint.plannedCommit)}:${payload.checkpoint.id}`; if (keys.has(value)) return true; keys.add(value); } return false; }
function identifiers(payload) { const entries = [...(payload?.acceptanceCriteria ?? []), ...(payload?.invariants ?? [])].filter((entry) => nonEmpty(entry?.id)).map((entry) => [entry.id, entry.statement ?? '']); return new Map(entries); }
function criterionNumber(id) { const match = /^AC-(\d+)-/.exec(id); return match ? Number(match[1]) : Number.NaN; }
function validCriterion(value) { return typeof value === 'string' && /^AC-[1-9][0-9]*-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value); }
function validRef(value) { return isObject(value) && nonEmpty(value.namespace) && nonEmpty(value.logicalId) && nonEmpty(value.recordId) && Number.isInteger(value.version) && value.version > 0; }
function sameRef(left, right) { return validRef(left) && validRef(right) && key(left) === key(right); }
function key(ref) { return `${ref.namespace}\u0000${ref.logicalId}\u0000${ref.recordId}\u0000${ref.version}`; }
function sortRefs(refs) { return [...refs].filter(validRef).sort((left, right) => key(left).localeCompare(key(right))); }
function compareRecord(left, right) { return key(left.ref).localeCompare(key(right.ref)); }
function nonEmpty(value) { return typeof value === 'string' && value.trim().length > 0; }
function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function canonical(value) { if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`; return `{${Object.entries(value).filter(([, item]) => item !== undefined).sort(([left], [right]) => left.localeCompare(right)).map(([name, item]) => `${JSON.stringify(name)}:${canonical(item)}`).join(',')}}`; }
function digest(value) { return `sha256:${createHash('sha256').update(value).digest('hex')}`; }