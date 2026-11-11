import { createHash } from 'node:crypto';

const REQUIREMENT_TYPE = 'requirement';
const PRODUCT_TYPE = 'product';
const EXTENSION = 'sdlc.requirement-finalization';
const CRITERION_ID = /^AC-[1-9][0-9]*-[a-z0-9]+(?:-[a-z0-9]+)*$/u;

export class RequirementFinalizationError extends Error {
  constructor(reasonCode, message) {
    super(message);
    this.name = 'RequirementFinalizationError';
    this.code = `SDLC_REQUIREMENT_FINALIZATION_${reasonCode}`;
    this.reasonCode = reasonCode;
  }
}

export class RequirementFinalizationService {
  constructor(records, mutationPlans) {
    if (!records || typeof records.getHistory !== 'function') throw new RequirementFinalizationError('RECORDS_FACADE_REQUIRED', 'Requirement finalization requires the generic records history façade.');
    if (!mutationPlans || typeof mutationPlans.execute !== 'function') throw new RequirementFinalizationError('MUTATION_PLANS_REQUIRED', 'Requirement finalization requires the generic mutation-plan façade.');
    this.records = records;
    this.mutationPlans = mutationPlans;
  }

  async finalize(input, { namespace } = {}) {
    const normalized = normalizeInput(input, namespace);
    const requirement = await this.exact(normalized.requirementRef, 'requirement');
    const product = await this.exact(normalized.productRef, 'product');
    if (!requirement || requirement.logicalType !== REQUIREMENT_TYPE) throw new RequirementFinalizationError('REQUIREMENT_INVALID', 'The exact requirement ref must resolve to a requirement version.');
    if (!product || product.logicalType !== PRODUCT_TYPE) throw new RequirementFinalizationError('PRODUCT_INVALID', 'The exact product ref must resolve to a product version.');
    const currentProduct = await this.current(product.logicalId, product.namespace);
    if (!currentProduct || !sameRef(ref(currentProduct), normalized.productRef)) throw new RequirementFinalizationError('PRODUCT_STALE', 'The product ref must identify the current product version.');
    const currentRequirement = await this.current(requirement.logicalId, requirement.namespace);
    const requestDigest = digest({ requirement: normalized.requirementRef, product: normalized.productRef, criteria: normalized.criteria, invariants: normalized.invariants, sourceRefs: normalized.sourceRefs, authority: normalized.authority, finalizationPolicy: normalized.finalizationPolicy });
    const priorFinalization = currentRequirement?.payload?.extensions?.[EXTENSION];
    if (priorFinalization?.sourceIdempotencyKey === normalized.sourceIdempotencyKey) {
      if (priorFinalization.finalizationDigest !== requestDigest) throw new RequirementFinalizationError('IDEMPOTENCY_CONFLICT', 'The finalization source key was already used for different content.');
      return Object.freeze({ status: 'unchanged', persisted: true, replayed: true, authoritative: true, requirement: ref(currentRequirement) });
    }
    if (!currentRequirement || !sameRef(ref(currentRequirement), normalized.requirementRef)) throw new RequirementFinalizationError('REQUIREMENT_STALE', 'The requirement ref must identify the current requirement version.');
    await this.validateSources(normalized.sourceRefs);
    await this.validateCriteria(currentProduct, normalized.criteria);

    const payload = {
      ...structuredClone(requirement.payload ?? {}),
      status: 'approved',
      acceptanceCriteria: normalized.criteria,
      ...(normalized.invariants ? { invariants: normalized.invariants } : {}),
      extensions: {
        ...structuredClone(requirement.payload?.extensions ?? {}),
        [EXTENSION]: {
          predecessor: normalized.requirementRef,
          product: normalized.productRef,
          sourceRefs: normalized.sourceRefs,
          authority: normalized.authority,
          finalizationPolicy: normalized.finalizationPolicy,
          sourceIdempotencyKey: normalized.sourceIdempotencyKey,
          finalizationDigest: requestDigest,
        },
      },
    };
    const plan = {
      idempotency: { namespace: normalized.requirementRef.namespace, sourceAuthority: 'sdlc-requirement-finalization', key: normalized.sourceIdempotencyKey, canonicalPlanFingerprint: requestDigest },
      operations: [{ op: 'update-record', ref: 'requirement-successor', namespace: normalized.requirementRef.namespace, logicalId: normalized.requirementRef.logicalId, input: { expectedVersion: normalized.requirementRef.version, payload, changeReason: 'deterministic requirement finalization' } }],
    };
    let receipt;
    try { receipt = await this.mutationPlans.execute(plan); } catch (error) {
      if (error?.code === 'MUTATION_PLAN_CONFLICT') throw new RequirementFinalizationError('IDEMPOTENCY_CONFLICT', 'The finalization source key was already used for different content.');
      if (error?.code === 'VERSION_CONFLICT') throw new RequirementFinalizationError('VERSION_CONFLICT', 'The requirement changed before finalization and must be re-read.');
      throw error;
    }
    const successor = receipt.operationReceipts.find((entry) => entry.ref === 'requirement-successor');
    return Object.freeze({ status: 'finalized', persisted: true, authoritative: true, requirement: { namespace: normalized.requirementRef.namespace, logicalId: normalized.requirementRef.logicalId, predecessor: normalized.requirementRef, successorRecordId: successor?.resultId, successorVersion: normalized.requirementRef.version + 1 }, receipt });
  }

  async exact(expected, name) {
    const history = await this.records.getHistory(expected.logicalId, expected.namespace).catch((error) => { if (error?.code === 'NOT_FOUND') return []; throw error; });
    const record = history.find((entry) => sameRef(ref(entry), expected));
    if (!record && name === 'requirement') throw new RequirementFinalizationError('REQUIREMENT_NOT_FOUND', 'The exact requirement version was not found.');
    if (!record && name === 'product') throw new RequirementFinalizationError('PRODUCT_NOT_FOUND', 'The exact product version was not found.');
    return record;
  }

  async current(logicalId, namespace) { try { const history = await this.records.getHistory(logicalId, namespace); const current = history.find((record) => record.isCurrent); if (current) return current; if (typeof this.records.get === 'function') return this.records.get(logicalId, namespace); return null; } catch (error) { if (error?.code === 'NOT_FOUND') return null; throw error; } }

  async validateSources(sourceRefs) { for (const source of sourceRefs) { const record = await this.exact(source, 'source').catch((error) => { if (error?.reasonCode === 'REQUIREMENT_NOT_FOUND' || error?.reasonCode === 'PRODUCT_NOT_FOUND') return null; throw error; }); if (!record) throw new RequirementFinalizationError('SOURCE_NOT_FOUND', 'Every source ref must resolve to an immutable record version.'); } }

  async validateCriteria(product, criteria) {
    const allocatorId = `criterion-allocator:${product.namespace}:${product.logicalId}`;
    const allocator = await this.current(allocatorId, product.namespace);
    if (!allocator || allocator.logicalType !== 'criterion-allocator') throw new RequirementFinalizationError('ALLOCATOR_MISSING', 'The product-scoped criterion allocator is required for finalization.');
    const allocated = new Set((allocator.payload?.allocations ?? []).map((entry) => entry.criterionId));
    if (criteria.some((entry) => !allocated.has(entry.id))) throw new RequirementFinalizationError('CRITERION_NOT_ALLOCATED', 'Every finalization criterion must already exist in the product allocator history.');
  }
}

function normalizeInput(input, namespace) {
  if (!isObject(input)) fail('INPUT_INVALID', 'Requirement finalization input must be an object.');
  const requirementRef = exactRef(input.requirementRef, 'requirementRef');
  const productRef = exactRef(input.productRef, 'productRef');
  if (requirementRef.namespace !== productRef.namespace || (namespace && requirementRef.namespace !== namespace)) fail('NAMESPACE_MISMATCH', 'Requirement and product refs must share the selected namespace.');
  if (!nonEmpty(input.sourceIdempotencyKey)) fail('IDEMPOTENCY_KEY_INVALID', 'sourceIdempotencyKey must be non-empty.');
  if (!validAuthority(input.authority)) fail('AUTHORITY_INVALID', 'Finalization authority must be a human or adopted policy authority; agents are not finalizers.');
  if (!Array.isArray(input.sourceRefs) || input.sourceRefs.length === 0) fail('SOURCE_REFS_REQUIRED', 'At least one exact source ref is required.');
  const sourceRefs = input.sourceRefs.map((value) => exactRef(value, 'sourceRefs')).sort(compareRef);
  const criteria = normalizeCriteria(input.criteria);
  const invariants = input.invariants === undefined ? undefined : normalizeInvariants(input.invariants);
  const finalizationPolicy = input.finalizationPolicy?.trim() || 'phase09-requirement-finalization@1.0.0';
  return { requirementRef, productRef, sourceIdempotencyKey: input.sourceIdempotencyKey.trim(), authority: { kind: input.authority.kind, id: input.authority.id.trim() }, sourceRefs, criteria, invariants, finalizationPolicy };
}
function normalizeCriteria(value) { if (!Array.isArray(value) || value.length === 0) fail('CRITERIA_REQUIRED', 'At least one finalization criterion is required.'); const criteria = value.map((entry) => { if (!isObject(entry) || !CRITERION_ID.test(entry.id ?? '') || !nonEmpty(entry.statement)) fail('CRITERION_INVALID', 'Every finalization criterion requires an AC-* ID and statement.'); return { id: entry.id, statement: entry.statement.trim(), ...(entry.status ? { status: entry.status } : {}) }; }); if (new Set(criteria.map((entry) => entry.id)).size !== criteria.length) fail('CRITERION_DUPLICATE', 'Finalization criteria must be unique.'); return criteria.sort((left, right) => left.id.localeCompare(right.id)); }
function normalizeInvariants(value) { if (!Array.isArray(value) || value.some((entry) => !isObject(entry) || !nonEmpty(entry.id) || !nonEmpty(entry.statement))) fail('INVARIANTS_INVALID', 'Every invariant requires an id and statement.'); return value.map((entry) => ({ id: entry.id, statement: entry.statement.trim() })).sort((left, right) => left.id.localeCompare(right.id)); }
function exactRef(value, name) { if (!isObject(value) || !nonEmpty(value.namespace) || !nonEmpty(value.logicalId) || !nonEmpty(value.recordId) || !Number.isInteger(value.version) || value.version < 1) fail('EXACT_REF_INVALID', `${name} must be an exact immutable record reference.`); return { namespace: value.namespace.trim(), logicalId: value.logicalId.trim(), recordId: value.recordId.trim(), version: value.version }; }
function validAuthority(value) { return isObject(value) && ['human', 'policy'].includes(value.kind) && nonEmpty(value.id); }
function ref(record) { return { namespace: record.namespace, logicalId: record.logicalId, recordId: record.currentRecordId ?? record.recordId, version: record.currentVersion ?? record.version }; }
function sameRef(left, right) { return left?.namespace === right?.namespace && left?.logicalId === right?.logicalId && left?.recordId === right?.recordId && left?.version === right?.version; }
function compareRef(left, right) { return `${left.namespace}\u0000${left.logicalId}\u0000${left.recordId}\u0000${left.version}`.localeCompare(`${right.namespace}\u0000${right.logicalId}\u0000${right.recordId}\u0000${right.version}`); }
function fail(reasonCode, message) { throw new RequirementFinalizationError(reasonCode, message); }
function nonEmpty(value) { return typeof value === 'string' && value.trim().length > 0; }
function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function digest(value) { return `sha256:${createHash('sha256').update(canonicalJson(value), 'utf8').digest('hex')}`; }
function canonicalJson(value) { if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value); if (typeof value === 'number') return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`; return `{${Object.entries(value).filter(([, child]) => child !== undefined).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => `${JSON.stringify(key)}:${canonicalJson(child)}`).join(',')}}`; }