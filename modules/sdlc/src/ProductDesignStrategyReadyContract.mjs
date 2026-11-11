import { createHash } from 'node:crypto';

const DIGEST = /^sha256:[0-9a-f]{64}$/u;

export const designStrategyReadyPolicy = Object.freeze({
  id: 'phase09-design-strategy-ready',
  version: '1.0.0',
  digest: digest({
    id: 'phase09-design-strategy-ready',
    version: '1.0.0',
    authority: 'read-only product design strategy readiness; no downstream authority',
  }),
});

export const designStrategyReadyEvaluator = Object.freeze({
  id: 'sdlc.design-strategy-ready',
  version: '1.0.0',
  digest: digest('sdlc.design-strategy-ready@1.0.0: exact current architecture/design/obligation inputs'),
});

export const productDesignStrategyReadyInputSchema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'SDLC product-level design-strategy readiness input',
  description: 'Closed read-only request naming the exact current product version.',
  type: 'object',
  additionalProperties: false,
  required: ['productRef'],
  properties: {
    productRef: {
      type: 'object',
      additionalProperties: false,
      required: ['namespace', 'logicalId', 'recordId', 'version'],
      properties: {
        namespace: { type: 'string', minLength: 1 },
        logicalId: { type: 'string', minLength: 1 },
        recordId: { type: 'string', minLength: 1 },
        version: { type: 'integer', minimum: 1 },
      },
    },
  },
};

export class ProductDesignStrategyReadyError extends Error {
  constructor(reasonCode, message) {
    super(message);
    this.name = 'ProductDesignStrategyReadyError';
    this.code = `SDLC_DESIGN_STRATEGY_READY_${reasonCode}`;
    this.reasonCode = reasonCode;
  }
}

export function normalizeProductDesignStrategyReadyInput(input) {
  if (!isObject(input) || Object.keys(input).some((key) => key !== 'productRef')) {
    fail('INPUT_INVALID', 'Design-strategy readiness input must contain only productRef.');
  }
  return { productRef: exactRef(input.productRef, 'productRef') };
}

export function exactProductDesignRef(value, field = 'reference') {
  return exactRef(value, field);
}

export function sameProductDesignRef(left, right) {
  return Boolean(left && right)
    && left.namespace === right.namespace
    && left.logicalId === right.logicalId
    && left.recordId === right.recordId
    && left.version === right.version;
}

export function canonicalProductDesignDigest(value) {
  return digest(value);
}

function exactRef(value, field) {
  if (!isObject(value) || !nonEmpty(value.namespace) || !nonEmpty(value.logicalId)
    || !nonEmpty(value.recordId) || !Number.isInteger(value.version) || value.version < 1) {
    fail('REFERENCE_INVALID', `${field} requires namespace, logicalId, recordId, and positive version.`);
  }
  return {
    namespace: value.namespace.trim(),
    logicalId: value.logicalId.trim(),
    recordId: value.recordId.trim(),
    version: value.version,
  };
}

function digest(value) {
  return `sha256:${createHash('sha256').update(canonical(value), 'utf8').digest('hex')}`;
}

function canonical(value) {
  if (value === undefined) return '"<undefined>"';
  if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  return `{${Object.entries(value).filter(([, child]) => child !== undefined).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => `${JSON.stringify(key)}:${canonical(child)}`).join(',')}}`;
}

function nonEmpty(value) { return typeof value === 'string' && value.trim().length > 0; }
function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function fail(reasonCode, message) { throw new ProductDesignStrategyReadyError(reasonCode, message); }

export { DIGEST };