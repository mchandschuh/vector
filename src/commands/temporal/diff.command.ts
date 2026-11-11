import type { Argv } from 'yargs';
import type { VdbCommandContext } from '../../core/contracts/VdbCommandContext.js';
import type { VdbCommandModule } from '../../core/contracts/VdbCommandModule.js';
import { temporalSuccess } from '../../core/temporal/contracts.js';
import { parseTemporalScope } from '../../core/temporal/parsers.js';
import { temporalExitCode, temporalFailureFromUnknown } from './commandSupport.js';

export interface TemporalDiffInput {
  readonly from: string;
  readonly to: string;
  readonly includeRelationships: boolean;
  readonly limit: number;
  readonly validAt?: string;
  readonly recordedAt?: string;
  readonly toValidAt?: string;
  readonly toRecordedAt?: string;
}

export const temporalDiffCommand: VdbCommandModule<TemporalDiffInput, ReturnType<typeof temporalSuccess> | ReturnType<typeof temporalFailureFromUnknown>> = {
  apiVersion: 1,
  name: 'temporal diff',
  command: 'temporal diff <from> <to>',
  describe: 'Compare two declared temporal scopes or explicit versions',
  examples: ['vector temporal diff rec_a_v1 rec_a_v2 --include-relationships --json'],
  supportsCommandFile: true,
  inputSchema: {
    title: 'temporal diff normalized input',
    type: 'object',
    description: 'Normalized input accepted by the temporal diff command.',
    required: ['from', 'to', 'includeRelationships', 'limit'],
    additionalProperties: false,
    properties: {
      from: { type: 'string', minLength: 1, description: 'Declared left scope or exact version reference.' },
      to: { type: 'string', minLength: 1, description: 'Declared right scope or exact version reference.' },
      includeRelationships: { type: 'boolean', description: 'Include relationship rows in the bounded structural diff.' },
      limit: { type: 'integer', minimum: 1, maximum: 1000, description: 'Maximum number of compared rows in each side of the diff.' },
      validAt: { type: 'string', minLength: 1, description: 'RFC3339 valid-time cut for the before scope.' },
      recordedAt: { type: 'string', minLength: 1, description: 'RFC3339 recorded-time cut for the before scope.' },
      toValidAt: { type: 'string', minLength: 1, description: 'RFC3339 valid-time cut for the after scope.' },
      toRecordedAt: { type: 'string', minLength: 1, description: 'RFC3339 recorded-time cut for the after scope.' },
    },
  },
  builder(yargs: Argv): Argv {
    return yargs
      .positional('from', {
        type: 'string',
        description: 'Declared source temporal scope or exact version reference',
        demandOption: 'The source scope/reference is required',
      })
      .positional('to', {
        type: 'string',
        description: 'Declared target temporal scope or exact version reference',
        demandOption: 'The target scope/reference is required',
      })
      .option('include-relationships', {
        type: 'boolean',
        default: true,
        description: 'Include relationship rows in the bounded structural diff',
      })
      .option('limit', {
        type: 'number',
        default: 100,
        description: 'Maximum number of compared rows per side (1-1000)',
      })
      .option('valid-at', { type: 'string', description: 'RFC3339 valid-time cut for the before scope' })
      .option('recorded-at', { type: 'string', description: 'RFC3339 recorded-time cut for the before scope' })
      .option('to-valid-at', { type: 'string', description: 'RFC3339 valid-time cut for the after scope' })
      .option('to-recorded-at', { type: 'string', description: 'RFC3339 recorded-time cut for the after scope' });
  },
  parse(argv: unknown): TemporalDiffInput {
    const args = argv as {
      from?: string;
      to?: string;
      includeRelationships?: boolean;
      limit?: number;
      validAt?: string;
      recordedAt?: string;
      toValidAt?: string;
      toRecordedAt?: string;
    };
    return {
      from: args.from ?? '',
      to: args.to ?? '',
      includeRelationships: args.includeRelationships ?? true,
      limit: args.limit ?? 100,
      validAt: args.validAt,
      recordedAt: args.recordedAt,
      toValidAt: args.toValidAt,
      toRecordedAt: args.toRecordedAt,
    };
  },
  async run(input: TemporalDiffInput, context: VdbCommandContext) {
    try {
      if (!input.includeRelationships || !input.from.trim() || !input.to.trim()) throw new Error('TEMPORAL_SCOPE_INVALID');
      const before = parseTemporalScope({
        ...(input.validAt === undefined ? {} : { validAt: input.validAt }),
        ...(input.recordedAt === undefined ? {} : { recordedAt: input.recordedAt }),
        consistency: 'canonical',
      });
      const after = parseTemporalScope({
        ...(input.toValidAt === undefined ? {} : { validAt: input.toValidAt }),
        ...(input.toRecordedAt === undefined ? {} : { recordedAt: input.toRecordedAt }),
        consistency: 'canonical',
      });
      const result = await context.temporalDiffs.compare(context.namespace, before, after, input.limit);
      return temporalSuccess('diff', {
        from: input.from,
        to: input.to,
        ...result,
      });
    } catch (error) {
      return temporalFailureFromUnknown('diff', error);
    }
  },
  exitCode(_input, result): number | undefined {
    return temporalExitCode(result);
  },
};
