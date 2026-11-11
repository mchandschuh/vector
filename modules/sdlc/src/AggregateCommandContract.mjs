const STATUSES = ['planned', 'created', 'unchanged', 'conflict', 'invalid', 'blocked'];
const NEXT_ACTIONS = ['fix-input', 'refresh-exact-ref', 'retry-same-key', 'use-new-idempotency-key', 'request-human-review', 'answer-clarification', 'create-missing-artifact', 'split-aggregate', 'inspect-aliases'];
const OPERATIONS = ['create-record', 'update-record', 'create-relationship', 'create-assertion'];
const authorityFields = new Set(['approved', 'accepted', 'finalized', 'executed', 'evidence', 'approval', 'acceptance']);

const text = (description, maxLength = 2000) => ({ type: 'string', minLength: 1, maxLength, description });
const exactRef = {
  type: 'object',
  additionalProperties: false,
  required: ['namespace', 'logicalId', 'recordId', 'version'],
  description: 'Exact immutable Vector record-version reference; labels and partial references are not accepted.',
  properties: {
    namespace: text('Namespace containing the exact record version.'),
    logicalId: text('Stable logical identity of the exact record.'),
    recordId: text('Immutable physical identity of the exact record version.'),
    version: { type: 'integer', minimum: 1, description: 'Positive immutable record version.' },
  },
};
const child = {
  type: 'object',
  additionalProperties: false,
  required: ['ref', 'status'],
  description: 'Bounded child outcome keyed by a deterministic aggregate reference.',
  properties: {
    ref: text('Deterministic child operation or artifact reference.'),
    status: { type: 'string', enum: STATUSES, description: 'Outcome status for this child.' },
    resultId: text('Optional persisted result identity returned by the child operation.'),
  },
};
const receipt = {
  type: 'object',
  additionalProperties: false,
  required: ['operationReceipts'],
  description: 'Core mutation receipt proving which operations were persisted; it is not approval or execution evidence.',
  properties: {
    operationReceipts: {
      type: 'array',
      description: 'Persisted operation receipts in deterministic plan order.',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['ref', 'op', 'resultId'],
        properties: {
          ref: text('Deterministic operation alias.'),
          op: { type: 'string', enum: OPERATIONS, description: 'Generic mutation operation kind.' },
          resultId: text('Persisted result identity for this operation.'),
        },
      },
    },
  },
};
const planPreview = {
  type: 'object',
  additionalProperties: false,
  required: ['operations', 'dependencies', 'physicalIds', 'authorityNonGoals'],
  description: 'Bounded semantic preview of a trusted aggregate mutation plan; it is not an authorization or execution request.',
  properties: {
    operations: {
      type: 'array',
      minItems: 1,
      description: 'Deterministically ordered operation previews with aliases and predicted logical effects.',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['ref', 'op', 'dependsOn', 'effect'],
        description: 'One deterministic semantic operation preview.',
        properties: {
          ref: text('Stable symbolic operation alias.'),
          op: { type: 'string', enum: OPERATIONS, description: 'Generic mutation operation kind selected by the trusted module compiler.' },
          dependsOn: { type: 'array', description: 'Earlier operation aliases or symbolic dependencies required by this operation.', items: text('Operation alias dependency.', 500) },
          effect: {
            type: 'object',
            additionalProperties: false,
            required: ['kind', 'namespace', 'logicalType', 'logicalId', 'physicalIdentity'],
            description: 'Bounded predicted effect; physical identity remains unavailable until persistence.',
            properties: {
              kind: { type: 'string', enum: ['record', 'relationship'], description: 'Predicted effect category.' },
              namespace: text('Namespace of the predicted effect.', 500),
              logicalType: text('Predicted persisted logical type.', 500),
              logicalId: text('Predicted stable logical identity.', 500),
              physicalIdentity: { const: 'unallocated', description: 'Physical record or relationship identity is intentionally not allocated during planning.' },
              predicate: { type: 'string', minLength: 1, maxLength: 500, description: 'Relationship predicate when the effect kind is relationship.' },
              source: text('Predicted relationship source alias or exact logical reference.', 1000),
              target: text('Predicted relationship target alias or exact logical reference.', 1000),
            },
          },
        },
      },
    },
    dependencies: {
      type: 'array',
      description: 'Deterministic symbolic dependency edges between planned operations.',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['from', 'to', 'kind'],
        description: 'One symbolic dependency edge.',
        properties: { from: text('Dependent operation alias.', 500), to: text('Required operation alias.', 500), kind: text('Dependency reason.', 500) },
      },
    },
    physicalIds: { const: 'unallocated', description: 'Planning never allocates durable physical IDs.' },
    authorityNonGoals: { type: 'array', description: 'Explicit authority effects omitted by this preview.', items: text('Bounded authority non-goal.', 500) },
  },
};

export const aggregateResultSchema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'SDLC aggregate command result',
  description: 'Closed result envelope for a deterministic SDLC aggregate plan; it reports persistence but never grants approval, acceptance, execution, or evidence authority.',
  type: 'object',
  additionalProperties: false,
  required: ['status', 'persisted', 'dryRun', 'operationCount', 'planFingerprint', 'refs', 'children', 'warnings'],
  properties: {
    status: { type: 'string', enum: STATUSES, description: 'Stable aggregate outcome classification.' },
    persisted: { type: 'boolean', description: 'True only when the aggregate mutation committed durable state.' },
    dryRun: { type: 'boolean', description: 'True when validation and semantic planning ran without durable mutation.' },
    replayed: { type: 'boolean', description: 'True when a durable idempotency receipt was replayed instead of rerunning writes.' },
    operationCount: { type: 'integer', minimum: 1, description: 'Number of deterministic mutation operations in the aggregate plan.' },
    planFingerprint: { type: 'string', pattern: '^sha256:[0-9a-f]{64}$', description: 'SHA-256 fingerprint of semantic plan content, excluding generated physical IDs.', examples: [`sha256:${'a'.repeat(64)}`] },
    refs: { type: 'array', items: exactRef, description: 'Exact record versions created or reused by the aggregate.' },
    children: { type: 'array', items: child, description: 'Bounded child outcomes in deterministic order.' },
    warnings: { type: 'array', items: text('Safe bounded warning that does not claim authority.'), description: 'Non-fatal bounded warnings.' },
    plan: { ...planPreview, description: 'Optional deterministic semantic preview included by aggregate plan commands.' },
    receipt: { ...receipt, description: 'Optional core mutation receipt for a persisted aggregate.' },
  },
  allOf: [{ if: { properties: { dryRun: { const: true } } }, then: { properties: { persisted: { const: false } } } }],
  examples: [{ status: 'planned', persisted: false, dryRun: true, operationCount: 2, planFingerprint: `sha256:${'a'.repeat(64)}`, refs: [], children: [{ ref: 'feature', status: 'planned' }], warnings: [] }],
  'x-negativeExamples': [
    { name: 'approval-field', data: { status: 'created', persisted: true, dryRun: false, operationCount: 1, planFingerprint: `sha256:${'a'.repeat(64)}`, refs: [], children: [], warnings: [], approved: true } },
    { name: 'dry-run-persisted', data: { status: 'planned', persisted: true, dryRun: true, operationCount: 1, planFingerprint: `sha256:${'a'.repeat(64)}`, refs: [], children: [], warnings: [] } },
  ],
};

export const aggregateErrorSchema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'SDLC aggregate command error',
  description: 'Closed safe error envelope for deterministic SDLC aggregate validation and mutation failures.',
  type: 'object',
  additionalProperties: false,
  required: ['code', 'message', 'retryable', 'nextAction', 'issues'],
  properties: {
    code: { type: 'string', pattern: '^[A-Z][A-Z0-9_]{2,63}$', description: 'Stable aggregate error code, independent of presentation text.' },
    message: text('Safe bounded operator/agent message; credentials, prompts, and provider transcripts are forbidden.', 2000),
    retryable: { type: 'boolean', description: 'Whether retrying the same semantic request can succeed without changing the input or authority decision.' },
    nextAction: { type: 'string', enum: NEXT_ACTIONS, description: 'Controlled next action for an operator or bounded agent.' },
    issues: {
      type: 'array',
      minItems: 1,
      description: 'Actionable nested validation or mutation issues.',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['path', 'code', 'message'],
        properties: {
          path: { type: 'string', pattern: '^(|(?:/(?:[^~/]|~[01])*))*$', description: 'RFC 6901 JSON Pointer to the invalid aggregate input; empty string identifies the document root.' },
          code: { type: 'string', pattern: '^[A-Z][A-Z0-9_]{2,63}$', description: 'Stable issue code suitable for deterministic agent correction.' },
          message: text('Safe bounded issue explanation.'),
          affectedRefs: { type: 'array', items: exactRef, description: 'Exact record versions affected by this issue, when known.' },
          expected: { description: 'Bounded safe expected value, when useful for correction.' },
          actual: { description: 'Bounded safe actual value, excluding secrets and unrestricted provider output.' },
        },
      },
    },
  },
  examples: [{ code: 'SDLC_AGGREGATE_INVALID', message: 'Aggregate input is invalid.', retryable: false, nextAction: 'fix-input', issues: [{ path: '/requirements/0/title', code: 'REQUIRED', message: 'A non-empty title is required.' }] }],
  'x-negativeExamples': [
    { name: 'authority-field', data: { code: 'SDLC_AGGREGATE_INVALID', message: 'Invalid.', retryable: false, nextAction: 'fix-input', issues: [{ path: '', code: 'INVALID', message: 'Invalid.' }], approved: true } },
    { name: 'invalid-json-pointer', data: { code: 'SDLC_AGGREGATE_INVALID', message: 'Invalid.', retryable: false, nextAction: 'fix-input', issues: [{ path: '/requirements/~2', code: 'INVALID', message: 'Invalid.' }] } },
  ],
};

export class AggregateCommandContractError extends Error {
  constructor(reasonCode, message) { super(message); this.name = 'AggregateCommandContractError'; this.reasonCode = reasonCode; this.code = `SDLC_AGGREGATE_${reasonCode}`; }
}

export function normalizeAggregateResult(value) {
  assertObject(value, 'AGGREGATE_RESULT_INVALID');
  rejectUnknown(value, new Set(Object.keys(aggregateResultSchema.properties)), 'AGGREGATE_RESULT_UNKNOWN_FIELD');
  if (!STATUSES.includes(value.status)) fail('STATUS_INVALID', 'Aggregate result status is not in the closed vocabulary.');
  if (typeof value.persisted !== 'boolean' || typeof value.dryRun !== 'boolean') fail('FLAGS_INVALID', 'Aggregate result persisted and dryRun must be booleans.');
  if (value.dryRun && value.persisted) fail('DRY_RUN_PERSISTED', 'A dry-run result cannot claim persisted state.');
  if (!Number.isInteger(value.operationCount) || value.operationCount < 1) fail('OPERATION_COUNT_INVALID', 'Aggregate result operationCount must be a positive integer.');
  if (!/^sha256:[0-9a-f]{64}$/u.test(value.planFingerprint ?? '')) fail('PLAN_FINGERPRINT_INVALID', 'Aggregate result requires a SHA-256 semantic plan fingerprint.');
  if (!Array.isArray(value.refs) || !Array.isArray(value.children) || !Array.isArray(value.warnings)) fail('COLLECTION_INVALID', 'Aggregate result refs, children, and warnings must be arrays.');
  if (value.replayed !== undefined && typeof value.replayed !== 'boolean') fail('REPLAYED_INVALID', 'Aggregate result replayed must be a boolean.');
  if (value.receipt !== undefined) validateReceipt(value.receipt);
  rejectAuthorityFields(value);
  return Object.freeze({ status: value.status, persisted: value.persisted, dryRun: value.dryRun, ...(value.replayed === undefined ? {} : { replayed: value.replayed }), operationCount: value.operationCount, planFingerprint: value.planFingerprint, refs: Object.freeze(value.refs.map(normalizeExactRef)), children: Object.freeze(value.children.map(normalizeChild)), warnings: Object.freeze(value.warnings.map((warning) => boundedText(warning, 'WARNING_INVALID'))), ...(value.plan === undefined ? {} : { plan: normalizePlanPreview(value.plan) }), ...(value.receipt === undefined ? {} : { receipt: Object.freeze({ operationReceipts: Object.freeze(value.receipt.operationReceipts.map(normalizeReceipt)) }) }) });
}

export function normalizeAggregateError(value) {
  assertObject(value, 'AGGREGATE_ERROR_INVALID');
  rejectUnknown(value, new Set(Object.keys(aggregateErrorSchema.properties)), 'AGGREGATE_ERROR_UNKNOWN_FIELD');
  const code = boundedCode(value.code, 'CODE_INVALID');
  const message = boundedText(value.message, 'MESSAGE_INVALID');
  if (typeof value.retryable !== 'boolean') fail('RETRYABLE_INVALID', 'Aggregate error retryable must be a boolean.');
  if (!NEXT_ACTIONS.includes(value.nextAction)) fail('NEXT_ACTION_INVALID', 'Aggregate error nextAction is not in the closed vocabulary.');
  if (!Array.isArray(value.issues) || value.issues.length === 0) fail('ISSUES_INVALID', 'Aggregate error requires at least one issue.');
  rejectAuthorityFields(value);
  return Object.freeze({ code, message, retryable: value.retryable, nextAction: value.nextAction, issues: Object.freeze(value.issues.map(normalizeIssue)) });
}

function normalizeExactRef(value) { assertObject(value, 'REFERENCE_INVALID'); rejectUnknown(value, new Set(['namespace', 'logicalId', 'recordId', 'version']), 'REFERENCE_UNKNOWN_FIELD'); if (!nonEmpty(value.namespace) || !nonEmpty(value.logicalId) || !nonEmpty(value.recordId) || !Number.isInteger(value.version) || value.version < 1) fail('REFERENCE_INVALID', 'Exact reference requires namespace, logicalId, recordId, and positive version.'); return Object.freeze({ namespace: value.namespace.trim(), logicalId: value.logicalId.trim(), recordId: value.recordId.trim(), version: value.version }); }
function normalizeChild(value) { assertObject(value, 'CHILD_INVALID'); rejectUnknown(value, new Set(['ref', 'status', 'resultId']), 'CHILD_UNKNOWN_FIELD'); if (!nonEmpty(value.ref) || !STATUSES.includes(value.status)) fail('CHILD_INVALID', 'Child outcome requires ref and a valid status.'); return Object.freeze({ ref: value.ref.trim(), status: value.status, ...(value.resultId === undefined ? {} : { resultId: boundedText(value.resultId, 'RESULT_ID_INVALID') }) }); }
function normalizeReceipt(value) { assertObject(value, 'RECEIPT_INVALID'); rejectUnknown(value, new Set(['ref', 'op', 'resultId']), 'RECEIPT_UNKNOWN_FIELD'); if (!nonEmpty(value.ref) || !OPERATIONS.includes(value.op) || !nonEmpty(value.resultId)) fail('RECEIPT_INVALID', 'Mutation receipt requires ref, op, and resultId.'); return Object.freeze({ ref: value.ref.trim(), op: value.op, resultId: value.resultId.trim() }); }
function validateReceipt(value) { assertObject(value, 'RECEIPT_INVALID'); rejectUnknown(value, new Set(['operationReceipts']), 'RECEIPT_UNKNOWN_FIELD'); if (!Array.isArray(value.operationReceipts)) fail('RECEIPT_INVALID', 'Mutation receipt operationReceipts must be an array.'); value.operationReceipts.forEach(normalizeReceipt); }
function normalizeIssue(value) { assertObject(value, 'ISSUE_INVALID'); rejectUnknown(value, new Set(['path', 'code', 'message', 'affectedRefs', 'expected', 'actual']), 'ISSUE_UNKNOWN_FIELD'); if (typeof value.path !== 'string' || !isJsonPointer(value.path)) fail('PATH_INVALID', 'Issue path must be an RFC 6901 JSON Pointer.'); return Object.freeze({ path: value.path, code: boundedCode(value.code, 'ISSUE_CODE_INVALID'), message: boundedText(value.message, 'ISSUE_MESSAGE_INVALID'), ...(value.affectedRefs === undefined ? {} : { affectedRefs: Object.freeze(value.affectedRefs.map(normalizeExactRef)) }), ...(value.expected === undefined ? {} : { expected: value.expected }), ...(value.actual === undefined ? {} : { actual: value.actual }) }); }
function normalizePlanPreview(value) { assertObject(value, 'PLAN_PREVIEW_INVALID'); rejectUnknown(value, new Set(['operations', 'dependencies', 'physicalIds', 'authorityNonGoals']), 'PLAN_PREVIEW_UNKNOWN_FIELD'); if (value.physicalIds !== 'unallocated') fail('PHYSICAL_IDS_ALLOCATED', 'A semantic plan preview cannot allocate physical identities.'); if (!Array.isArray(value.operations) || value.operations.length === 0 || !Array.isArray(value.dependencies) || !Array.isArray(value.authorityNonGoals)) fail('PLAN_PREVIEW_INVALID', 'Plan preview collections are invalid.'); return Object.freeze({ operations: Object.freeze(value.operations.map(normalizePlanOperation)), dependencies: Object.freeze(value.dependencies.map(normalizePlanDependency)), physicalIds: 'unallocated', authorityNonGoals: Object.freeze(value.authorityNonGoals.map((warning) => boundedText(warning, 'AUTHORITY_NON_GOAL_INVALID'))) }); }
function normalizePlanOperation(value) { assertObject(value, 'PLAN_OPERATION_INVALID'); rejectUnknown(value, new Set(['ref', 'op', 'dependsOn', 'effect']), 'PLAN_OPERATION_UNKNOWN_FIELD'); if (!nonEmpty(value.ref) || !OPERATIONS.includes(value.op) || !Array.isArray(value.dependsOn)) fail('PLAN_OPERATION_INVALID', 'Plan operation requires ref, op, and dependsOn.'); assertObject(value.effect, 'PLAN_EFFECT_INVALID'); rejectUnknown(value.effect, new Set(['kind', 'namespace', 'logicalType', 'logicalId', 'physicalIdentity', 'predicate', 'source', 'target']), 'PLAN_EFFECT_UNKNOWN_FIELD'); if (!['record', 'relationship'].includes(value.effect.kind) || value.effect.physicalIdentity !== 'unallocated') fail('PLAN_EFFECT_INVALID', 'Plan effect kind or physical identity is invalid.'); return Object.freeze({ ref: value.ref.trim(), op: value.op, dependsOn: Object.freeze(value.dependsOn.map((dependency) => boundedText(dependency, 'PLAN_DEPENDENCY_INVALID'))), effect: Object.freeze({ kind: value.effect.kind, namespace: boundedText(value.effect.namespace, 'PLAN_NAMESPACE_INVALID'), logicalType: boundedText(value.effect.logicalType, 'PLAN_LOGICAL_TYPE_INVALID'), logicalId: boundedText(value.effect.logicalId, 'PLAN_LOGICAL_ID_INVALID'), physicalIdentity: 'unallocated', ...(value.effect.predicate === undefined ? {} : { predicate: boundedText(value.effect.predicate, 'PLAN_PREDICATE_INVALID') }), ...(value.effect.source === undefined ? {} : { source: boundedText(value.effect.source, 'PLAN_SOURCE_INVALID') }), ...(value.effect.target === undefined ? {} : { target: boundedText(value.effect.target, 'PLAN_TARGET_INVALID') }) }) }); }
function normalizePlanDependency(value) { assertObject(value, 'PLAN_DEPENDENCY_INVALID'); rejectUnknown(value, new Set(['from', 'to', 'kind']), 'PLAN_DEPENDENCY_UNKNOWN_FIELD'); return Object.freeze({ from: boundedText(value.from, 'PLAN_DEPENDENCY_FROM_INVALID'), to: boundedText(value.to, 'PLAN_DEPENDENCY_TO_INVALID'), kind: boundedText(value.kind, 'PLAN_DEPENDENCY_KIND_INVALID') }); }
function rejectUnknown(value, allowed, code) { for (const key of Object.keys(value)) if (!allowed.has(key)) fail(code, `Unknown aggregate contract field: ${key}.`); }
function rejectAuthorityFields(value) { for (const key of Object.keys(value)) if (authorityFields.has(key)) fail('AUTHORITY_FIELD_FORBIDDEN', `Aggregate contract field '${key}' is not a permitted authority claim.`); }
function assertObject(value, code) { if (value === null || typeof value !== 'object' || Array.isArray(value)) fail(code, 'Aggregate contract value must be an object.'); }
function boundedCode(value, code) { if (typeof value !== 'string' || !/^[A-Z][A-Z0-9_]{2,63}$/u.test(value)) fail(code, 'Aggregate contract code is invalid.'); return value; }
function boundedText(value, code) { if (typeof value !== 'string' || value.trim().length === 0 || value.length > 2000) fail(code, 'Aggregate contract text must be non-empty and bounded.'); return value.trim(); }
function nonEmpty(value) { return typeof value === 'string' && value.trim().length > 0; }
function isJsonPointer(value) { return /^(?:|(?:\/(?:[^~/]|~[01])*))*$/u.test(value); }
function fail(code, message) { throw new AggregateCommandContractError(code, message); }

export { NEXT_ACTIONS, OPERATIONS, STATUSES };