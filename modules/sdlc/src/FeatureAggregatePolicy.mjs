const MEMBERSHIP_PREDICATE = 'contains';
const PRODUCT_LOGICAL_TYPE = 'product';

const exactProductRef = {
  type: 'object',
  additionalProperties: false,
  required: ['namespace', 'logicalId', 'recordId', 'version'],
  description: 'Exact immutable product reference; a feature or repository reference is not a product boundary.',
  properties: {
    namespace: { type: 'string', minLength: 1, description: 'Namespace containing the exact product version.' },
    logicalId: { type: 'string', minLength: 1, description: 'Stable logical identity of the product.' },
    recordId: { type: 'string', minLength: 1, description: 'Immutable physical identity of the product version.' },
    version: { type: 'integer', minimum: 1, description: 'Positive immutable product version.' },
  },
};

export const featureAggregateInputSchema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'SDLC feature aggregate input',
  description: 'Closed draft feature aggregate policy input. Product identity is supplied by an exact product reference; feature payload productBoundary is a legacy compatibility field and is not accepted here.',
  type: 'object',
  additionalProperties: false,
  required: ['productRef', 'membershipPredicate', 'feature', 'requirements'],
  properties: {
    productRef: exactProductRef,
    membershipPredicate: { const: MEMBERSHIP_PREDICATE, description: 'Structural membership predicate for feature-contained requirements; decomposes is reserved for explicit obligation decomposition.' },
    feature: {
      type: 'object',
      additionalProperties: false,
      required: ['logicalId', 'title', 'payload'],
      description: 'New feature capability/slice draft; it must not carry product-boundary ownership.',
      properties: {
        logicalId: { type: 'string', minLength: 1, description: 'Stable feature logical identity.' },
        title: { type: 'string', minLength: 1, description: 'Human-readable feature title.' },
        payload: { type: 'object', additionalProperties: false, required: ['status'], description: 'Feature draft payload excluding the legacy productBoundary field.', properties: { status: { const: 'draft', description: 'New aggregate feature records are created only in draft lifecycle state.' }, owner: { type: 'string', minLength: 1, description: 'Feature owner identifier.' }, priority: { type: 'string', enum: ['low', 'medium', 'high', 'critical'], description: 'Feature priority.' }, scope: { type: 'string', description: 'Feature capability scope.' } } },
      },
    },
    requirements: {
      type: 'array',
      description: 'Requirement drafts contained by the feature through contains edges.',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['logicalId', 'title', 'payload'],
        properties: {
          logicalId: { type: 'string', minLength: 1, description: 'Stable requirement logical identity.' },
          title: { type: 'string', minLength: 1, description: 'Human-readable requirement title.' },
          payload: { type: 'object', additionalProperties: false, required: ['kind', 'status', 'acceptanceCriteria'], description: 'Requirement-owned nested criteria and invariants; no first-class invariant record is implied.', properties: { kind: { type: 'string', enum: ['functional', 'non-functional', 'constraint', 'interface', 'security', 'compliance', 'other'], description: 'Requirement obligation kind from the installed requirement schema.' }, status: { const: 'draft', description: 'New aggregate requirements are created only in draft lifecycle state.' }, acceptanceCriteria: { type: 'array', minItems: 1, description: 'Nested acceptance criteria owned by this requirement.', items: { type: 'object', additionalProperties: false, required: ['id', 'statement'], properties: { id: { type: 'string', pattern: '^AC-[A-Za-z0-9][A-Za-z0-9._-]*$', description: 'Stable nested acceptance criterion ID.' }, statement: { type: 'string', minLength: 1, description: 'Observable acceptance criterion statement.' }, status: { type: 'string', enum: ['draft', 'verified', 'failed', 'waived'], description: 'Optional criterion lifecycle state.' } }, description: 'One nested acceptance criterion.' } }, invariants: { type: 'array', description: 'Nested invariants owned by this requirement; these are not first-class records.', items: { type: 'object', additionalProperties: false, required: ['id', 'statement'], properties: { id: { type: 'string', minLength: 1, description: 'Stable nested invariant ID.' }, statement: { type: 'string', minLength: 1, description: 'Invariant statement to preserve and trace through the owning requirement.' } }, description: 'One nested requirement invariant.' } } } },
        },
      },
    },
  },
  examples: [{ productRef: { namespace: 'team', logicalId: 'product.portal', recordId: 'rec_product', version: 1 }, membershipPredicate: 'contains', feature: { logicalId: 'feature.portal', title: 'Portal', payload: { status: 'draft' } }, requirements: [{ logicalId: 'requirement.portal', title: 'Portal works', payload: { kind: 'functional', status: 'draft', acceptanceCriteria: [{ id: 'AC-portal', statement: 'Portal works.' }], invariants: [{ id: 'INV-1', statement: 'No unsafe access.' }] } }] }],
  'x-negativeExamples': [
    { name: 'feature-reference-extra-type-label', data: { productRef: { namespace: 'team', logicalId: 'feature.portal', recordId: 'rec_feature', version: 1, logicalType: 'feature' }, membershipPredicate: 'contains', feature: { logicalId: 'feature.portal', title: 'Portal', payload: {} }, requirements: [] }, reason: 'Logical type is independently verified from persisted state; caller-supplied logicalType labels are not part of the exact reference shape.' },
    { name: 'decomposes-membership', data: { productRef: { namespace: 'team', logicalId: 'product.portal', recordId: 'rec_product', version: 1, logicalType: 'product' }, membershipPredicate: 'decomposes', feature: { logicalId: 'feature.portal', title: 'Portal', payload: {} }, requirements: [] }, reason: 'Feature membership is contains, not decomposes.' },
    { name: 'legacy-feature-product-boundary', data: { productRef: { namespace: 'team', logicalId: 'product.portal', recordId: 'rec_product', version: 1, logicalType: 'product' }, membershipPredicate: 'contains', feature: { logicalId: 'feature.portal', title: 'Portal', payload: { productBoundary: {} } }, requirements: [] }, reason: 'New aggregate feature payloads reject the deprecated legacy productBoundary field.' },
  ],
};

export const featureBatchInputSchema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'SDLC feature batch aggregate input',
  description: 'Closed atomic batch of two or more draft feature aggregates. Each child has its own exact product boundary; the complete batch is one mutation plan.',
  type: 'object',
  additionalProperties: false,
  required: ['features'],
  properties: {
    features: {
      type: 'array',
      minItems: 2,
      maxItems: 100,
      description: 'Feature aggregate children compiled into one atomic mutation plan. Command-file arrays remain sequential outside this batch document.',
      items: featureAggregateInputSchema,
    },
  },
  examples: [{ features: [featureAggregateInputSchema.examples[0], { ...featureAggregateInputSchema.examples[0], feature: { logicalId: 'feature.accounts', title: 'Accounts', payload: { status: 'draft' } }, requirements: [{ logicalId: 'requirement.accounts', title: 'Accounts work', payload: { kind: 'functional', status: 'draft', acceptanceCriteria: [{ id: 'AC-accounts', statement: 'Accounts work.' }] } }] }] }],
  'x-negativeExamples': [
    { name: 'single-child-batch', data: { features: [featureAggregateInputSchema.examples[0]] }, reason: 'A batch requires at least two feature children.' },
    { name: 'batch-unknown-field', data: { features: [featureAggregateInputSchema.examples[0], featureAggregateInputSchema.examples[0]], unexpected: true }, reason: 'The batch envelope is closed.' },
  ],
};

export class FeatureAggregatePolicyError extends Error {
  constructor(reasonCode, message) { super(message); this.name = 'FeatureAggregatePolicyError'; this.reasonCode = reasonCode; this.code = `SDLC_FEATURE_AGGREGATE_${reasonCode}`; }
}

export function normalizeFeatureAggregateInput(value, namespace) {
  if (!isObject(value)) fail('INPUT_INVALID', 'Feature aggregate input must be an object.');
  rejectUnknown(value, ['productRef', 'membershipPredicate', 'feature', 'requirements']);
  const productRef = exactProduct(value.productRef, namespace);
  if (value.membershipPredicate !== MEMBERSHIP_PREDICATE) fail('MEMBERSHIP_PREDICATE_INVALID', 'Feature aggregate requirement membership must use contains.');
  const feature = normalizeFeature(value.feature);
  const requirements = Array.isArray(value.requirements) ? value.requirements.map(normalizeRequirement) : fail('REQUIREMENTS_INVALID', 'Feature aggregate requirements must be an array.');
  const logicalIds = [feature.logicalId, ...requirements.map((requirement) => requirement.logicalId)];
  if (new Set(logicalIds).size !== logicalIds.length) fail('DUPLICATE_LOGICAL_ID', 'Feature and requirement logical IDs must be unique within the aggregate.');
  return Object.freeze({ productRef, membershipPredicate: MEMBERSHIP_PREDICATE, feature, requirements: Object.freeze(requirements) });
}

export function normalizeFeatureBatchInput(value, namespace) {
  if (!isObject(value) || !Array.isArray(value.features) || value.features.length < 2 || value.features.length > 100) fail('BATCH_INVALID', 'A feature batch requires between two and one hundred feature children.');
  rejectUnknown(value, ['features']);
  const normalized = value.features.map((child) => normalizeFeatureAggregateInput(child, namespace));
  const featureIds = normalized.map((child) => child.feature.logicalId);
  if (new Set(featureIds).size !== featureIds.length) fail('DUPLICATE_FEATURE_LOGICAL_ID', 'Feature logical IDs must be unique across the batch.');
  const requirementIds = normalized.flatMap((child) => child.requirements.map((requirement) => requirement.logicalId));
  if (new Set(requirementIds).size !== requirementIds.length) fail('DUPLICATE_REQUIREMENT_LOGICAL_ID', 'Requirement logical IDs must be unique across the batch.');
  const products = new Map();
  for (const child of normalized) {
    const previous = products.get(child.productRef.logicalId);
    if (previous && JSON.stringify(previous) !== JSON.stringify(child.productRef)) fail('DUPLICATE_PRODUCT_LOGICAL_ID', 'A product logical ID cannot resolve to multiple exact references in one batch.');
    products.set(child.productRef.logicalId, child.productRef);
  }
  return Object.freeze({ features: Object.freeze([...normalized].sort((left, right) => left.feature.logicalId.localeCompare(right.feature.logicalId))) });
}

function exactProduct(value, namespace) {
  if (!isObject(value) || !nonEmpty(value.namespace) || !nonEmpty(value.logicalId) || !nonEmpty(value.recordId) || !Number.isInteger(value.version) || value.version < 1) fail('PRODUCT_REFERENCE_INVALID', 'Feature aggregate input requires an exact product reference.');
  rejectUnknown(value, ['namespace', 'logicalId', 'recordId', 'version']);
  if (namespace && value.namespace !== namespace) fail('NAMESPACE_MISMATCH', 'Product reference must remain in the selected namespace.');
  return Object.freeze({ namespace: value.namespace.trim(), logicalId: value.logicalId.trim(), recordId: value.recordId.trim(), version: value.version });
}
function normalizeFeature(value) { if (!isObject(value) || !nonEmpty(value.logicalId) || !nonEmpty(value.title) || !isObject(value.payload)) fail('FEATURE_INVALID', 'Feature draft requires logicalId, title, and payload.'); rejectUnknown(value, ['logicalId', 'title', 'payload']); if (Object.hasOwn(value.payload, 'productBoundary')) fail('FEATURE_PRODUCT_BOUNDARY_FORBIDDEN', 'Feature aggregate input cannot use legacy feature productBoundary; create or reference a product boundary instead.'); rejectUnknown(value.payload, ['status', 'owner', 'priority', 'scope']); if (value.payload.status !== 'draft') fail('FEATURE_STATUS_INVALID', 'New aggregate features must remain draft.'); return Object.freeze({ logicalId: value.logicalId.trim(), title: value.title.trim(), payload: Object.freeze({ ...value.payload }) }); }
function normalizeRequirement(value) { if (!isObject(value) || !nonEmpty(value.logicalId) || !nonEmpty(value.title) || !isObject(value.payload)) fail('REQUIREMENT_INVALID', 'Requirement draft requires logicalId, title, and payload.'); rejectUnknown(value, ['logicalId', 'title', 'payload']); rejectUnknown(value.payload, ['kind', 'status', 'acceptanceCriteria', 'invariants']); if (!['functional', 'non-functional', 'constraint', 'interface', 'security', 'compliance', 'other'].includes(value.payload.kind) || value.payload.status !== 'draft' || !Array.isArray(value.payload.acceptanceCriteria) || value.payload.acceptanceCriteria.length < 1) fail('REQUIREMENT_SCHEMA_INVALID', 'Requirement draft requires kind, draft status, and at least one acceptance criterion.'); const criteria = value.payload.acceptanceCriteria.map(normalizeCriterion); const invariants = (value.payload.invariants ?? []).map(normalizeInvariant); if (new Set(criteria.map((criterion) => criterion.id)).size !== criteria.length) fail('DUPLICATE_CRITERION_ID', 'Acceptance criterion IDs must be unique within a requirement.'); if (new Set(invariants.map((invariant) => invariant.id)).size !== invariants.length) fail('DUPLICATE_INVARIANT_ID', 'Invariant IDs must be unique within a requirement.'); return Object.freeze({ logicalId: value.logicalId.trim(), title: value.title.trim(), payload: Object.freeze({ ...value.payload, acceptanceCriteria: Object.freeze(criteria), ...(value.payload.invariants === undefined ? {} : { invariants: Object.freeze(invariants) }) }) }); }
function normalizeCriterion(value) { if (!isObject(value) || typeof value.id !== 'string' || !/^AC-[A-Za-z0-9][A-Za-z0-9._-]*$/u.test(value.id) || !nonEmpty(value.statement)) fail('ACCEPTANCE_CRITERION_INVALID', 'Acceptance criteria require unique AC-* IDs and non-empty statements.'); rejectUnknown(value, ['id', 'statement', 'status']); return Object.freeze({ id: value.id.trim(), statement: value.statement.trim(), ...(value.status === undefined ? {} : { status: value.status }) }); }
function normalizeInvariant(value) { if (!isObject(value) || !nonEmpty(value.id) || !nonEmpty(value.statement)) fail('INVARIANT_INVALID', 'Invariants require unique non-empty IDs and statements.'); rejectUnknown(value, ['id', 'statement']); return Object.freeze({ id: value.id.trim(), statement: value.statement.trim() }); }
function rejectUnknown(value, allowed) { for (const key of Object.keys(value)) if (!allowed.includes(key)) fail('UNKNOWN_FIELD', `Unknown feature aggregate field: ${key}.`); }
function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function nonEmpty(value) { return typeof value === 'string' && value.trim().length > 0; }
function fail(reasonCode, message) { throw new FeatureAggregatePolicyError(reasonCode, message); }

export { MEMBERSHIP_PREDICATE, PRODUCT_LOGICAL_TYPE };