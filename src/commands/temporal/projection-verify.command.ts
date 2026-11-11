import type { Argv } from 'yargs';
import type { VdbCommandContext } from '../../core/contracts/VdbCommandContext.js';
import type { VdbCommandModule } from '../../core/contracts/VdbCommandModule.js';
import { temporalSuccess } from '../../core/temporal/contracts.js';
import { temporalExitCode, temporalFailureFromUnknown } from './commandSupport.js';

export interface TemporalProjectionVerifyInput {
  readonly expectedWatermark?: string;
  readonly projectionName: string;
}

export const temporalProjectionVerifyCommand: VdbCommandModule<
  TemporalProjectionVerifyInput,
  ReturnType<typeof temporalSuccess> | ReturnType<typeof temporalFailureFromUnknown>
> = {
  apiVersion: 1,
  name: 'temporal projection verify',
  command: 'temporal projection verify',
  describe: 'Verify temporal projection consistency against canonical history',
  examples: ['vector temporal projection verify --expected-watermark 83 --json'],
  supportsCommandFile: true,
  inputSchema: {
    title: 'temporal projection verify normalized input',
    type: 'object',
    description: 'Normalized input accepted by the temporal projection verify command.',
    required: ['projectionName'],
    additionalProperties: false,
    properties: {
      expectedWatermark: { type: 'string', pattern: '^(?:0|[1-9][0-9]*)$', description: 'Optional expected source-sequence watermark for verification.' },
      projectionName: { type: 'string', minLength: 1, description: 'Projection name to verify against canonical temporal events.' },
    },
  },
  builder(yargs: Argv): Argv {
    return yargs
      .option('expected-watermark', {
        type: 'string',
        description: 'Optional expected source-sequence watermark for verification',
      })
      .option('projection-name', {
        type: 'string',
        default: 'temporal-read-model',
        description: 'Projection name to verify against canonical temporal events',
      });
  },
  parse(argv: unknown): TemporalProjectionVerifyInput {
    const args = argv as {
      expectedWatermark?: string;
      projectionName?: string;
    };
    return {
      expectedWatermark: args.expectedWatermark,
      projectionName: args.projectionName ?? 'temporal-read-model',
    };
  },
  async run(input: TemporalProjectionVerifyInput, context: VdbCommandContext) {
    try {
      return temporalSuccess('projection verify', await context.temporalProjections.verify(
        context.namespace,
        input.projectionName,
        input.expectedWatermark,
      ));
    } catch (error) {
      return temporalFailureFromUnknown('projection verify', error);
    }
  },
  exitCode(_input, result): number | undefined {
    return temporalExitCode(result);
  },
};
