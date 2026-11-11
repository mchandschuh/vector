import { createHash } from 'node:crypto';

const LOGICAL_TYPE = 'criterion-correspondence';
const ALLOCATOR_TYPE = 'criterion-allocator';
const POLICY_ID = 'P9-D09';
const POLICY_VERSION = 'phase09-policy-decisions@1.0.0';
const RULE_ID = 'explicit-criterion-correspondence';
const RULE_VERSION = 'phase09-criterion-correspondence@1.0.0';
const CRITERION_PATTERN = /^AC-[1-9][0-9]*-[a-z0-9]+(?:-[a-z0-9]+)*$/u;

export class CriterionCorrespondenceError extends Error {
  constructor(reasonCode, message, details = {}) {
    super(message);
    this.name = 'CriterionCorrespondenceError';
    this.code = `SDLC_CRITERION_CORRESPONDENCE_${reasonCode}`;
    this.reasonCode = reasonCode;
    this.details = Object.freeze({ ...details });
  }
}

export class CriterionCorrespondenceService {
  constructor(records, mutationPlans) {
    if (!records || typeof records.getHistory !== 'function') throw new CriterionCorrespondenceError('RECORDS_FACADE_REQUIRED', 'Criterion correspondence requires the generic records history façade.');
    if (!mutationPlans || typeof mutationPlans.execute !== 'function') throw new CriterionCorrespondenceError('MUTATION_PLANS_REQUIRED', 'Criterion correspondence requires the generic mutation-plan façade.');
    this.records = records;
    this.mutationPlans = mutationPlans;
  }

  async evaluate(input, { namespace } = {}) {
    const normalized = normalizeInput(input, namespace);
    const previous = await this.exact(normalized.previousRequirement);
    const successor = await this.exact(normalized.successorRequirement);
    validateRequirement(previous, 'previous');
    validateRequirement(successor, 'successor');
    validateRule(normalized.rule);
    const previousCriterion = findCriterion(previous, normalized.previousCriterionId);
    const successorCriterion = findCriterion(successor, normalized.successorCriterionId);
    if (!previousCriterion) throw new CriterionCorrespondenceError('PREVIOUS_CRITERION_NOT_FOUND', 'The previous exact requirement does not own the supplied criterion.');
    if (!successorCriterion) throw new CriterionCorrespondenceError('SUCCESSOR_CRITERION_NOT_FOUND', 'The successor exact requirement does not own the supplied criterion.');

    if (normalized.disposition === 'retain') {
      if (normalized.previousCriterionId !== normalized.successorCriterionId || previousCriterion.statement !== successorCriterion.statement) {
        throw new CriterionCorrespondenceError('RETENTION_NOT_PROVEN', 'A retained criterion requires the same stable ID and exact statement; text similarity is not correspondence authority.');
      }
    } else {
      if (normalized.previousCriterionId === normalized.successorCriterionId) throw new CriterionCorrespondenceError('REPLACEMENT_ID_REUSED', 'A material semantic change requires a new criterion identity.');
      if (previousCriterion.statement === successorCriterion.statement) throw new CriterionCorrespondenceError('REPLACEMENT_NOT_MATERIAL', 'A replacement criterion must represent a material semantic change.');
      await this.assertAllocated(normalized, successorCriterion);
    }

    const priorCurrent = await this.current(normalized.previousRequirement.logicalId, normalized.previousRequirement.namespace);
    const traceability = {
      state: 'stale-requires-refresh',
      refreshRequired: true,
      reason: 'EXACT_REQUIREMENT_SUCCESSOR',
      priorExactRequirement: normalized.previousRequirement,
      priorIsCurrent: Boolean(priorCurrent && sameRef(ref(priorCurrent), normalized.previousRequirement)),
    };
    const supersedes = previous.logicalId !== successor.logicalId;
    const payload = {
      kind: 'criterion-correspondence',
      policy: { id: POLICY_ID, version: POLICY_VERSION },
      rule: normalized.rule,
      disposition: normalized.disposition,
      previous: { requirement: normalized.previousRequirement, criterionId: normalized.previousCriterionId, statement: previousCriterion.statement },
      successor: { requirement: normalized.successorRequirement, criterionId: normalized.successorCriterionId, statement: successorCriterion.statement },
      authority: normalized.authority,
      traceability,
      provenance: { supersedesRelationship: supersedes, coreLineage: 'revisionOf' },
    };
    const supersedesDefinitionVersion = supersedes ? await this.relationshipDefinitionVersion(normalized.previousRequirement.namespace) : undefined;
    const logicalId = `criterion-correspondence-${sha256(canonicalJson({ namespace: normalized.previousRequirement.namespace, sourceIdempotencyKey: normalized.sourceIdempotencyKey })) .slice(0, 32)}`;
    const operations = [{ op: 'create-record', ref: 'correspondence', input: { namespace: normalized.previousRequirement.namespace, logicalType: LOGICAL_TYPE, recordKind: 'system', logicalId, title: `Criterion correspondence ${normalized.previousCriterionId}`, payload } }];
    if (supersedes) operations.push({ op: 'create-assertion', ref: 'successor-supersedes-predecessor', input: { namespace: normalized.previousRequirement.namespace, predicate: 'supersedes', category: 'evidentiary', source: normalized.successorRequirement, target: normalized.previousRequirement, definition: { kind: 'namespace-exact', namespace: normalized.previousRequirement.namespace, definitionLogicalId: 'relationship_definition_sdlc_supersedes', definitionVersion: supersedesDefinitionVersion, moduleId: 'sdlc', moduleVersion: '1.0.0' }, actor: { kind: normalized.authority.kind === 'human' ? 'human' : 'service', id: normalized.authority.id }, reason: 'Explicit P9-D09 criterion successor correspondence.' } });
    let receipt;
    try {
      receipt = await this.mutationPlans.execute({
        idempotency: { namespace: normalized.previousRequirement.namespace, sourceAuthority: 'sdlc-criterion-correspondence', key: normalized.sourceIdempotencyKey, canonicalPlanFingerprint: `sha256:${sha256(canonicalJson({ payload, operations: operations.map(({ op, ref }) => ({ op, ref })) }))}` },
        operations,
      });
    } catch (error) {
      if (error?.code === 'MUTATION_PLAN_CONFLICT') throw new CriterionCorrespondenceError('IDEMPOTENCY_CONFLICT', 'The source key was already used for different correspondence content.');
      throw error;
    }
    return Object.freeze({ status: 'recorded', persisted: true, logicalId, disposition: normalized.disposition, retainedCriterionId: normalized.disposition === 'retain' ? normalized.successorCriterionId : undefined, replacementCriterionId: normalized.disposition === 'replace' ? normalized.successorCriterionId : undefined, traceability, supersedesRelationship: supersedes, receipt });
  }

  async exact(expected) {
    const history = await this.records.getHistory(expected.logicalId, expected.namespace).catch((error) => { if (error?.code === 'NOT_FOUND') return []; throw error; });
    return history.find((record) => sameRef(ref(record), expected)) ?? null;
  }

  async current(logicalId, namespace) {
    try { return await this.records.get(logicalId, namespace); } catch (error) { if (error?.code === 'NOT_FOUND') return null; throw error; }
  }

  async assertAllocated(input, criterion) {
    if (!input.productScope) throw new CriterionCorrespondenceError('ALLOCATOR_SCOPE_REQUIRED', 'A replacement criterion requires an exact product scope for allocator validation.');
    const allocatorId = `criterion-allocator:${input.productScope.namespace}:${input.productScope.logicalId}`;
    const allocator = await this.records.get(allocatorId, input.productScope.namespace).catch((error) => { if (error?.code === 'NOT_FOUND') return null; throw error; });
    if (!allocator || allocator.logicalType !== ALLOCATOR_TYPE || !allocator.payload?.allocations?.some((entry) => entry.criterionId === criterion.id)) throw new CriterionCorrespondenceError('CRITERION_NOT_ALLOCATED', 'The replacement criterion must already be present in the product-scoped monotonic allocator history.');
    const priorNumber = criterionNumber(input.previousCriterionId);
    const nextNumber = criterionNumber(criterion.id);
    if (!Number.isFinite(nextNumber) || nextNumber <= priorNumber) throw new CriterionCorrespondenceError('CRITERION_NOT_MONOTONIC', 'Replacement criterion numbering must be monotonic and non-reused.');
  }

  async relationshipDefinitionVersion(namespace) {
    const definition = await this.records.get('relationship_definition_sdlc_supersedes', namespace).catch((error) => { if (error?.code === 'NOT_FOUND') return null; throw error; });
    return definition?.currentVersion ?? definition?.version ?? 2;
  }
}

function normalizeInput(input, namespace) {
  if (!isObject(input)) throw new CriterionCorrespondenceError('INPUT_INVALID', 'Criterion correspondence input must be an object.');
  const previousRequirement = exactInput(input.previousRequirement, 'previousRequirement');
  const successorRequirement = exactInput(input.successorRequirement, 'successorRequirement');
  if (namespace && previousRequirement.namespace !== namespace) throw new CriterionCorrespondenceError('NAMESPACE_MISMATCH', 'The previous requirement must belong to the selected namespace.');
  if (previousRequirement.namespace !== successorRequirement.namespace) throw new CriterionCorrespondenceError('CROSS_NAMESPACE', 'Criterion correspondence cannot cross namespaces.');
  if (!['retain', 'replace'].includes(input.disposition)) throw new CriterionCorrespondenceError('DISPOSITION_INVALID', 'disposition must be retain or replace.');
  if (!CRITERION_PATTERN.test(input.previousCriterionId ?? '') || !CRITERION_PATTERN.test(input.successorCriterionId ?? '')) throw new CriterionCorrespondenceError('CRITERION_ID_INVALID', 'Criterion IDs must use the product-scoped AC-N-slug format.');
  if (!validActor(input.authority) || input.authority.kind === 'agent') throw new CriterionCorrespondenceError('AUTHORITY_INVALID', 'Correspondence authority must not be an agent.');
  if (!nonEmpty(input.sourceIdempotencyKey)) throw new CriterionCorrespondenceError('IDEMPOTENCY_KEY_INVALID', 'sourceIdempotencyKey must be non-empty.');
  if (input.productScope && (!nonEmpty(input.productScope.namespace) || !nonEmpty(input.productScope.logicalId) || input.productScope.namespace !== previousRequirement.namespace)) throw new CriterionCorrespondenceError('PRODUCT_SCOPE_INVALID', 'productScope must be an exact same-namespace product identity.');
  return Object.freeze({ ...input, previousRequirement, successorRequirement, authority: Object.freeze({ ...input.authority }), rule: Object.freeze({ ...input.rule }), productScope: input.productScope ? Object.freeze({ ...input.productScope }) : undefined });
}
function exactInput(value, name) { if (!isObject(value) || !nonEmpty(value.namespace) || !nonEmpty(value.logicalId) || !nonEmpty(value.recordId) || !Number.isInteger(value.version) || value.version < 1) throw new CriterionCorrespondenceError('EXACT_REF_INVALID', `${name} must be an exact immutable record reference.`); return Object.freeze({ namespace: value.namespace.trim(), logicalId: value.logicalId.trim(), recordId: value.recordId.trim(), version: value.version }); }
function validateRequirement(record, name) { if (!record || record.logicalType !== 'requirement') throw new CriterionCorrespondenceError(`${name.toUpperCase()}_REQUIREMENT_INVALID`, `The ${name} exact reference must resolve to a requirement.`); }
function validateRule(rule) { if (!isObject(rule) || rule.id !== RULE_ID || rule.version !== RULE_VERSION || rule.approved !== true) throw new CriterionCorrespondenceError('RULE_INVALID', 'Criterion retention/replacement requires the exact approved correspondence rule; similarity is insufficient.'); }
function findCriterion(record, id) { return record.payload?.acceptanceCriteria?.find((entry) => entry?.id === id) ?? null; }
function ref(record) { return { namespace: record.namespace, logicalId: record.logicalId, recordId: record.currentRecordId ?? record.recordId, version: record.currentVersion ?? record.version }; }
function sameRef(left, right) { return left?.namespace === right?.namespace && left?.logicalId === right?.logicalId && left?.recordId === right?.recordId && left?.version === right?.version; }
function criterionNumber(id) { const match = /^AC-([1-9][0-9]*)-/u.exec(id); return match ? Number(match[1]) : Number.NaN; }
function validActor(value) { return isObject(value) && nonEmpty(value.kind) && nonEmpty(value.id); }
function nonEmpty(value) { return typeof value === 'string' && value.trim().length > 0; }
function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function sha256(value) { return createHash('sha256').update(value, 'utf8').digest('hex'); }
function canonicalJson(value) { if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value); if (typeof value === 'number') return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`; return `{${Object.entries(value).filter(([, child]) => child !== undefined).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => `${JSON.stringify(key)}:${canonicalJson(child)}`).join(',')}}`; }