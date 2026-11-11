import type { Argv } from 'yargs';
import type { VdbCommandModule } from '../core/contracts/VdbCommandModule.js';
import type { VdbCommandContext } from '../core/contracts/VdbCommandContext.js';
import type { RegisterSchemaResult } from '../core/schemas/SchemaService.js';

export interface SchemaRegisterInput {
  namespace?: string;
  targetLogicalType: string;
  schema: string;
  logicalId?: string;
  title?: string;
  summary?: string;
  content?: string;
  schemaDialect?: string;
  metadata?: string;
}

export interface SchemaRegisterResult extends RegisterSchemaResult {}

export const schemaRegisterCommand: VdbCommandModule<SchemaRegisterInput, SchemaRegisterResult> = {
  apiVersion: 1,
  name: 'schema register',
  command: 'schema register',
  describe: 'Register or update a schema for a target logical type',
  examples: [
    `vector schema register -n default --target decision --schema '{"type":"object"}'`,
  ],
  supportsCommandFile: true,

  builder(yargs: Argv): Argv {
    return yargs
      .option('target', {
        alias: 't',
        type: 'string',
        description: 'Target logical type this schema validates (e.g. decision)',
        demandOption: 'Target logical type is required',
      })
      .option('schema', {
        alias: 's',
        type: 'string',
        description: 'JSON schema body as JSON string',
        demandOption: 'Schema JSON is required',
      })
      .option('logical-id', {
        type: 'string',
        description: 'Optional schema logical ID (reuse to create a new version)',
      })
      .option('title', {
        type: 'string',
        description: 'Optional schema record title',
      })
      .option('summary', {
        type: 'string',
        description: 'Optional schema summary',
      })
      .option('content', {
        type: 'string',
        description: 'Optional schema content text',
      })
      .option('schema-dialect', {
        type: 'string',
        description: 'JSON schema dialect URI',
      })
      .option('metadata', {
        type: 'string',
        description: 'Optional metadata JSON object',
      });
  },

  parse(argv: unknown): SchemaRegisterInput {
    const args = argv as {
      namespace?: string;
      target?: string;
      schema?: string;
      'logical-id'?: string;
      title?: string;
      summary?: string;
      content?: string;
      'schema-dialect'?: string;
      metadata?: string;
    };

    return {
      namespace: args.namespace,
      targetLogicalType: args.target || '',
      schema: args.schema || '',
      logicalId: args['logical-id'],
      title: args.title,
      summary: args.summary,
      content: args.content,
      schemaDialect: args['schema-dialect'],
      metadata: args.metadata,
    };
  },

  async run(input: SchemaRegisterInput, context: VdbCommandContext): Promise<SchemaRegisterResult> {
    const jsonSchema = JSON.parse(input.schema) as Record<string, unknown>;
    const metadata = input.metadata
      ? (JSON.parse(input.metadata) as Record<string, unknown>)
      : undefined;

    if (context.dryRun) {
      return {
        logicalId: input.logicalId || 'would-be-generated',
        recordId: 'would-be-generated',
        namespace: input.namespace || context.namespace,
        targetLogicalType: input.targetLogicalType,
        version: 1,
        createdAt: new Date().toISOString(),
      };
    }

    const result = await context.schemas.register({
      namespace: input.namespace || context.namespace,
      targetLogicalType: input.targetLogicalType,
      jsonSchema,
      logicalId: input.logicalId,
      title: input.title,
      summary: input.summary,
      content: input.content,
      schemaDialect: input.schemaDialect,
      metadata,
    });

    // Ensure stale validation caches are cleared for this type.
    context.schemaResolver.invalidate(input.targetLogicalType, input.namespace || context.namespace);
    context.schemaResolver.invalidate(input.targetLogicalType, 'default');

    return result;
  },
};
