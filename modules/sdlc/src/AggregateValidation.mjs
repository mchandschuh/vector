import { normalizeAggregateError } from './AggregateCommandContract.mjs';
import { featureAggregateInputSchema, featureBatchInputSchema, normalizeFeatureAggregateInput, normalizeFeatureBatchInput } from './FeatureAggregatePolicy.mjs';
import { createAggregateSchemaValidator } from './AggregateSchemaValidator.mjs';

const DRAFT_2020_12 = 'https://json-schema.org/draft/2020-12/schema';
const AGGREGATE_KINDS = Object.freeze(['repository-bootstrap', 'feature-create', 'feature-create-batch']);
const EXACT_REF_KEYS = Object.freeze(['namespace', 'logicalId', 'recordId', 'version']);
const AUTHORITY_CLAIM_KEYS = new Set(['approved', 'accepted', 'finalized', 'executed', 'evidence', 'approval', 'acceptance']);

const text = (description, maxLength = 2000) => ({ type: 'string', minLength: 1, maxLength, description });

const repositoryPayloadSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['canonicalUrl', 'objectFormat'],
  description: 'Repository identity facts accepted by repository bootstrap; this input does not clone, initialize, or inspect a repository.',
  properties: {
    canonicalUrl: { type: 'string', format: 'uri', description: 'Canonical URI identifying the repository independently of mirrors.', examples: ['https://example.invalid/team/project.git'] },
    objectFormat: { type: 'string', enum: ['sha1', 'sha256', 'other'], description: 'Git object identifier algorithm used by the repository.' },
    aliases: { type: 'array', description: 'Optional bounded alternative repository names or URIs.', items: text('Alternative repository identity label.', 500) },
    defaultBranch: { type: 'string', minLength: 1, maxLength: 255, description: 'Optional explicitly supplied default branch name; no branch observation is performed.' },
    provider: { type: 'string', minLength: 1, maxLength: 255, description: 'Optional repository hosting provider or source authority label.' },
  },
};

const draftRecordSchema = (description, payloadSchema) => ({
  type: 'object',
  additionalProperties: false,
  required: ['logicalId', 'title', 'payload'],
  description,
  properties: {
    logicalId: { type: 'string', minLength: 1, maxLength: 500, description: 'Stable logical identity for the draft record.' },
    title: { type: 'string', minLength: 1, maxLength: 500, description: 'Human-readable title for the draft record.' },
    payload: payloadSchema,
  },
});

const productBoundarySchema = {
  type: 'object',
  additionalProperties: false,
  required: ['intendedUsers', 'desiredOutcome', 'v1Inclusions', 'explicitExclusions', 'authority', 'repositoryDisposition'],
  description: 'Complete product boundary supplied by the caller; the validator never synthesizes authority or scope facts.',
  properties: {
    intendedUsers: { type: 'array', minItems: 1, description: 'Explicit intended user groups.', items: { type: 'object', additionalProperties: false, required: ['id', 'description'], description: 'One intended user group.', properties: { id: text('Stable intended-user identifier.', 200), description: text('Intended-user explanation.', 1000) } } },
    desiredOutcome: { type: 'object', additionalProperties: false, required: ['statement', 'observableResult'], description: 'Desired product outcome.', properties: { statement: text('Desired outcome statement.', 1000), observableResult: text('Observable result for the desired outcome.', 1000) } },
    v1Inclusions: { type: 'array', minItems: 1, description: 'Explicit capabilities included in the first product scope.', items: { type: 'object', additionalProperties: false, required: ['id', 'description'], description: 'One included capability.', properties: { id: text('Stable inclusion identifier.', 200), description: text('Included capability explanation.', 1000) } } },
    explicitExclusions: { type: 'array', description: 'Explicit capabilities excluded from the first product scope.', items: { type: 'object', additionalProperties: false, required: ['id', 'description'], description: 'One excluded capability.', properties: { id: text('Stable exclusion identifier.', 200), description: text('Excluded capability explanation.', 1000) } } },
    authority: { type: 'object', additionalProperties: false, required: ['kind', 'id'], description: 'Attributed authority accountable for the product boundary; presence is not an approval claim.', properties: { kind: text('Authority kind recorded as supplied.', 100), id: text('Authority identity recorded as supplied.', 500) } },
    repositoryDisposition: { type: 'object', additionalProperties: false, required: ['state'], description: 'Explicit repository scope disposition for the product boundary.', properties: { state: { type: 'string', enum: ['unbound', 'bound'], description: 'Whether the product is repo-less or bound to one repository.' }, repository: { description: 'Exact existing repository reference or the approved symbolic reference to the repository operation in this aggregate.', oneOf: [{ type: 'object', additionalProperties: false, required: ['namespace', 'logicalId', 'recordId', 'version'], description: 'Exact repository reference required for an existing bound repository.', properties: { namespace: text('Namespace containing the repository.'), logicalId: text('Logical repository identity.'), recordId: text('Immutable repository version identity.'), version: { type: 'integer', minimum: 1, description: 'Positive repository version.' } } }, { type: 'object', additionalProperties: false, required: ['$planRef'], description: 'Symbolic repository reference resolved only by the trusted aggregate mutation plan.', properties: { $planRef: { const: 'repository', description: 'Trusted repository create-operation alias; it is not a persisted reference.' } } }] }, branch: text('Explicit repository branch for a bound disposition.', 255) } },
  },
};

const repositoryBootstrapInputSchema = {
  $schema: DRAFT_2020_12,
  title: 'SDLC repository bootstrap aggregate input',
  description: 'Closed repository registration input with an optional complete draft product boundary. It contains no clone, branch-observation, application, execution, or Workflow authority request.',
  type: 'object',
  additionalProperties: false,
  required: ['repository'],
  properties: {
    repository: draftRecordSchema('New repository identity draft.', repositoryPayloadSchema),
    product: draftRecordSchema('Optional new product boundary draft associated with the repository through a symbolic plan reference.', { type: 'object', additionalProperties: false, required: ['kind', 'status', 'productBoundary'], description: 'Product payload owned by the product schema.', properties: { kind: { type: 'string', enum: ['digital', 'service', 'platform', 'internal', 'other'], description: 'Product classification.' }, status: { const: 'draft', description: 'Bootstrap creates only a draft product.' }, productBoundary: productBoundarySchema } }),
  },
  examples: [{ repository: { logicalId: 'repository.portal', title: 'Portal repository', payload: { canonicalUrl: 'https://example.invalid/portal.git', objectFormat: 'sha256' } } }],
  'x-negativeExamples': [
    { name: 'repository-authority-claim', data: { repository: { logicalId: 'repository.portal', title: 'Portal', payload: { canonicalUrl: 'https://example.invalid/portal.git', objectFormat: 'sha256' } }, approved: true }, reason: 'The aggregate envelope is closed and does not accept approval authority.' },
    { name: 'repository-unknown-payload', data: { repository: { logicalId: 'repository.portal', title: 'Portal', payload: { canonicalUrl: 'https://example.invalid/portal.git', objectFormat: 'sha256', unexpected: true } } }, reason: 'The repository payload is closed.' },
  ],
};

export const aggregateValidationInputSchema = {
  $schema: DRAFT_2020_12,
  title: 'SDLC aggregate validation command input',
  description: 'Closed trusted dispatcher input. Only module-owned aggregate kinds are accepted; arbitrary mutation operations, transactions, and authority claims are not part of this contract.',
  type: 'object',
  additionalProperties: false,
  required: ['aggregateKind', 'input'],
  properties: {
    aggregateKind: { type: 'string', enum: AGGREGATE_KINDS, description: 'Trusted SDLC aggregate compiler selected by the caller.', examples: ['feature-create'] },
    input: { description: 'Aggregate-kind-specific closed input document; the selected aggregate-kind branch supplies its closed schema.' },
  },
  allOf: [
    { if: { properties: { aggregateKind: { const: 'repository-bootstrap' } } }, then: { properties: { input: repositoryBootstrapInputSchema } } },
    { if: { properties: { aggregateKind: { const: 'feature-create' } } }, then: { properties: { input: featureAggregateInputSchema } } },
    { if: { properties: { aggregateKind: { const: 'feature-create-batch' } } }, then: { properties: { input: featureBatchInputSchema } } },
  ],
  examples: [{ aggregateKind: 'feature-create', input: featureAggregateInputSchema.examples[0] }],
  'x-negativeExamples': [
    { name: 'arbitrary-mutation-plan', data: { aggregateKind: 'feature-create', input: { operations: [{ op: 'delete-record' }] } }, reason: 'Aggregate input is not an arbitrary mutation-plan document.' },
    { name: 'unsupported-aggregate-kind', data: { aggregateKind: 'raw-plan', input: {} }, reason: 'The dispatcher accepts only the closed aggregate-kind enum.' },
  ],
};

export const aggregateValidationResultSchema = {
  $schema: DRAFT_2020_12,
  title: 'SDLC aggregate validation result',
  description: 'Read-only result proving that a trusted aggregate input passed shape, policy, and exact-reference validation without durable mutation or physical ID allocation.',
  type: 'object',
  additionalProperties: false,
  required: ['status', 'aggregateKind', 'persisted', 'dryRun', 'refs', 'warnings'],
  properties: {
    status: { const: 'validated', description: 'The aggregate input passed the C2 validation substrate.' },
    aggregateKind: { type: 'string', enum: AGGREGATE_KINDS, description: 'Validated trusted aggregate kind.' },
    persisted: { const: false, description: 'Validation never persists records, relationships, receipts, or allocation state.' },
    dryRun: { const: true, description: 'Validation always runs as a non-mutating preview.' },
    refs: { type: 'array', description: 'Exact references independently verified during validation.', items: { type: 'object', additionalProperties: false, required: ['namespace', 'logicalId', 'recordId', 'version'], description: 'Verified exact record-version reference.', properties: { namespace: text('Reference namespace.'), logicalId: text('Reference logical identity.'), recordId: text('Reference immutable version identity.'), version: { type: 'integer', minimum: 1, description: 'Reference version.' } } } },
    warnings: { type: 'array', description: 'Bounded non-authoritative validation warnings.', items: text('Safe validation warning.', 1000) },
  },
};

const validateInput = createAggregateSchemaValidator(aggregateValidationInputSchema);

export class AggregateValidationError extends Error {
  constructor(errorEnvelope) {
    super(errorEnvelope.message);
    this.name = 'AggregateValidationError';
    this.code = 'VALIDATION_FAILED';
    this.reasonCode = errorEnvelope.code;
    this.details = Object.freeze({ aggregate: errorEnvelope });
  }
}

export function mapAggregateSchemaErrors(errors = []) {
  return errors.filter((error) => !['if', 'oneOf', 'anyOf'].includes(error.keyword)).map((error) => {
    const path = schemaErrorPath(error);
    const code = error.keyword === 'additionalProperties' && AUTHORITY_CLAIM_KEYS.has(error.params?.additionalProperty)
      ? 'AUTHORITY_FIELD_FORBIDDEN'
      : schemaIssueCode(error.keyword);
    return issue(code, path, schemaIssueMessage(error), error.params?.missingProperty ?? error.params?.allowedValues, error.params?.additionalProperty);
  });
}

export function aggregateError(error) {
  if (error instanceof AggregateValidationError) return error;
  if (error?.name === 'FeatureAggregatePolicyError') {
    const path = featurePolicyPath(error.reasonCode);
    return new AggregateValidationError(normalizeAggregateError({
      code: 'SDLC_AGGREGATE_INVALID',
      message: 'Aggregate input is invalid.',
      retryable: false,
      nextAction: 'fix-input',
      issues: [issue(`FEATURE_${error.reasonCode}`, path, safeMessage(error.message))],
    }));
  }
  return new AggregateValidationError(normalizeAggregateError({
    code: 'SDLC_AGGREGATE_INVALID',
    message: 'Aggregate input is invalid.',
    retryable: false,
    nextAction: 'fix-input',
    issues: [issue('INPUT_INVALID', '/', 'Aggregate input could not be validated.')],
  }));
}

export async function validateAggregateInput(value, context = {}) {
  if (!validateInput(value)) {
    throw new AggregateValidationError(normalizeAggregateError({
      code: 'SDLC_AGGREGATE_INVALID',
      message: 'Aggregate input is invalid.',
      retryable: false,
      nextAction: 'fix-input',
      issues: mapAggregateSchemaErrors(validateInput.errors ?? []),
    }));
  }

  const namespace = typeof context.namespace === 'string' ? context.namespace.trim() : '';
  if (!namespace) throw new AggregateValidationError(normalizeAggregateError({ code: 'SDLC_AGGREGATE_INVALID', message: 'Aggregate namespace is unavailable.', retryable: true, nextAction: 'answer-clarification', issues: [issue('NAMESPACE_REQUIRED', '/', 'A selected namespace is required before exact references can be verified.')] }));

  let normalized;
  try {
    normalized = value.aggregateKind === 'feature-create'
      ? normalizeFeatureAggregateInput(value.input, namespace)
      : value.aggregateKind === 'feature-create-batch'
        ? normalizeFeatureBatchInput(value.input, namespace)
        : normalizeRepositoryBootstrapInput(value.input, namespace);
  } catch (error) {
    throw aggregateError(error);
  }

  const authorityIssue = findAuthorityClaim(value.input, '/input');
  if (authorityIssue) throw new AggregateValidationError(normalizeAggregateError({ code: 'SDLC_AGGREGATE_INVALID', message: 'Aggregate input contains a forbidden authority claim.', retryable: false, nextAction: 'request-human-review', issues: [authorityIssue] }));

  const refs = collectExactRefs(value.input);
  const verifiedRefs = [];
  for (const entry of refs) {
    const expectedType = entry.expectedType ?? entry.value.logicalType;
    const verified = await verifyExactReference(context.records, entry.value, { namespace, expectedType, path: entry.path });
    verifiedRefs.push(verified.ref);
  }

  return Object.freeze({ aggregateKind: value.aggregateKind, input: normalized, refs: Object.freeze(dedupeRefs(verifiedRefs)) });
}

export async function verifyExactReference(records, ref, options = {}) {
  const path = options.path ?? '/';
  if (!isExactRef(ref)) throw new AggregateValidationError(normalizeAggregateError({ code: 'SDLC_AGGREGATE_INVALID', message: 'An exact record reference is malformed.', retryable: false, nextAction: 'fix-input', issues: [issue('REFERENCE_INVALID', path, 'Reference requires namespace, logicalId, recordId, and positive version.')] }));
  if (options.namespace && ref.namespace !== options.namespace) throw new AggregateValidationError(normalizeAggregateError({ code: 'SDLC_AGGREGATE_INVALID', message: 'An exact reference is outside the selected namespace.', retryable: false, nextAction: 'refresh-exact-ref', issues: [issue('REFERENCE_NAMESPACE_MISMATCH', path, 'Reference namespace does not match the selected namespace.', options.namespace, ref.namespace, [ref])] }));
  if (!records || typeof records.getHistory !== 'function') throw new AggregateValidationError(normalizeAggregateError({ code: 'SDLC_AGGREGATE_BLOCKED', message: 'Exact-reference verification is unavailable.', retryable: true, nextAction: 'refresh-exact-ref', issues: [issue('EXACT_READ_UNAVAILABLE', path, 'The trusted record read façade is unavailable.')] }));

  let history;
  try { history = await records.getHistory(ref.logicalId, ref.namespace); } catch (error) {
    if (error?.code === 'NOT_FOUND') history = [];
    else throw error;
  }
  const matches = (history ?? []).filter((candidate) => candidate.recordId === ref.recordId && candidate.version === ref.version);
  if (matches.length > 1) throw new AggregateValidationError(normalizeAggregateError({ code: 'SDLC_AGGREGATE_INVALID', message: 'An exact reference resolves ambiguously.', retryable: false, nextAction: 'inspect-aliases', issues: [issue('REFERENCE_AMBIGUOUS', path, 'More than one persisted version matched the exact reference.', undefined, undefined, [ref])] }));
  const current = (history ?? []).find((candidate) => candidate.isCurrent && candidate.logicalId === ref.logicalId);
  if (matches.length === 0) {
    if (!current) throw new AggregateValidationError(normalizeAggregateError({ code: 'SDLC_AGGREGATE_INVALID', message: 'An exact reference is missing.', retryable: false, nextAction: 'create-missing-artifact', issues: [issue('REFERENCE_MISSING', path, 'No persisted record version matches the exact reference.', undefined, undefined, [ref])] }));
    throw new AggregateValidationError(normalizeAggregateError({ code: 'SDLC_AGGREGATE_INVALID', message: 'An exact reference is stale or no longer resolves.', retryable: false, nextAction: 'refresh-exact-ref', issues: [issue('REFERENCE_STALE', path, 'The exact reference does not identify the current persisted version.', { recordId: current.recordId, version: current.version }, { recordId: ref.recordId, version: ref.version }, [ref])] }));
  }
  const record = matches[0];
  if (options.expectedType && record.logicalType !== options.expectedType) throw new AggregateValidationError(normalizeAggregateError({ code: 'SDLC_AGGREGATE_INVALID', message: 'An exact reference has the wrong logical type.', retryable: false, nextAction: 'fix-input', issues: [issue('REFERENCE_TYPE_MISMATCH', path, 'Persisted logical type does not match the aggregate requirement.', options.expectedType, record.logicalType, [ref])] }));
  if (!record.isCurrent) throw new AggregateValidationError(normalizeAggregateError({ code: 'SDLC_AGGREGATE_INVALID', message: 'An exact reference is stale.', retryable: false, nextAction: 'refresh-exact-ref', issues: [issue('REFERENCE_STALE', path, 'The exact reference identifies a non-current version.', { current: true }, { current: false }, [ref])] }));
  return Object.freeze({ ref: exactRef(ref), logicalType: record.logicalType, current: true });
}

function normalizeRepositoryBootstrapInput(value, namespace) {
  if (value.repository.logicalId.trim() === '') throw new Error('Repository logical identity is required.');
  if (value.product?.payload?.productBoundary?.repositoryDisposition?.state === 'bound') {
    const repository = value.product.payload.productBoundary.repositoryDisposition.repository;
    if (!repository || (repository.$planRef !== 'repository' && repository.namespace !== namespace)) throw new Error('Bound product repository must use the selected namespace or the repository plan alias.');
  }
  return Object.freeze(structuredClone(value));
}

function collectExactRefs(value, path = '/input', refs = []) {
  if (Array.isArray(value)) { value.forEach((entry, index) => collectExactRefs(entry, `${path}/${index}`, refs)); return refs; }
  if (!value || typeof value !== 'object') return refs;
  if (isExactRef(value)) refs.push({ value, path, expectedType: expectedTypeForPath(path) });
  for (const [key, child] of Object.entries(value)) collectExactRefs(child, `${path}/${escapeJsonPointer(key)}`, refs);
  return refs;
}

function findAuthorityClaim(value, path) {
  if (Array.isArray(value)) { for (let index = 0; index < value.length; index += 1) { const found = findAuthorityClaim(value[index], `${path}/${index}`); if (found) return found; } return undefined; }
  if (!value || typeof value !== 'object') return undefined;
  for (const [key, child] of Object.entries(value)) {
    if (AUTHORITY_CLAIM_KEYS.has(key)) return issue('AUTHORITY_FIELD_FORBIDDEN', `${path}/${escapeJsonPointer(key)}`, `Field '${key}' is not accepted as an aggregate authority claim.`);
    const found = findAuthorityClaim(child, `${path}/${escapeJsonPointer(key)}`);
    if (found) return found;
  }
  return undefined;
}

function schemaErrorPath(error) {
  const base = error.instancePath || '';
  const property = error.keyword === 'required' ? error.params?.missingProperty : error.keyword === 'additionalProperties' ? error.params?.additionalProperty : undefined;
  return property ? `${base}/${escapeJsonPointer(property)}` : base || '/';
}
function schemaIssueCode(keyword) { return ({ additionalProperties: 'UNKNOWN_FIELD', required: 'REQUIRED_FIELD', type: 'TYPE_INVALID', enum: 'ENUM_INVALID', const: 'VALUE_INVALID', pattern: 'PATTERN_INVALID', format: 'FORMAT_INVALID', minItems: 'TOO_FEW_ITEMS', minLength: 'TOO_SHORT' }[keyword] ?? 'SCHEMA_INVALID'); }
function schemaIssueMessage(error) { const detail = error.params?.missingProperty ? ` Missing property '${error.params.missingProperty}'.` : error.params?.additionalProperty ? ` Unsupported property '${error.params.additionalProperty}'.` : ''; return `${error.message ?? 'Schema validation failed'}.${detail}`.slice(0, 500); }
function featurePolicyPath(reasonCode) { return ({ PRODUCT_REFERENCE_INVALID: '/input/productRef', NAMESPACE_MISMATCH: '/input/productRef/namespace', MEMBERSHIP_PREDICATE_INVALID: '/input/membershipPredicate', FEATURE_INVALID: '/input/feature', FEATURE_PRODUCT_BOUNDARY_FORBIDDEN: '/input/feature/payload/productBoundary', REQUIREMENTS_INVALID: '/input/requirements', REQUIREMENT_INVALID: '/input/requirements' }[reasonCode] ?? '/input'); }
function expectedTypeForPath(path) { if (path.endsWith('/productRef')) return 'product'; if (path.endsWith('/repositoryDisposition/repository')) return 'repository'; return undefined; }
function safeMessage(message) { return typeof message === 'string' ? message.replace(/(?:password|secret|token|api[_-]?key|credential|authorization)\s*[=:]\s*\S+/gi, '[REDACTED]').slice(0, 500) : 'Aggregate input is invalid.'; }
function issue(code, path, message, expected, actual, affectedRefs) { return { path, code: code.replace(/[^A-Z0-9_]/g, '_').toUpperCase().slice(0, 64), message: safeMessage(message), ...(affectedRefs?.length ? { affectedRefs: affectedRefs.map(exactRef) } : {}), ...(expected === undefined ? {} : { expected: safeValue(expected) }), ...(actual === undefined ? {} : { actual: safeValue(actual) }) }; }
function safeValue(value) { if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' || value === null) return value; if (Array.isArray(value)) return value.slice(0, 16).map(safeValue); if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).slice(0, 16).map(([key, child]) => [key, safeValue(child)])); return '[unavailable]'; }
function isExactRef(value) { return value && typeof value === 'object' && !Array.isArray(value) && EXACT_REF_KEYS.every((key) => Object.hasOwn(value, key)) && typeof value.namespace === 'string' && typeof value.logicalId === 'string' && typeof value.recordId === 'string' && Number.isInteger(value.version) && value.version >= 1; }
function exactRef(value) { return Object.freeze({ namespace: value.namespace.trim(), logicalId: value.logicalId.trim(), recordId: value.recordId.trim(), version: value.version }); }
function dedupeRefs(refs) { return [...new Map(refs.map((ref) => [`${ref.namespace}\u0000${ref.logicalId}\u0000${ref.recordId}\u0000${ref.version}`, ref])).values()].sort((left, right) => `${left.namespace}:${left.logicalId}:${left.recordId}:${left.version}`.localeCompare(`${right.namespace}:${right.logicalId}:${right.recordId}:${right.version}`)); }
function escapeJsonPointer(value) { return value.replaceAll('~', '~0').replaceAll('/', '~1'); }

export { AGGREGATE_KINDS, repositoryBootstrapInputSchema };