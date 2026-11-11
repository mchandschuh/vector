/**
 * Small dependency-free JSON Schema validator for the aggregate command envelope.
 *
 * The trusted SDLC module is copied into isolated audit fixtures and must not depend
 * on packages resolved from the Vector repository root. This validator intentionally
 * implements only the JSON Schema vocabulary used by the closed aggregate schemas.
 */

export function createAggregateSchemaValidator(schema) {
  let errors = [];
  const validate = (value) => {
    errors = [];
    visit(schema, value, '', errors);
    validate.errors = errors.length > 0 ? errors : null;
    return errors.length === 0;
  };
  validate.errors = null;
  return validate;
}

function visit(currentSchema, value, instancePath, errors) {
  if (!currentSchema || typeof currentSchema !== 'object') return;

  if (currentSchema.allOf) {
    for (const branch of currentSchema.allOf) visit(branch, value, instancePath, errors);
  }

  if (currentSchema.if) {
    const conditionErrors = [];
    visit(currentSchema.if, value, instancePath, conditionErrors);
    const conditionPassed = conditionErrors.length === 0;
    if (conditionPassed && currentSchema.then) visit(currentSchema.then, value, instancePath, errors);
    if (!conditionPassed && currentSchema.else) visit(currentSchema.else, value, instancePath, errors);
  }

  if (currentSchema.oneOf) {
    const branchResults = currentSchema.oneOf.map((branch) => evaluateBranch(branch, value, instancePath));
    const passing = branchResults.filter((result) => result.valid);
    if (passing.length !== 1) {
      for (const result of branchResults) if (!result.valid) errors.push(...result.errors);
      errors.push({ keyword: 'oneOf', instancePath, params: { passingSchemas: passing.length ? passing.map(() => 0) : null }, message: 'must match exactly one schema in oneOf' });
    }
  }

  if (currentSchema.anyOf) {
    const branchResults = currentSchema.anyOf.map((branch) => evaluateBranch(branch, value, instancePath));
    if (!branchResults.some((result) => result.valid)) {
      for (const result of branchResults) errors.push(...result.errors);
      errors.push({ keyword: 'anyOf', instancePath, params: {}, message: 'must match a schema in anyOf' });
    }
  }

  if (currentSchema.type !== undefined && !matchesType(value, currentSchema.type)) {
    errors.push({ keyword: 'type', instancePath, params: { type: Array.isArray(currentSchema.type) ? currentSchema.type.join(',') : currentSchema.type }, message: `must be ${Array.isArray(currentSchema.type) ? currentSchema.type.join(',') : currentSchema.type}` });
    return;
  }

  if (currentSchema.const !== undefined && !sameValue(value, currentSchema.const)) {
    errors.push({ keyword: 'const', instancePath, params: { allowedValue: currentSchema.const }, message: 'must be equal to constant' });
  }
  if (Array.isArray(currentSchema.enum) && !currentSchema.enum.some((candidate) => sameValue(value, candidate))) {
    errors.push({ keyword: 'enum', instancePath, params: { allowedValues: currentSchema.enum }, message: 'must be equal to one of the allowed values' });
  }

  if (typeof value === 'string') {
    if (currentSchema.minLength !== undefined && [...value].length < currentSchema.minLength) errors.push({ keyword: 'minLength', instancePath, params: { limit: currentSchema.minLength }, message: 'must NOT be shorter than the minimum length' });
    if (currentSchema.maxLength !== undefined && [...value].length > currentSchema.maxLength) errors.push({ keyword: 'maxLength', instancePath, params: { limit: currentSchema.maxLength }, message: 'must NOT be longer than the maximum length' });
    if (currentSchema.pattern !== undefined && !(new RegExp(currentSchema.pattern, 'u')).test(value)) errors.push({ keyword: 'pattern', instancePath, params: { pattern: currentSchema.pattern }, message: 'must match pattern' });
    if (currentSchema.format && !formatValid(currentSchema.format, value)) errors.push({ keyword: 'format', instancePath, params: { format: currentSchema.format }, message: `must match format "${currentSchema.format}"` });
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    if (currentSchema.minimum !== undefined && value < currentSchema.minimum) errors.push({ keyword: 'minimum', instancePath, params: { comparison: '>=', limit: currentSchema.minimum }, message: 'must be >= limit' });
    if (currentSchema.maximum !== undefined && value > currentSchema.maximum) errors.push({ keyword: 'maximum', instancePath, params: { comparison: '<=', limit: currentSchema.maximum }, message: 'must be <= limit' });
  }
  if (Array.isArray(value)) {
    if (currentSchema.minItems !== undefined && value.length < currentSchema.minItems) errors.push({ keyword: 'minItems', instancePath, params: { limit: currentSchema.minItems }, message: 'must NOT have fewer than the minimum number of items' });
    if (currentSchema.maxItems !== undefined && value.length > currentSchema.maxItems) errors.push({ keyword: 'maxItems', instancePath, params: { limit: currentSchema.maxItems }, message: 'must NOT have more than the maximum number of items' });
    if (currentSchema.items) value.forEach((item, index) => visit(currentSchema.items, item, `${instancePath}/${index}`, errors));
  }
  if (isObject(value)) {
    const properties = currentSchema.properties ?? {};
    for (const required of currentSchema.required ?? []) {
      if (!Object.hasOwn(value, required)) errors.push({ keyword: 'required', instancePath, params: { missingProperty: required }, message: 'must have required property' });
    }
    if (currentSchema.additionalProperties === false) {
      for (const key of Object.keys(value)) {
        if (!Object.hasOwn(properties, key)) errors.push({ keyword: 'additionalProperties', instancePath, params: { additionalProperty: key }, message: 'must NOT have additional properties' });
      }
    }
    for (const [key, propertySchema] of Object.entries(properties)) {
      if (Object.hasOwn(value, key)) visit(propertySchema, value[key], `${instancePath}/${escapePointer(key)}`, errors);
    }
  }
}

function evaluateBranch(branch, value, instancePath) {
  const branchErrors = [];
  visit(branch, value, instancePath, branchErrors);
  return { valid: branchErrors.length === 0, errors: branchErrors };
}

function matchesType(value, type) {
  return (Array.isArray(type) ? type : [type]).some((candidate) => (
    candidate === 'null' ? value === null
      : candidate === 'array' ? Array.isArray(value)
        : candidate === 'object' ? isObject(value)
          : candidate === 'integer' ? Number.isInteger(value)
            : candidate === 'number' ? typeof value === 'number' && Number.isFinite(value)
              : typeof value === candidate
  ));
}

function formatValid(format, value) {
  if (format === 'date-time') return !Number.isNaN(Date.parse(value)) && /(?:Z|[+-]\d{2}:\d{2})$/i.test(value);
  if (format === 'uri') {
    try { return new URL(value).protocol.length > 1; } catch { return false; }
  }
  return true;
}

function sameValue(left, right) {
  if (Object.is(left, right)) return true;
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object') return false;
  if (Array.isArray(left) !== Array.isArray(right)) return false;
  if (Array.isArray(left)) return left.length === right.length && left.every((item, index) => sameValue(item, right[index]));
  const leftKeys = Object.keys(left); const rightKeys = Object.keys(right);
  return leftKeys.length === rightKeys.length && leftKeys.every((key) => Object.hasOwn(right, key) && sameValue(left[key], right[key]));
}

function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function escapePointer(value) { return value.replaceAll('~', '~0').replaceAll('/', '~1'); }