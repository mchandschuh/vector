import { createHash } from 'node:crypto';
import { AcceptanceCriterionAllocatorService } from './AcceptanceCriterionAllocatorService.mjs';

const REQUIREMENT_TYPE = 'requirement';

export class AtomicCriterionRequirementMutationError extends Error {
  constructor(reasonCode, message) {
    super(message);
    this.name = 'AtomicCriterionRequirementMutationError';
    this.code = `SDLC_ATOMIC_CRITERION_${reasonCode}`;
    this.reasonCode = reasonCode;
  }
}

export class AtomicCriterionRequirementMutationService {
  constructor(records, mutationPlans, allocator = new AcceptanceCriterionAllocatorService()) {
    if (!records || typeof records.get !== 'function') throw new AtomicCriterionRequirementMutationError('RECORDS_FACADE_REQUIRED', 'Atomic mutation requires the generic records façade.');
    if (!mutationPlans || typeof mutationPlans.execute !== 'function') throw new AtomicCriterionRequirementMutationError('MUTATION_PLANS_REQUIRED', 'Atomic mutation requires the generic mutation-plan façade.');
    this.records = records;
    this.mutationPlans = mutationPlans;
    this.allocator = allocator;
  }

  async mutate(input, { namespace } = {}) {
    const normalized = normalizeInput(input, namespace);
    const allocatorLogicalId = `criterion-allocator:${normalized.productScope.namespace}:${normalized.productScope.logicalId}`;
    let productRecord;
    try {
      productRecord = await this.records.get(normalized.productScope.logicalId, normalized.productScope.namespace);
    } catch (error) {
      if (error?.code === 'NOT_FOUND') throw new AtomicCriterionRequirementMutationError('PRODUCT_INVALID', 'Atomic criterion mutation requires a product record.');
      throw error;
    }
    if (productRecord.logicalType !== 'product') throw new AtomicCriterionRequirementMutationError('PRODUCT_INVALID', 'Atomic criterion mutation requires a product record.');
    for (let attempt = 0; ; attempt += 1) {
      const allocatorRecord = await this.records.get(allocatorLogicalId, normalized.productScope.namespace);
      const candidate = this.allocator.allocate({ productScope: normalized.productScope, statement: normalized.statement, sourceIdempotencyKey: normalized.sourceIdempotencyKey, allocatorState: allocatorRecord.payload });
      const requirementLogicalId = stableRequirementLogicalId(normalized.productScope, normalized.sourceIdempotencyKey);
      const plan = createPlan(normalized, productRecord, allocatorLogicalId, allocatorRecord, candidate, requirementLogicalId);
      try {
        const receipt = await this.mutationPlans.execute(plan);
        return Object.freeze({ status: candidate.replayed ? 'unchanged' : 'created', persisted: true, replayed: candidate.replayed, criterion: candidate.allocation, requirement: { namespace: normalized.productScope.namespace, logicalId: requirementLogicalId }, allocator: { namespace: normalized.productScope.namespace, logicalId: allocatorLogicalId }, receipt });
      } catch (error) {
        if (error?.code === 'MUTATION_PLAN_CONFLICT') throw new AtomicCriterionRequirementMutationError('IDEMPOTENCY_CONFLICT', 'The source key was already used for different atomic criterion content.');
        if (error?.code !== 'VERSION_CONFLICT') throw error;
        const maxRetries = allocatorRecord.payload?.maxRetries ?? 3;
        if (attempt >= maxRetries) throw new AtomicCriterionRequirementMutationError('VERSION_CONFLICT', 'The allocator state is stale and the bounded retry budget was exhausted.');
      }
    }
  }
}

function createPlan(normalized, productRecord, allocatorLogicalId, allocatorRecord, candidate, requirementLogicalId) {
  return {
    idempotency: { namespace: normalized.productScope.namespace, sourceAuthority: 'sdlc-atomic-criterion-requirement', key: normalized.sourceIdempotencyKey, canonicalPlanFingerprint: digest({ productScope: normalized.productScope, statement: normalized.statement, requirementKind: normalized.requirementKind, productVersion: productRecord.currentVersion }) },
    operations: [
      { op: 'create-record', ref: 'requirement', input: { namespace: normalized.productScope.namespace, logicalType: REQUIREMENT_TYPE, recordKind: 'internal', logicalId: requirementLogicalId, title: normalized.title, payload: { kind: normalized.requirementKind, status: 'draft', acceptanceCriteria: [{ id: candidate.allocation.criterionId, statement: normalized.statement }] } } },
      { op: 'update-record', ref: 'allocator', namespace: normalized.productScope.namespace, logicalId: allocatorLogicalId, input: { expectedVersion: allocatorRecord.currentVersion, payload: candidate.stateCandidate, changeReason: 'atomic criterion allocation plus requirement mutation' } },
      { op: 'create-relationship', ref: 'product-decomposes-requirement', input: { namespace: normalized.productScope.namespace, predicate: 'decomposes', category: 'logical', source: { namespace: normalized.productScope.namespace, logicalId: productRecord.logicalId, recordId: productRecord.currentRecordId, version: productRecord.currentVersion }, target: { ref: 'requirement' }, actorId: normalized.actorId, reason: 'Atomic product-scoped criterion requirement mutation.' } },
    ],
  };
}

function normalizeInput(input, namespace) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new AtomicCriterionRequirementMutationError('INPUT_INVALID', 'Atomic criterion mutation input must be an object.');
  const productScope = input.productScope;
  if (!productScope || typeof productScope.namespace !== 'string' || typeof productScope.logicalId !== 'string' || !productScope.namespace.trim() || !productScope.logicalId.trim()) throw new AtomicCriterionRequirementMutationError('PRODUCT_SCOPE_INVALID', 'productScope requires namespace and logicalId.');
  const normalizedScope = { namespace: productScope.namespace.trim(), logicalId: productScope.logicalId.trim() };
  if (namespace && namespace.trim() !== normalizedScope.namespace) throw new AtomicCriterionRequirementMutationError('NAMESPACE_MISMATCH', 'productScope.namespace must equal the selected namespace.');
  if (typeof input.statement !== 'string' || !input.statement.trim()) throw new AtomicCriterionRequirementMutationError('STATEMENT_INVALID', 'statement must be non-empty.');
  if (typeof input.sourceIdempotencyKey !== 'string' || !input.sourceIdempotencyKey.trim()) throw new AtomicCriterionRequirementMutationError('IDEMPOTENCY_KEY_INVALID', 'sourceIdempotencyKey must be non-empty.');
  return Object.freeze({ productScope: Object.freeze(normalizedScope), statement: input.statement.trim(), sourceIdempotencyKey: input.sourceIdempotencyKey.trim(), requirementKind: input.requirementKind ?? 'functional', title: input.title?.trim() || 'Atomic acceptance criterion requirement', actorId: input.actorId?.trim() || 'sdlc-service' });
}

function digest(value) { return `sha256:${createHash('sha256').update(canonicalJson(value)).digest('hex')}`; }
function stableRequirementLogicalId(productScope, sourceIdempotencyKey) {
  const identity = canonicalJson({ namespace: productScope.namespace, logicalId: productScope.logicalId, sourceIdempotencyKey });
  return `requirement-${createHash('sha256').update(identity).digest('hex').slice(0, 32)}`;
}
function canonicalJson(value) { if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value); if (typeof value === 'number') return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`; return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => `${JSON.stringify(key)}:${canonicalJson(child)}`).join(',')}}`; }