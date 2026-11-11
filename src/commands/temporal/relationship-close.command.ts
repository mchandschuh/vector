import type { Argv } from 'yargs';
import type { FailureEnvelope } from '../../core/output/envelopes.js';
import type { VdbCommandContext } from '../../core/contracts/VdbCommandContext.js';
import type { VdbCommandModule } from '../../core/contracts/VdbCommandModule.js';
import { temporalExitCode, temporalRouteUnavailable } from './commandSupport.js';

export interface TemporalRelationshipCloseInput {
  readonly segmentId: string;
  readonly validTo?: string;
  readonly reason?: string;
  readonly correlationId?: string;
}

export const temporalRelationshipCloseCommand: VdbCommandModule<
  TemporalRelationshipCloseInput,
  FailureEnvelope
> = {
  apiVersion: 1,
  name: 'temporal relationship close',
  command: 'temporal relationship close <segment-id>',
  describe: 'Close one exact temporal relationship segment',
  examples: ['vector temporal relationship close seg_123 --valid-to 2026-08-12T16:00:00Z --reason deprecated --json'],
  supportsCommandFile: true,
  inputSchema: {
    title: 'temporal relationship close normalized input',
    type: 'object',
    description: 'Normalized input accepted by the temporal relationship close command.',
    required: ['segmentId'],
    additionalProperties: false,
    properties: {
      segmentId: { type: 'string', minLength: 1, description: 'Exact segment identifier to close.' },
      validTo: { type: 'string', minLength: 1, description: 'Optional RFC3339 valid-time end for the close event.' },
      reason: { type: 'string', minLength: 1, description: 'Operator-provided close reason.' },
      correlationId: { type: 'string', minLength: 1, description: 'Optional correlation identifier for lifecycle receipts.' },
    },
  },
  builder(yargs: Argv): Argv {
    return yargs
      .positional('segment-id', {
        type: 'string',
        description: 'Exact segment ID to close',
        demandOption: 'Segment ID is required',
      })
      .option('valid-to', {
        type: 'string',
        description: 'RFC3339 valid-time end for the close action',
      })
      .option('reason', {
        type: 'string',
        description: 'Close reason recorded in the temporal receipt',
      })
      .option('correlation-id', {
        type: 'string',
        description: 'Optional correlation identifier for the close request',
      });
  },
  parse(argv: unknown): TemporalRelationshipCloseInput {
    const args = argv as {
      'segment-id'?: string;
      segmentId?: string;
      validTo?: string;
      reason?: string;
      correlationId?: string;
    };
    return {
      segmentId: args['segment-id'] ?? args.segmentId ?? '',
      validTo: args.validTo,
      reason: args.reason,
      correlationId: args.correlationId,
    };
  },
  async run(_input: TemporalRelationshipCloseInput, _context: VdbCommandContext): Promise<FailureEnvelope> {
    return temporalRouteUnavailable();
  },
  exitCode(_input, result): number | undefined {
    return temporalExitCode(result);
  },
};
