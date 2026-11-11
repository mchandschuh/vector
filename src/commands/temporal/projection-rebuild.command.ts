import type { Argv } from 'yargs';
import type { VdbCommandContext } from '../../core/contracts/VdbCommandContext.js';
import type { VdbCommandModule } from '../../core/contracts/VdbCommandModule.js';
import { temporalSuccess } from '../../core/temporal/contracts.js';
import { temporalExitCode, temporalFailureFromUnknown } from './commandSupport.js';

export interface TemporalProjectionRebuildInput {
  readonly throughWatermark?: string;
  readonly projectionName: string;
}

export const temporalProjectionRebuildCommand: VdbCommandModule<
  TemporalProjectionRebuildInput,
  ReturnType<typeof temporalSuccess> | ReturnType<typeof temporalFailureFromUnknown>
> = {
  apiVersion: 1,
  name: 'temporal projection rebuild',
  command: 'temporal projection rebuild',
  describe: 'Rebuild the temporal read-model projection from canonical history',
  examples: ['vector temporal projection rebuild --through-watermark 83 --json'],
  supportsCommandFile: true,
  inputSchema: {
    title: 'temporal projection rebuild normalized input',
    type: 'object',
    description: 'Normalized input accepted by the temporal projection rebuild command.',
    required: ['projectionName'],
    additionalProperties: false,
    properties: {
      throughWatermark: { type: 'string', pattern: '^(?:0|[1-9][0-9]*)$', description: 'Optional source-sequence watermark upper bound for rebuild work.' },
      projectionName: { type: 'string', minLength: 1, description: 'Projection name to rebuild from canonical temporal events.' },
    },
  },
  builder(yargs: Argv): Argv {
    return yargs
      .option('through-watermark', {
        type: 'string',
        description: 'Optional source-sequence watermark upper bound for rebuild work',
      })
      .option('projection-name', {
        type: 'string',
        default: 'temporal-read-model',
        description: 'Projection name to rebuild from canonical temporal events',
      });
  },
  parse(argv: unknown): TemporalProjectionRebuildInput {
    const args = argv as {
      throughWatermark?: string;
      projectionName?: string;
    };
    return {
      throughWatermark: args.throughWatermark,
      projectionName: args.projectionName ?? 'temporal-read-model',
    };
  },
  async run(input: TemporalProjectionRebuildInput, context: VdbCommandContext) {
    try {
      if (context.dryRun) {
        return temporalSuccess('projection rebuild', {
          dryRun: true,
          namespace: context.namespace,
          projectionName: input.projectionName,
          ...(input.throughWatermark === undefined ? {} : { throughWatermark: input.throughWatermark }),
        });
      }
      return temporalSuccess('projection rebuild', await context.temporalProjections.rebuild(
        context.namespace,
        input.projectionName,
        input.throughWatermark,
        context.clock.now(),
      ));
    } catch (error) {
      return temporalFailureFromUnknown('projection rebuild', error);
    }
  },
  exitCode(_input, result): number | undefined {
    return temporalExitCode(result);
  },
};
