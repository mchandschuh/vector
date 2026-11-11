import type { Argv } from 'yargs';
import type { VdbCommandModule } from '../core/contracts/VdbCommandModule.js';
import type { VdbCommandContext } from '../core/contracts/VdbCommandContext.js';
import type { SchemaValidationIssue } from '../core/schemas/SchemaResolver.js';
import { SchemaValidationError } from '../core/schemas/SchemaValidationError.js';

export interface SchemaValidateInput {
  namespace?: string;
  targetLogicalType?: string;
  schemaLogicalId?: string;
  data: string;
  assertValid: boolean;
}

export interface SchemaValidateResult {
  valid: boolean;
  errors: SchemaValidationIssue[];
  schemaLogicalId?: string;
  targetLogicalType?: string;
  namespace?: string;
}

export { SchemaValidationError as SchemaAssertionError } from '../core/schemas/SchemaValidationError.js';

export const schemaValidateCommand: VdbCommandModule<SchemaValidateInput, SchemaValidateResult> = {
  apiVersion: 1,
  name: 'schema validate',
  command: 'schema validate',
  describe: 'Validate JSON data against a schema',
  examples: [
    `vector schema validate --schema-logical-id schema_decision --data '{"title":"ok"}'`,
    `vector schema validate --target decision -n default --data '{"title":"ok"}'`,
  ],
  supportsCommandFile: true,

  builder(yargs: Argv): Argv {
    return yargs
      .option('target', {
        alias: 't',
        type: 'string',
        description: 'Target logical type',
      })
      .option('schema-logical-id', {
        type: 'string',
        description: 'Explicit schema logical ID',
      })
      .option('data', {
        alias: 'd',
        type: 'string',
        description: 'JSON payload to validate',
        demandOption: 'Validation data is required',
      })
      .option('assert-valid', {
        type: 'boolean',
        description: 'Exit non-zero when the payload is invalid',
        default: false,
      })
      .check((argv) => {
        const args = argv as { target?: unknown; 'schema-logical-id'?: unknown };
        if (!args.target && !args['schema-logical-id']) {
          throw new Error('Either --target or --schema-logical-id is required');
        }
        return true;
      });
  },

  parse(argv: unknown): SchemaValidateInput {
    const args = argv as {
      namespace?: string;
      target?: string;
      'schema-logical-id'?: string;
      data?: string;
      'assert-valid'?: boolean;
    };

    return {
      namespace: args.namespace,
      targetLogicalType: args.target,
      schemaLogicalId: args['schema-logical-id'],
      data: args.data || '',
      assertValid: Boolean(args['assert-valid']),
    };
  },

  async run(input: SchemaValidateInput, context: VdbCommandContext): Promise<SchemaValidateResult> {
    const payload = JSON.parse(input.data) as Record<string, unknown>;

    if (context.dryRun) {
      return {
        valid: true,
        errors: [],
        schemaLogicalId: input.schemaLogicalId,
        targetLogicalType: input.targetLogicalType,
        namespace: input.namespace || context.namespace,
      };
    }

    if (input.schemaLogicalId) {
      const schema = await context.schemas.get(input.schemaLogicalId, input.namespace || context.namespace);
      const validation = context.schemaResolver
        .getValidator()
        .validate(schema.payload.jsonSchema, payload);

      const result = {
        valid: validation.valid,
        errors: validation.errors,
        schemaLogicalId: schema.logicalId,
        targetLogicalType: schema.payload.targetLogicalType,
        namespace: schema.namespace,
      };
      if (!result.valid && input.assertValid) {
        throw new SchemaValidationError({
          targetLogicalType: result.targetLogicalType,
          namespace: result.namespace,
          schemaLogicalId: result.schemaLogicalId,
          schemaVersion: schema.version,
          errors: result.errors,
        });
      }
      return result;
    }

    const targetLogicalType = input.targetLogicalType || '';
    const validation = await context.schemaResolver.validateRecord(
      { targetLogicalType, namespace: input.namespace || context.namespace },
      payload
    );

    if (!validation.schema) {
      throw new Error(
        `Schema not found for target type '${targetLogicalType}' in namespace '${input.namespace || context.namespace}'`
      );
    }

    const result = {
      valid: validation.valid,
      errors: validation.errors,
      schemaLogicalId: validation.schema.logicalId,
      targetLogicalType: validation.schema.payload.targetLogicalType,
      namespace: validation.schema.namespace,
    };
    if (!result.valid && input.assertValid) {
      throw new SchemaValidationError({
        targetLogicalType: result.targetLogicalType,
        namespace: result.namespace,
        schemaLogicalId: result.schemaLogicalId,
        schemaVersion: validation.schema.version,
        errors: result.errors,
      });
    }
    return result;
  },
};
