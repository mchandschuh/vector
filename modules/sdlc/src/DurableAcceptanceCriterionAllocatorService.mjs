import {
  AcceptanceCriterionAllocatorService,
  boundedRetryDecision,
  createInitialAllocatorState,
  DEFAULT_MAX_RETRIES,
  MAX_MAX_RETRIES,
} from './AcceptanceCriterionAllocatorService.mjs';

const LOGICAL_TYPE = 'criterion-allocator';
const RECORD_KIND = 'system';

export class DurableAcceptanceCriterionAllocatorError extends Error {
  constructor(reasonCode, message) {
    super(message);
    this.name = 'DurableAcceptanceCriterionAllocatorError';
    this.code = `SDLC_CRITERION_ALLOCATOR_${reasonCode}`;
    this.reasonCode = reasonCode;
  }
}

export class DurableAcceptanceCriterionAllocatorService {
  constructor(records, pureAllocator = new AcceptanceCriterionAllocatorService()) {
    if (!records || typeof records.get !== 'function' || typeof records.create !== 'function' || typeof records.update !== 'function') {
      throw new DurableAcceptanceCriterionAllocatorError('RECORDS_FACADE_REQUIRED', 'Durable allocation requires the generic records façade.');
    }
    this.records = records;
    this.pureAllocator = pureAllocator;
  }

  async allocate(input, { namespace } = {}) {
    const normalized = normalizeRequest(input, namespace);
    const logicalId = allocatorLogicalId(normalized.productScope);
    let current = await this.readCurrent(logicalId, normalized.productScope.namespace);
    if (!current) return this.createOrRecover(normalized, logicalId);

    return this.allocateExisting(normalized, logicalId, current);
  }

  async allocateExisting(normalized, logicalId, current) {
    for (let attempt = 0; ; attempt += 1) {
      const candidate = this.pureAllocator.allocate({ ...normalized, allocatorState: current.payload });
      if (candidate.replayed) return durableResult(candidate, current, 'unchanged');
      try {
        const updated = await this.records.update(logicalId, {
          expectedVersion: current.currentVersion ?? current.version,
          title: `Acceptance criterion allocator: ${normalized.productScope.logicalId}`,
          summary: 'Durable product-scoped acceptance criterion allocation state.',
          payload: candidate.stateCandidate,
          changeReason: 'acceptance criterion allocation',
        }, normalized.productScope.namespace);
        return durableResult(candidate, updated, 'created');
      } catch (error) {
        if (!isVersionConflict(error)) throw error;
        const decision = boundedRetryDecision(attempt, current.payload.maxRetries ?? DEFAULT_MAX_RETRIES);
        if (!decision.retry) throw new DurableAcceptanceCriterionAllocatorError('CAS_RETRY_EXHAUSTED', 'Allocator state changed concurrently and the bounded retry budget was exhausted.');
        current = await this.readCurrent(logicalId, normalized.productScope.namespace);
        if (!current) return this.createOrRecover(normalized, logicalId);
      }
    }
  }

  async readCurrent(logicalId, namespace) {
    try {
      const record = await this.records.get(logicalId, namespace);
      if (record.logicalType !== LOGICAL_TYPE || record.recordKind !== RECORD_KIND || !record.payload) {
        throw new DurableAcceptanceCriterionAllocatorError('STATE_RECORD_INVALID', 'The allocator logical record has an incompatible generic record shape.');
      }
      return record;
    } catch (error) {
      if (isNotFound(error)) return null;
      throw error;
    }
  }

  async createOrRecover(normalized, logicalId) {
    const initial = createInitialAllocatorState(normalized.productScope, { maxRetries: normalized.maxRetries });
    const candidate = this.pureAllocator.allocate({ ...normalized, allocatorState: initial });
    try {
      const created = await this.records.create({
        namespace: normalized.productScope.namespace,
        logicalId,
        logicalType: LOGICAL_TYPE,
        recordKind: RECORD_KIND,
        title: `Acceptance criterion allocator: ${normalized.productScope.logicalId}`,
        summary: 'Durable product-scoped acceptance criterion allocation state.',
        payload: candidate.stateCandidate,
      });
      return durableResult(candidate, created, 'created');
    } catch (error) {
      if (!isCreateConflict(error)) throw error;
      const current = await this.readCurrent(logicalId, normalized.productScope.namespace);
      if (!current) throw new DurableAcceptanceCriterionAllocatorError('CREATE_RACE_UNRESOLVED', 'Allocator creation conflicted but the current state could not be read.');
      return this.allocateExisting(normalized, logicalId, current);
    }
  }
}

function normalizeRequest(input, namespace) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new DurableAcceptanceCriterionAllocatorError('INPUT_INVALID', 'Durable allocation input must be an object.');
  const productScope = input.productScope;
  if (!productScope || typeof productScope.namespace !== 'string' || typeof productScope.logicalId !== 'string' || !productScope.namespace.trim() || !productScope.logicalId.trim()) throw new DurableAcceptanceCriterionAllocatorError('PRODUCT_SCOPE_INVALID', 'productScope requires non-empty namespace and logicalId.');
  const normalizedScope = { namespace: productScope.namespace.trim(), logicalId: productScope.logicalId.trim() };
  if (namespace && namespace.trim() !== normalizedScope.namespace) throw new DurableAcceptanceCriterionAllocatorError('NAMESPACE_MISMATCH', 'productScope.namespace must equal the selected command namespace.');
  if (typeof input.statement !== 'string' || !input.statement.trim()) throw new DurableAcceptanceCriterionAllocatorError('STATEMENT_INVALID', 'statement must be non-empty.');
  if (typeof input.sourceIdempotencyKey !== 'string' || !input.sourceIdempotencyKey.trim()) throw new DurableAcceptanceCriterionAllocatorError('IDEMPOTENCY_KEY_INVALID', 'sourceIdempotencyKey must be non-empty.');
  const maxRetries = input.maxRetries ?? DEFAULT_MAX_RETRIES;
  if (!Number.isInteger(maxRetries) || maxRetries < 0 || maxRetries > MAX_MAX_RETRIES) throw new DurableAcceptanceCriterionAllocatorError('RETRY_POLICY_INVALID', `maxRetries must be an integer from 0 through ${MAX_MAX_RETRIES}.`);
  return Object.freeze({ productScope: Object.freeze(normalizedScope), statement: input.statement, sourceIdempotencyKey: input.sourceIdempotencyKey.trim(), maxRetries });
}

function durableResult(candidate, record, status) {
  return Object.freeze({
    ...candidate,
    status,
    persisted: true,
    record: Object.freeze({ namespace: record.namespace, logicalId: record.logicalId, recordId: record.currentRecordId ?? record.recordId, version: record.currentVersion ?? record.version }),
    stateCandidate: undefined,
  });
}

function allocatorLogicalId(scope) { return `criterion-allocator:${scope.namespace}:${scope.logicalId}`; }
function isNotFound(error) { return error?.code === 'NOT_FOUND'; }
function isVersionConflict(error) { return error?.code === 'VERSION_CONFLICT' || error?.reasonCode === 'VERSION_CONFLICT'; }
function isCreateConflict(error) { return error?.code === '23505' || error?.code === 'ALREADY_EXISTS' || error?.reasonCode === 'ALREADY_EXISTS'; }

export { allocatorLogicalId };
