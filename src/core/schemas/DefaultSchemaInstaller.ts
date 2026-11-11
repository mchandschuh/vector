import {
  type RegisterSchemaInput,
  type SchemaRecord,
  SchemaNotFoundError,
  type SchemaService,
} from './SchemaService.js';
import {
  DEFAULT_SCHEMA_NAMESPACE,
  type DefaultSchemaDefinition,
} from './defaultSchemas.js';
import { SchemaValidator } from './SchemaValidator.js';

export interface DefaultSchemaInstallResult {
  installed: string[];
  upgraded: string[];
  unchanged: string[];
}

/** Reconciles versioned built-ins without creating a new version on every init. */
export class DefaultSchemaInstaller {
  private readonly validator = new SchemaValidator();
  constructor(
    private readonly schemas: Pick<SchemaService, 'get' | 'register'>,
    private readonly definitions: readonly DefaultSchemaDefinition[]
  ) {}

  async install(): Promise<DefaultSchemaInstallResult> {
    const result: DefaultSchemaInstallResult = { installed: [], upgraded: [], unchanged: [] };
    this.assertDefinitionsSelfHost();

    for (const definition of this.definitions) {
      let current: SchemaRecord | undefined;
      try {
        current = await this.schemas.get(definition.logicalId, DEFAULT_SCHEMA_NAMESPACE);
      } catch (error) {
        if (!(error instanceof SchemaNotFoundError)) throw error;
      }

      if (!current) {
        await this.schemas.register(this.toRegisterInput(definition));
        result.installed.push(definition.logicalId);
      } else if (this.matches(current, definition)) {
        result.unchanged.push(definition.logicalId);
      } else {
        await this.schemas.register(this.toRegisterInput(definition));
        result.upgraded.push(definition.logicalId);
      }
    }

    return result;
  }

  /** Validates all protected bootstrap candidates before persistence begins. */
  private assertDefinitionsSelfHost(): void {
    const meta = this.definitions.find((definition) => definition.logicalId === 'schema_schema');
    if (!meta) throw new Error('Protected core bootstrap schema_schema definition is missing.');
    const metaEnvelope = this.materialize(meta);
    const self = this.validator.validate(meta.jsonSchema, metaEnvelope);
    if (!self.valid) throw new Error(`Protected schema_schema does not validate itself: ${self.errors.map((issue) => `${issue.path} ${issue.message}`).join('; ')}`);
    for (const definition of this.definitions) {
      const result = this.validator.validate(meta.jsonSchema, this.materialize(definition));
      if (!result.valid) throw new Error(`Protected schema definition '${definition.logicalId}' does not satisfy schema_schema: ${result.errors.map((issue) => `${issue.path} ${issue.message}`).join('; ')}`);
    }
  }

  private materialize(definition: DefaultSchemaDefinition): Record<string, unknown> {
    return {
      title: definition.title,
      summary: definition.summary,
      content: definition.content,
      payload: {
        targetLogicalType: definition.targetLogicalType,
        schemaFormat: 'json-schema',
        schemaDialect: 'https://json-schema.org/draft/2020-12/schema',
        jsonSchema: definition.jsonSchema,
        ...(definition.embedding === undefined ? {} : { embedding: definition.embedding }),
      },
      metadata: { ...definition.metadata, timestamp: '2000-01-01T00:00:00Z' },
    };
  }

  private toRegisterInput(definition: DefaultSchemaDefinition): RegisterSchemaInput {
    return {
      namespace: DEFAULT_SCHEMA_NAMESPACE,
      logicalId: definition.logicalId,
      targetLogicalType: definition.targetLogicalType,
      title: definition.title,
      summary: definition.summary,
      content: definition.content,
      jsonSchema: definition.jsonSchema,
      embedding: definition.embedding,
      metadata: definition.metadata,
      bootstrapMetaSchema: definition.logicalId === 'schema_schema',
    };
  }

  private matches(current: SchemaRecord, definition: DefaultSchemaDefinition): boolean {
    return stableJson({
      targetLogicalType: current.payload.targetLogicalType,
      schemaDialect: current.payload.schemaDialect,
      jsonSchema: current.payload.jsonSchema,
      embedding: current.payload.embedding,
      title: current.title,
      summary: current.summary,
      content: current.content,
      metadata: withoutTimestamp(current.metadata),
    }) === stableJson({
      targetLogicalType: definition.targetLogicalType,
      schemaDialect: 'https://json-schema.org/draft/2020-12/schema',
      jsonSchema: definition.jsonSchema,
      embedding: definition.embedding,
      title: definition.title,
      summary: definition.summary,
      content: definition.content,
      metadata: definition.metadata,
    });
  }
}

function withoutTimestamp(metadata: Record<string, unknown>): Record<string, unknown> {
  const { timestamp: _timestamp, ...rest } = metadata;
  return rest;
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const object = value as Record<string, unknown>;
    return `{${Object.keys(object).sort().map((key) => `${JSON.stringify(key)}:${stableJson(object[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}