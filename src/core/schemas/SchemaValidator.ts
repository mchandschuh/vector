import Ajv2020, { type ErrorObject, type ValidateFunction } from 'ajv/dist/2020.js';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface SchemaValidationIssue {
  path: string;
  message: string;
  keyword: string;
}

export interface SchemaValidationResult {
  valid: boolean;
  errors: SchemaValidationIssue[];
}

export interface SchemaValidatorOptions {
  /** Trusted local schemas made available to embedded schemas through absolute $ref values. */
  trustedSchemas?: Record<string, unknown>[];
}

/** Read the checked-in core resource that module schemas may reference. */
export function loadTrustedCoreCommonTypes(modulesRoot: string): Record<string, unknown> {
  const relative = join('core', 'schemas', 'common-types', 'core-common-types.schema.json');
  const configuredResource = join(modulesRoot, relative);
  // Test/integration fixtures commonly model only an external candidate source.
  // Core common types remain a checked-in trusted resource, not fixture input.
  const checkedInResource = join(dirname(fileURLToPath(import.meta.url)), '../../../modules', relative);
  return JSON.parse(readFileSync(existsSync(configuredResource) ? configuredResource : checkedInResource, 'utf8')) as Record<string, unknown>;
}

/**
 * Validates arbitrary data against JSON Schemas using Ajv.
 */
export class SchemaValidator {
  private readonly ajv: Ajv2020;
  private readonly cache = new Map<string, ValidateFunction>();

  constructor(options: SchemaValidatorOptions = {}) {
    this.ajv = new Ajv2020({
      allErrors: true,
      strict: false,
      allowUnionTypes: true,
    });
    this.ajv.addFormat('date-time', {
      type: 'string',
      validate: (value: string) => !Number.isNaN(Date.parse(value)) && /(?:Z|[+-]\d{2}:\d{2})$/i.test(value),
    });
    this.ajv.addFormat('uri', {
      type: 'string',
      validate: (value: string) => {
        try {
          const uri = new URL(value);
          return uri.protocol.length > 1;
        } catch {
          return false;
        }
      },
    });
    for (const schema of options.trustedSchemas ?? []) {
      this.addTrustedSchema(schema);
    }
  }

  /** Add a checked-in/verified schema resource; callers must never use this for untrusted remote input. */
  addTrustedSchema(schema: Record<string, unknown>): void {
    this.ajv.addSchema(schema);
    this.clearCache();
  }

  validate(schema: Record<string, unknown>, data: unknown): SchemaValidationResult {
    const validator = this.getOrCompile(schema);
    const valid = validator(data);

    if (valid) {
      return { valid: true, errors: [] };
    }

    return {
      valid: false,
      errors: this.normalizeErrors(validator.errors || []),
    };
  }

  /** Compile before persistence so a broken schema cannot become current. */
  assertCompilable(schema: Record<string, unknown>): void {
    this.getOrCompile(schema);
  }

  clearCache(): void {
    this.cache.clear();
  }

  private getOrCompile(schema: Record<string, unknown>): ValidateFunction {
    const key = JSON.stringify(schema);
    const existing = this.cache.get(key);
    if (existing) {
      return existing;
    }

    const compiled = this.ajv.compile(schema);
    this.cache.set(key, compiled);
    return compiled;
  }

  private normalizeErrors(errors: ErrorObject[]): SchemaValidationIssue[] {
    return errors.map((error) => ({
      path: error.instancePath || '/',
      message: validationMessage(error),
      keyword: error.keyword,
    }));
  }
}

function validationMessage(error: ErrorObject): string {
  const base = error.message || 'Validation failed';
  const params = error.params as Record<string, unknown> | undefined;
  const detail = validationDetail(error.keyword, params);
  return (detail ? `${base} (${detail})` : base).slice(0, 500);
}

function validationDetail(keyword: string, params: Record<string, unknown> | undefined): string | undefined {
  if (!params) return undefined;
  if (keyword === 'enum' && Array.isArray(params.allowedValues)) return `allowed values: ${params.allowedValues.slice(0, 16).map(safeValue).join(', ')}`;
  if (keyword === 'const' && Object.hasOwn(params, 'allowedValue')) return `required value: ${safeValue(params.allowedValue)}`;
  if (keyword === 'required' && typeof params.missingProperty === 'string') return `missing property: ${safeValue(params.missingProperty)}`;
  if (keyword === 'additionalProperties' && typeof params.additionalProperty === 'string') return `unsupported property: ${safeValue(params.additionalProperty)}`;
  if (keyword === 'pattern' && typeof params.pattern === 'string') return `required pattern: ${safeValue(params.pattern)}`;
  if (keyword === 'format' && typeof params.format === 'string') return `required format: ${safeValue(params.format)}`;
  if (['minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum', 'multipleOf', 'minLength', 'maxLength', 'minItems', 'maxItems', 'minProperties', 'maxProperties'].includes(keyword) && Object.hasOwn(params, 'limit')) return `limit: ${safeValue(params.limit)}`;
  if (keyword === 'type' && typeof params.type === 'string') return `expected type: ${safeValue(params.type)}`;
  if (keyword === 'uniqueItems' && Number.isInteger(params.j)) return `duplicate item index: ${safeValue(params.j)}`;
  if (keyword === 'propertyNames' && typeof params.propertyName === 'string') return `invalid property name: ${safeValue(params.propertyName)}`;
  return undefined;
}

function safeValue(value: unknown): string {
  let serialized: string;
  try { serialized = typeof value === 'string' ? value : JSON.stringify(value) ?? String(value); } catch { serialized = '[unserializable]'; }
  return serialized.replace(/(?:password|secret|token|api[_-]?key|credential|authorization)\s*[=:]\s*\S+/gi, '[REDACTED]').slice(0, 240);
}
