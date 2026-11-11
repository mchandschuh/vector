import { createHash } from 'node:crypto';

const ID_PATTERN = /^AC-[1-9][0-9]*-[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_STATEMENT_LENGTH = 2_000;
const MAX_SLUG_LENGTH = 48;
export const ALLOCATOR_STATE_KIND = 'criterion-allocator-state';
export const ALLOCATION_POLICY_VERSION = 'phase09-criterion-allocator@1.0.0';
export const DEFAULT_MAX_RETRIES = 3;
export const MAX_MAX_RETRIES = 8;

export class AcceptanceCriterionAllocatorError extends Error {
  constructor(reasonCode, message) {
    super(message);
    this.name = 'AcceptanceCriterionAllocatorError';
    this.code = `SDLC_CRITERION_ALLOCATOR_${reasonCode}`;
    this.reasonCode = reasonCode;
  }
}

export function createInitialAllocatorState(productScope, options = {}) {
  const normalizedScope = normalizeScope(productScope);
  const allocationPolicyVersion = options.allocationPolicyVersion ?? ALLOCATION_POLICY_VERSION;
  const maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
  if (allocationPolicyVersion !== ALLOCATION_POLICY_VERSION) fail('POLICY_VERSION_INVALID', 'allocationPolicyVersion is not supported.');
  validateMaxRetries(maxRetries);
  return Object.freeze({
    kind: ALLOCATOR_STATE_KIND,
    productScope: Object.freeze(normalizedScope),
    nextNumber: 1,
    allocationPolicyVersion,
    maxRetries,
    allocations: Object.freeze([]),
  });
}

export function boundedRetryDecision(attempt, maxRetries) {
  validateMaxRetries(maxRetries);
  if (!Number.isInteger(attempt) || attempt < 0) fail('RETRY_ATTEMPT_INVALID', 'retry attempt must be a non-negative integer.');
  return Object.freeze({
    retry: attempt < maxRetries,
    attempt,
    maxRetries,
    reasonCode: attempt < maxRetries ? 'VERSION_CONFLICT_RETRY' : 'CAS_RETRY_EXHAUSTED',
  });
}

/**
 * Contract allocator. It computes a deterministic candidate transition from a
 * closed allocator state; P9-13.3 owns generic-record persistence and CAS.
 */
export class AcceptanceCriterionAllocatorService {
  allocate(input) {
    const normalized = normalizeInput(input);
    const requestDigest = digest({ productScope: normalized.productScope, statement: normalized.statement });
    const state = normalizeState(normalized.allocatorState, normalized.productScope);
    const replay = state.allocations.find((entry) => entry.sourceIdempotencyKey === normalized.sourceIdempotencyKey);

    if (replay) {
      if (replay.requestDigest !== requestDigest) {
        throw new AcceptanceCriterionAllocatorError('IDEMPOTENCY_CONFLICT', 'The source idempotency key already names different criterion content.');
      }
      return result({ normalized, requestDigest, allocation: allocationFromState(replay, normalized.statement), state, replayed: true });
    }

    const criterionId = `AC-${state.nextNumber}-${slug(normalized.statement)}`;
    if (!ID_PATTERN.test(criterionId) || state.allocations.some((entry) => entry.criterionId === criterionId)) {
      throw new AcceptanceCriterionAllocatorError('IDENTITY_COLLISION', `The generated criterion identity '${criterionId}' is already allocated.`);
    }

    const allocation = Object.freeze({
      criterionId,
      statement: normalized.statement,
      sourceIdempotencyKey: normalized.sourceIdempotencyKey,
      requestDigest,
      semanticStatus: 'unfinalized',
    });
    const nextState = Object.freeze({
      kind: ALLOCATOR_STATE_KIND,
      productScope: Object.freeze({ ...state.productScope }),
      nextNumber: state.nextNumber + 1,
      allocationPolicyVersion: state.allocationPolicyVersion,
      maxRetries: state.maxRetries,
      allocations: Object.freeze([...state.allocations, Object.freeze({
        criterionId,
        sourceIdempotencyKey: normalized.sourceIdempotencyKey,
        requestDigest,
      })]),
    });
    return result({ normalized, requestDigest, allocation, state: nextState, replayed: false });
  }
}

function normalizeInput(input) {
  if (!isObject(input)) fail('INPUT_INVALID', 'Allocator input must be an object.');
  const productScope = normalizeScope(input.productScope);
  const statement = normalizeStatement(input.statement);
  if (typeof input.sourceIdempotencyKey !== 'string' || !input.sourceIdempotencyKey.trim()) fail('IDEMPOTENCY_KEY_INVALID', 'sourceIdempotencyKey must be non-empty.');
  if (!isObject(input.allocatorState)) fail('STATE_INVALID', 'allocatorState must be an object.');
  return Object.freeze({ productScope, statement, sourceIdempotencyKey: input.sourceIdempotencyKey.trim(), allocatorState: input.allocatorState });
}

function normalizeState(state, productScope) {
  const stateScope = normalizeScope(state.productScope);
  if (scopeKey(stateScope) !== scopeKey(productScope)) fail('PRODUCT_SCOPE_MISMATCH', 'allocatorState.productScope must equal the requested product scope.');
  if (!Number.isInteger(state.nextNumber) || state.nextNumber < 1) fail('STATE_INVALID', 'allocatorState.nextNumber must be a positive integer.');
  if (state.kind !== undefined && state.kind !== ALLOCATOR_STATE_KIND) fail('STATE_INVALID', `allocatorState.kind must be '${ALLOCATOR_STATE_KIND}'.`);
  const allocationPolicyVersion = state.allocationPolicyVersion ?? ALLOCATION_POLICY_VERSION;
  if (allocationPolicyVersion !== ALLOCATION_POLICY_VERSION) fail('POLICY_VERSION_INVALID', 'allocatorState.allocationPolicyVersion is not supported.');
  const maxRetries = state.maxRetries ?? DEFAULT_MAX_RETRIES;
  validateMaxRetries(maxRetries);
  if (!Array.isArray(state.allocations)) fail('STATE_INVALID', 'allocatorState.allocations must be an array.');

  const ids = new Set();
  const keys = new Set();
  let maximum = 0;
  const allocations = state.allocations.map((entry) => {
    if (!isObject(entry) || typeof entry.criterionId !== 'string' || !ID_PATTERN.test(entry.criterionId) || typeof entry.sourceIdempotencyKey !== 'string' || !entry.sourceIdempotencyKey.trim() || typeof entry.requestDigest !== 'string' || !/^sha256:[0-9a-f]{64}$/.test(entry.requestDigest)) fail('STATE_INVALID', 'Every allocator allocation must contain a unique criterionId, sourceIdempotencyKey, and requestDigest.');
    if (ids.has(entry.criterionId) || keys.has(entry.sourceIdempotencyKey)) fail('STATE_INVALID', 'allocatorState allocations must not duplicate criterion IDs or source idempotency keys.');
    ids.add(entry.criterionId); keys.add(entry.sourceIdempotencyKey);
    maximum = Math.max(maximum, Number(entry.criterionId.match(/^AC-([1-9][0-9]*)-/)?.[1] ?? 0));
    return Object.freeze({ criterionId: entry.criterionId, sourceIdempotencyKey: entry.sourceIdempotencyKey.trim(), requestDigest: entry.requestDigest });
  });
  if (state.nextNumber <= maximum) fail('STATE_INVALID', 'allocatorState.nextNumber must be greater than every previously allocated number.');
  return Object.freeze({ kind: ALLOCATOR_STATE_KIND, productScope: Object.freeze(productScope), nextNumber: state.nextNumber, allocationPolicyVersion, maxRetries, allocations: Object.freeze(allocations) });
}

function result({ normalized, requestDigest, allocation, state, replayed }) {
  return Object.freeze({
    status: 'allocated',
    persisted: false,
    replayed,
    productScope: Object.freeze({ ...normalized.productScope }),
    allocatorLogicalId: `criterion-allocator:${normalized.productScope.namespace}:${normalized.productScope.logicalId}`,
    allocation: Object.freeze({ ...allocation }),
    requestDigest,
    semanticStatus: 'unfinalized',
    stateCandidate: state,
  });
}

function allocationFromState(entry, statement) {
  return Object.freeze({ criterionId: entry.criterionId, statement, sourceIdempotencyKey: entry.sourceIdempotencyKey, requestDigest: entry.requestDigest, semanticStatus: 'unfinalized' });
}

function normalizeScope(scope) {
  if (!isObject(scope) || typeof scope.namespace !== 'string' || !scope.namespace.trim() || typeof scope.logicalId !== 'string' || !scope.logicalId.trim()) fail('PRODUCT_SCOPE_INVALID', 'productScope requires non-empty namespace and logicalId.');
  return { namespace: scope.namespace.trim(), logicalId: scope.logicalId.trim() };
}

function normalizeStatement(statement) {
  if (typeof statement !== 'string' || !statement.trim()) fail('STATEMENT_INVALID', 'statement must be non-empty.');
  const value = statement.trim().replace(/\s+/g, ' ');
  if (value.length > MAX_STATEMENT_LENGTH) fail('STATEMENT_INVALID', `statement must be at most ${MAX_STATEMENT_LENGTH} characters.`);
  return value;
}

function slug(statement) {
  const value = statement.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, MAX_SLUG_LENGTH).replace(/-+$/g, '');
  return value || 'criterion';
}

function scopeKey(scope) { return `${scope.namespace}\u0000${scope.logicalId}`; }
function digest(value) { return `sha256:${createHash('sha256').update(canonicalJson(value)).digest('hex')}`; }
function canonicalJson(value) {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  return `{${Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(',')}}`;
}
function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function validateMaxRetries(value) { if (!Number.isInteger(value) || value < 0 || value > MAX_MAX_RETRIES) fail('RETRY_POLICY_INVALID', `maxRetries must be an integer from 0 through ${MAX_MAX_RETRIES}.`); }
function fail(reasonCode, message) { throw new AcceptanceCriterionAllocatorError(reasonCode, message); }

export const acceptanceCriterionAllocatorSchema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'SDLC acceptance criterion allocation input',
  description: 'Closed deterministic contract for proposing one product-scoped acceptance criterion identity without persistence, approval, readiness, traceability, or concurrency authority.',
  type: 'object',
  additionalProperties: false,
  required: ['productScope', 'statement', 'sourceIdempotencyKey', 'allocatorState'],
  properties: {
    productScope: {
      type: 'object', additionalProperties: false,
      description: 'Immutable product scope independent of mutable product-record versions.',
      required: ['namespace', 'logicalId'],
      properties: {
        namespace: { type: 'string', minLength: 1, description: 'Namespace containing the product logical record.' },
        logicalId: { type: 'string', minLength: 1, description: 'Stable product logical identity; version is deliberately excluded from scope.' },
      },
    },
    statement: { type: 'string', minLength: 1, maxLength: MAX_STATEMENT_LENGTH, description: 'Human-readable criterion statement used for deterministic slug readability; it is not semantic approval.' },
    sourceIdempotencyKey: { type: 'string', minLength: 1, description: 'Stable caller retry identity for this exact scope and statement.' },
    allocatorState: {
      type: 'object', additionalProperties: false,
      description: 'Caller-supplied contract state; durable CAS persistence is owned by P9-13.',
      required: ['productScope', 'nextNumber', 'allocations'],
      properties: {
        productScope: {
          type: 'object', additionalProperties: false,
          description: 'Scope owned by this allocator state.',
          required: ['namespace', 'logicalId'],
          properties: {
            namespace: { type: 'string', minLength: 1, description: 'Namespace of the allocator product scope.' },
            logicalId: { type: 'string', minLength: 1, description: 'Logical product identity of the allocator scope.' },
          },
        },
        nextNumber: { type: 'integer', minimum: 1, description: 'Next unused positive criterion number; it must exceed every allocated number.' },
        allocations: {
          type: 'array', description: 'Historical allocations retained so numbers are never reused.',
          items: {
            type: 'object', additionalProperties: false,
            required: ['criterionId', 'sourceIdempotencyKey', 'requestDigest'],
            properties: {
              criterionId: { type: 'string', pattern: '^AC-[1-9][0-9]*-[a-z0-9]+(?:-[a-z0-9]+)*$', description: 'Previously allocated stable criterion identity.' },
              sourceIdempotencyKey: { type: 'string', minLength: 1, description: 'Retry identity that created this allocation.' },
              requestDigest: { type: 'string', pattern: '^sha256:[0-9a-f]{64}$', description: 'Canonical digest of the product scope and criterion statement.' },
            },
          },
        },
      },
    },
  },
  examples: [{ productScope: { namespace: 'team', logicalId: 'product-hello' }, statement: 'The application renders Hello World without an error.', sourceIdempotencyKey: 'criterion-hello-1', allocatorState: { productScope: { namespace: 'team', logicalId: 'product-hello' }, nextNumber: 1, allocations: [] } }],
  'x-negativeExamples': [
    { name: 'missing-product-scope-id', data: { productScope: { namespace: 'team' }, statement: 'Works.', sourceIdempotencyKey: 'key-1', allocatorState: { productScope: { namespace: 'team', logicalId: 'product-a' }, nextNumber: 1, allocations: [] } }, reason: 'A product scope requires both namespace and logicalId.' },
    { name: 'invalid-next-number', data: { productScope: { namespace: 'team', logicalId: 'product-a' }, statement: 'Works.', sourceIdempotencyKey: 'key-1', allocatorState: { productScope: { namespace: 'team', logicalId: 'product-a' }, nextNumber: 0, allocations: [] } }, reason: 'nextNumber must be a positive integer.' },
    { name: 'unknown-field', data: { productScope: { namespace: 'team', logicalId: 'product-a' }, statement: 'Works.', sourceIdempotencyKey: 'key-1', unexpected: true, allocatorState: { productScope: { namespace: 'team', logicalId: 'product-a' }, nextNumber: 1, allocations: [] } }, reason: 'The closed input rejects unknown properties.' },
  ],
};