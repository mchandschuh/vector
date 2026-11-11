import type { Argv } from 'yargs';
import type { FailureEnvelope } from '../../core/output/envelopes.js';
import type { VdbCommandContext } from '../../core/contracts/VdbCommandContext.js';
import type { VdbCommandModule } from '../../core/contracts/VdbCommandModule.js';
import { temporalExitCode, temporalRouteUnavailable } from './commandSupport.js';

export interface TemporalRelationshipDisputeInput {
  readonly segmentId: string;
  readonly reason?: string;
  readonly evidenceRef?: string;
  readonly correlationId?: string;
}

export const temporalRelationshipDisputeCommand: VdbCommandModule<
  TemporalRelationshipDisputeInput,
  FailureEnvelope
> = {
  apiVersion: 1,
  name: 'temporal relationship dispute',
  command: 'temporal relationship dispute <segment-id>',
  describe: 'Dispute one exact temporal relationship segment revision',
  examples: ['vector temporal relationship dispute seg_123 --reason "invalid evidence" --json'],
  supportsCommandFile: true,
  inputSchema: {
    title: 'temporal relationship dispute normalized input',
    type: 'object',
    description: 'Normalized input accepted by the temporal relationship dispute command.',
    required: ['segmentId'],
    additionalProperties: false,
    properties: {
      segmentId: { type: 'string', minLength: 1, description: 'Exact segment identifier to dispute.' },
      reason: { type: 'string', minLength: 1, description: 'Dispute reason recorded in lifecycle receipts.' },
      evidenceRef: { type: 'string', minLength: 1, description: 'Optional exact evidence reference that supports the dispute.' },
      correlationId: { type: 'string', minLength: 1, description: 'Optional correlation identifier for dispute requests.' },
    },
  },
  builder(yargs: Argv): Argv {
    return yargs
      .positional('segment-id', {
        type: 'string',
        description: 'Exact segment ID to dispute',
        demandOption: 'Segment ID is required',
      })
      .option('reason', {
        type: 'string',
        description: 'Dispute reason',
      })
      .option('evidence-ref', {
        type: 'string',
        description: 'Optional exact evidence reference for dispute context',
      })
      .option('correlation-id', {
        type: 'string',
        description: 'Optional correlation identifier for the dispute request',
      });
  },
  parse(argv: unknown): TemporalRelationshipDisputeInput {
    const args = argv as {
      'segment-id'?: string;
      segmentId?: string;
      reason?: string;
      evidenceRef?: string;
      correlationId?: string;
    };
    return {
      segmentId: args['segment-id'] ?? args.segmentId ?? '',
      reason: args.reason,
      evidenceRef: args.evidenceRef,
      correlationId: args.correlationId,
    };
  },
  async run(_input: TemporalRelationshipDisputeInput, _context: VdbCommandContext): Promise<FailureEnvelope> {
    return temporalRouteUnavailable();
  },
  exitCode(_input, result): number | undefined {
    return temporalExitCode(result);
  },
};
