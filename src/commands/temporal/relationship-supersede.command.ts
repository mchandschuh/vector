import type { Argv } from 'yargs';
import type { FailureEnvelope } from '../../core/output/envelopes.js';
import type { VdbCommandContext } from '../../core/contracts/VdbCommandContext.js';
import type { VdbCommandModule } from '../../core/contracts/VdbCommandModule.js';
import { temporalExitCode, temporalRouteUnavailable } from './commandSupport.js';

export interface TemporalRelationshipSupersedeInput {
  readonly segmentId: string;
  readonly replacementSourceRecordId?: string;
  readonly replacementTargetRecordId?: string;
  readonly reason?: string;
  readonly correlationId?: string;
}

export const temporalRelationshipSupersedeCommand: VdbCommandModule<
  TemporalRelationshipSupersedeInput,
  FailureEnvelope
> = {
  apiVersion: 1,
  name: 'temporal relationship supersede',
  command: 'temporal relationship supersede <segment-id>',
  describe: 'Supersede one exact temporal relationship segment with replacement input',
  examples: ['vector temporal relationship supersede seg_123 --replacement-source-record-id source_v2 --replacement-target-record-id target_v3 --json'],
  supportsCommandFile: true,
  inputSchema: {
    title: 'temporal relationship supersede normalized input',
    type: 'object',
    description: 'Normalized input accepted by the temporal relationship supersede command.',
    required: ['segmentId'],
    additionalProperties: false,
    properties: {
      segmentId: { type: 'string', minLength: 1, description: 'Exact segment identifier to supersede.' },
      replacementSourceRecordId: { type: 'string', minLength: 1, description: 'Optional replacement source exact record version ID.' },
      replacementTargetRecordId: { type: 'string', minLength: 1, description: 'Optional replacement target exact record version ID.' },
      reason: { type: 'string', minLength: 1, description: 'Supersede reason recorded in lifecycle receipts.' },
      correlationId: { type: 'string', minLength: 1, description: 'Optional correlation identifier for the supersede request.' },
    },
  },
  builder(yargs: Argv): Argv {
    return yargs
      .positional('segment-id', {
        type: 'string',
        description: 'Exact segment ID to supersede',
        demandOption: 'Segment ID is required',
      })
      .option('replacement-source-record-id', {
        type: 'string',
        description: 'Replacement source exact record version ID',
      })
      .option('replacement-target-record-id', {
        type: 'string',
        description: 'Replacement target exact record version ID',
      })
      .option('reason', {
        type: 'string',
        description: 'Supersede reason',
      })
      .option('correlation-id', {
        type: 'string',
        description: 'Optional correlation identifier for the supersede request',
      });
  },
  parse(argv: unknown): TemporalRelationshipSupersedeInput {
    const args = argv as {
      'segment-id'?: string;
      segmentId?: string;
      replacementSourceRecordId?: string;
      replacementTargetRecordId?: string;
      reason?: string;
      correlationId?: string;
    };
    return {
      segmentId: args['segment-id'] ?? args.segmentId ?? '',
      replacementSourceRecordId: args.replacementSourceRecordId,
      replacementTargetRecordId: args.replacementTargetRecordId,
      reason: args.reason,
      correlationId: args.correlationId,
    };
  },
  async run(_input: TemporalRelationshipSupersedeInput, _context: VdbCommandContext): Promise<FailureEnvelope> {
    return temporalRouteUnavailable();
  },
  exitCode(_input, result): number | undefined {
    return temporalExitCode(result);
  },
};
