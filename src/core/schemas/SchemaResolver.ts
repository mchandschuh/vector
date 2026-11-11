import {
  type SchemaRecord,
  type SchemaService,
} from './SchemaService.js';
import {
  type SchemaValidationIssue,
  type SchemaValidationResult,
  SchemaValidator,
} from './SchemaValidator.js';

export interface ResolveSchemaOptions {
  targetLogicalType: string;
  namespace?: string;
}

export interface ValidateRecordResult extends SchemaValidationResult {
  schema?: SchemaRecord;
  schemaResolution: 'local' | 'default-fallback' | 'none';
}

/**
 * Resolves and caches schemas by logical type + namespace.
 */
export class SchemaResolver {
  private readonly cache = new Map<string, SchemaRecord | null>();

  constructor(
    private readonly schemaService: SchemaService,
    private readonly validator: SchemaValidator = new SchemaValidator()
  ) {}

  async resolveWithPath(options: ResolveSchemaOptions): Promise<{ schema: SchemaRecord | null; resolution: ValidateRecordResult['schemaResolution'] }> {
    const targetLogicalType = options.targetLogicalType?.trim();
    if (!targetLogicalType) {
      return { schema: null, resolution: 'none' };
    }

    const namespace = options.namespace?.trim() || 'default';
    const cacheKey = this.toCacheKey(targetLogicalType, namespace);
    if (this.cache.has(cacheKey)) {
      const schema = this.cache.get(cacheKey) ?? null;
      const resolution = schema && schema.namespace === namespace ? 'local' : schema ? 'default-fallback' : 'none';
      if (schema) await this.schemaService.assertEligibleForResolution(schema, namespace, resolution === 'local' ? 'local' : 'default-fallback');
      return { schema, resolution };
    }

    // 1) Namespace-local schema
    const local = await this.schemaService.getByTargetType(targetLogicalType, namespace);
    if (local) {
      await this.schemaService.assertEligibleForResolution(local, namespace, 'local');
      this.cache.set(cacheKey, local);
      return { schema: local, resolution: 'local' };
    }

    // 2) Fallback to default namespace built-ins
    const fallback = await this.schemaService.getByTargetType(targetLogicalType, 'default');
    if (fallback) await this.schemaService.assertEligibleForResolution(fallback, namespace, 'default-fallback');
    this.cache.set(cacheKey, fallback ?? null);
    return { schema: fallback ?? null, resolution: fallback ? 'default-fallback' : 'none' };
  }

  async resolve(options: ResolveSchemaOptions): Promise<SchemaRecord | null> {
    return (await this.resolveWithPath(options)).schema;
  }

  async validateRecord(
    options: ResolveSchemaOptions,
    recordData: Record<string, unknown>
  ): Promise<ValidateRecordResult> {
    const { schema, resolution } = await this.resolveWithPath(options);
    if (!schema) {
      return { valid: true, errors: [], schemaResolution: 'none' };
    }

    const result = this.validator.validate(schema.payload.jsonSchema, recordData);
    return {
      ...result,
      schema,
      schemaResolution: resolution,
    };
  }

  invalidate(targetLogicalType?: string, namespace?: string): void {
    const type = targetLogicalType?.trim();
    const ns = namespace?.trim();

    if (type && ns) {
      this.cache.delete(this.toCacheKey(type, ns));
      return;
    }

    if (type) {
      for (const key of this.cache.keys()) {
        if (key.endsWith(`:${type}`)) {
          this.cache.delete(key);
        }
      }
      return;
    }

    this.cache.clear();
  }

  invalidateAll(): void {
    this.cache.clear();
    this.validator.clearCache();
  }

  getValidator(): SchemaValidator {
    return this.validator;
  }

  private toCacheKey(targetLogicalType: string, namespace?: string): string {
    return `${namespace || 'default'}:${targetLogicalType}`;
  }
}

export type { SchemaValidationIssue };
