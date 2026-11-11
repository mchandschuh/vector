import type { Argv } from 'yargs';
import type { VdbCommandContext } from '../../core/contracts/VdbCommandContext.js';
import type { VdbCommandModule } from '../../core/contracts/VdbCommandModule.js';
import { temporalExitCode, temporalFailureFromUnknown } from './commandSupport.js';
import { temporalSuccess } from '../../core/temporal/contracts.js';
import { temporalInterval, unknownValidTime } from '../../core/temporal/values.js';

export interface TemporalRelationshipCorrectInput {
  readonly segmentId: string;
  readonly ifRevision?: string;
  readonly validFrom?: string;
  readonly validTo?: string;
  readonly reason?: string;
  readonly correlationId?: string;
}

export const temporalRelationshipCorrectCommand: VdbCommandModule<
  TemporalRelationshipCorrectInput,
  ReturnType<typeof temporalSuccess> | ReturnType<typeof temporalFailureFromUnknown>
> = {
  apiVersion: 1,
  name: 'temporal relationship correct',
  command: 'temporal relationship correct <segment-id>',
  describe: 'Correct one exact temporal relationship segment revision',
  examples: ['vector temporal relationship correct seg_123 --if-revision rev_123 --valid-from 2026-01-01T00:00:00Z --json'],
  supportsCommandFile: true,
  inputSchema: {
    title: 'temporal relationship correct normalized input',
    type: 'object',
    description: 'Normalized input accepted by the temporal relationship correct command.',
    required: ['segmentId'],
    additionalProperties: false,
    properties: {
      segmentId: { type: 'string', minLength: 1, description: 'Exact segment identifier to correct.' },
      ifRevision: { type: 'string', minLength: 1, description: 'Expected effective revision identifier for CAS correction.' },
      validFrom: { type: 'string', minLength: 1, description: 'Optional corrected RFC3339 valid-time start.' },
      validTo: { type: 'string', minLength: 1, description: 'Optional corrected RFC3339 valid-time end.' },
      reason: { type: 'string', minLength: 1, description: 'Correction reason recorded in lifecycle receipts.' },
      correlationId: { type: 'string', minLength: 1, description: 'Optional correlation identifier for correction requests.' },
    },
  },
  builder(yargs: Argv): Argv {
    return yargs
      .positional('segment-id', {
        type: 'string',
        description: 'Exact segment ID to correct',
        demandOption: 'Segment ID is required',
      })
      .option('if-revision', {
        type: 'string',
        description: 'Expected effective revision ID for correction CAS checks',
      })
      .option('valid-from', {
        type: 'string',
        description: 'Corrected RFC3339 valid-time start',
      })
      .option('valid-to', {
        type: 'string',
        description: 'Corrected RFC3339 valid-time end',
      })
      .option('reason', {
        type: 'string',
        description: 'Correction reason',
      })
      .option('correlation-id', {
        type: 'string',
        description: 'Optional correlation identifier for the correction request',
      });
  },
  parse(argv: unknown): TemporalRelationshipCorrectInput {
    const args = argv as {
      'segment-id'?: string;
      segmentId?: string;
      ifRevision?: string;
      validFrom?: string;
      validTo?: string;
      reason?: string;
      correlationId?: string;
    };
    return {
      segmentId: args['segment-id'] ?? args.segmentId ?? '',
      ifRevision: args.ifRevision,
      validFrom: args.validFrom,
      validTo: args.validTo,
      reason: args.reason,
      correlationId: args.correlationId,
    };
  },
  async run(input: TemporalRelationshipCorrectInput, context: VdbCommandContext) {
    if (!input.ifRevision) return temporalFailureFromUnknown('relationship correct', Object.assign(new Error('Expected revision is required.'), { code: 'TEMPORAL_SCOPE_INVALID' }));
    try {
      const validTime = input.validFrom
        ? temporalInterval(input.validFrom, input.validTo)
        : unknownValidTime(input.reason ?? 'operator-correction', 'cli');
      return temporalSuccess('relationship correct', await context.temporalCorrections.correct({
        namespace: context.namespace,
        segmentId: input.segmentId,
        expectedRevisionId: input.ifRevision,
        validTime,
        actor: { kind: 'service', id: 'cli' },
        correlationId: input.correlationId,
      }));
    } catch (error) { return temporalFailureFromUnknown('relationship correct', error); }
  },
  exitCode(_input, result): number | undefined {
    return temporalExitCode(result);
  },
};
