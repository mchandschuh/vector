import type { Argv } from 'yargs';
import type { VdbCommandContext } from '../../core/contracts/VdbCommandContext.js';
import type { VdbCommandModule } from '../../core/contracts/VdbCommandModule.js';
import { temporalSuccess, type TemporalConsistency } from '../../core/temporal/contracts.js';
import { parseTemporalScope } from '../../core/temporal/parsers.js';
import type { TemporalQueryResult, TemporalQueryRow } from '../../core/temporal/TemporalQueryService.js';
import {
  temporalExitCode,
  temporalFailureFromUnknown,
} from './commandSupport.js';

export interface TemporalRelationshipsInput {
  readonly cursor?: string;
  readonly validAt?: string;
  readonly recordedAt?: string;
  readonly consistency: TemporalConsistency;
  readonly expectedWatermark?: string;
  readonly includeIndeterminate: boolean;
  readonly limit: number;
}

interface TemporalRelationshipView {
  readonly segmentId: string;
  readonly effectiveRevisionId: string;
  readonly canonicalRelationshipId: string;
  readonly logicalRelationshipId: string;
  readonly predecessorRelationshipId?: string;
  readonly inheritedFromSegmentId?: string;
  readonly predicate: string;
  readonly state: string;
  readonly supportStatus: string;
  readonly sourceRecordId: string;
  readonly targetRecordId: string;
  readonly policyDigest: string;
  readonly effectivePolicyDigest: string;
  readonly ownerAvailability?: { readonly state: 'unavailable' | 'version-mismatch'; readonly moduleId: string; readonly expectedModuleVersion: string; readonly actualModuleVersion: string; };
  readonly validTime: {
    readonly kind: 'known' | 'unknown';
    readonly reason?: string;
    readonly provenance?: string;
  };
}

interface TemporalRelationshipsPayload {
  readonly relationships: readonly TemporalRelationshipView[];
  readonly indeterminateRelationships: readonly TemporalRelationshipView[];
  readonly temporal: {
    readonly validAt?: string;
    readonly recordedAt: string;
    readonly declaredConsistency: TemporalConsistency;
    readonly actualConsistency: TemporalConsistency;
    readonly sourceWatermark: {
      readonly namespace: string;
      readonly sourceSequence: string;
      readonly eventId?: string;
    };
    readonly projectionLag?: {
      readonly reason:
        | 'projection-read-model-unavailable'
        | 'projection-watermark-missing'
        | 'projection-watermark-failed'
        | 'projection-watermark-lagging';
      readonly expected: { readonly namespace: string; readonly sourceSequence: string; readonly eventId?: string };
      readonly actual?: { readonly namespace: string; readonly sourceSequence: string; readonly eventId?: string };
    };
  };
  readonly nextCursor?: string;
  readonly sourceSequence: string;
}

function toRelationshipView(row: TemporalQueryRow): TemporalRelationshipView {
  return {
    segmentId: row.segmentId,
    effectiveRevisionId: row.revisionId,
    canonicalRelationshipId: row.canonicalRelationshipId,
    logicalRelationshipId: row.logicalRelationshipId,
    ...(row.predecessorRelationshipId ? { predecessorRelationshipId: row.predecessorRelationshipId } : {}),
    ...(row.inheritedFromSegmentId ? { inheritedFromSegmentId: row.inheritedFromSegmentId } : {}),
    predicate: row.predicate,
    state: row.state,
    supportStatus: row.supportStatus,
    sourceRecordId: row.sourceRecordId,
    targetRecordId: row.targetRecordId,
    policyDigest: row.policyDigest,
    effectivePolicyDigest: row.effectivePolicyDigest,
    ...(row.ownerAvailability ? { ownerAvailability: row.ownerAvailability } : {}),
    validTime: {
      kind: row.validTimeKind,
      ...(row.validTimeReason ? { reason: row.validTimeReason } : {}),
      ...(row.validTimeProvenance ? { provenance: row.validTimeProvenance } : {}),
    },
  };
}

function toPayload(queryResult: TemporalQueryResult): TemporalRelationshipsPayload {
  return {
    relationships: queryResult.matches.map(toRelationshipView),
    indeterminateRelationships: queryResult.indeterminate.map(toRelationshipView),
    temporal: {
      ...(queryResult.receipt.validAt ? { validAt: queryResult.receipt.validAt } : {}),
      recordedAt: queryResult.receipt.recordedAt,
      declaredConsistency: queryResult.receipt.declaredConsistency,
      actualConsistency: queryResult.receipt.actualConsistency,
      sourceWatermark: queryResult.receipt.sourceWatermark,
      ...(queryResult.receipt.projectionLag ? { projectionLag: queryResult.receipt.projectionLag } : {}),
    },
    ...(queryResult.nextCursor ? { nextCursor: queryResult.nextCursor } : {}),
    sourceSequence: queryResult.sourceSequence,
  };
}

export const temporalRelationshipsCommand: VdbCommandModule<
  TemporalRelationshipsInput,
  ReturnType<typeof temporalSuccess<TemporalRelationshipsPayload>> | ReturnType<typeof temporalFailureFromUnknown>
> = {
  apiVersion: 1,
  name: 'temporal relationships',
  command: 'temporal relationships',
  describe: 'Read bounded canonical temporal relationships',
  examples: [
    'vector temporal relationships --valid-at 2026-01-01T00:00:00Z --include-indeterminate --json',
    'vector temporal relationships --valid-at 2026-01-01T00:00:00Z --consistency projection --expected-watermark 12 --json',
  ],
  supportsCommandFile: true,
  inputSchema: {
    title: 'temporal relationships normalized input',
    type: 'object',
    description: 'Normalized input accepted by the temporal relationships command.',
    required: ['consistency', 'includeIndeterminate', 'limit'],
    additionalProperties: false,
    properties: {
      validAt: { type: 'string', minLength: 1, description: 'RFC3339 valid-time cut. Required when recordedAt is supplied.' },
      cursor: { type: 'string', minLength: 1, description: 'Opaque continuation cursor returned by a prior equivalent temporal relationships page.' },
      recordedAt: { type: 'string', minLength: 1, description: 'RFC3339 recorded-time cut paired with validAt.' },
      consistency: { type: 'string', enum: ['canonical', 'projection'], description: 'Requested read consistency policy.' },
      expectedWatermark: { type: 'string', pattern: '^(?:0|[1-9][0-9]*)$', description: 'Expected canonical source sequence for projection consistency checks.' },
      includeIndeterminate: { type: 'boolean', description: 'Include separately labelled unknown-valid relationships.' },
      limit: { type: 'integer', minimum: 1, maximum: 1000, description: 'Maximum number of relationships to return.' },
    },
  },
  builder(yargs: Argv): Argv {
    return yargs
      .option('valid-at', { type: 'string', description: 'RFC3339 valid-time cut' })
      .option('cursor', { type: 'string', description: 'Opaque continuation cursor; it must retain the original query scope' })
      .option('recorded-at', { type: 'string', description: 'RFC3339 recorded-time cut (requires --valid-at)' })
      .option('consistency', {
        type: 'string',
        choices: ['canonical', 'projection'] as const,
        default: 'canonical',
        description: 'Request canonical or projection consistency',
      })
      .option('expected-watermark', {
        type: 'string',
        description: 'Expected canonical source sequence when --consistency projection is requested',
      })
      .option('include-indeterminate', {
        type: 'boolean',
        default: false,
        description: 'Include unknown-valid relationships separately',
      })
      .option('limit', {
        type: 'number',
        default: 100,
        description: 'Maximum number of relationships to return (1-1000)',
      });
  },
  parse(argv: unknown): TemporalRelationshipsInput {
    const args = argv as {
      validAt?: string;
      cursor?: string;
      recordedAt?: string;
      consistency?: TemporalConsistency;
      expectedWatermark?: string;
      includeIndeterminate?: boolean;
      limit?: number;
    };
    return {
      cursor: args.cursor,
      validAt: args.validAt,
      recordedAt: args.recordedAt,
      consistency: args.consistency ?? 'canonical',
      expectedWatermark: args.expectedWatermark,
      includeIndeterminate: Boolean(args.includeIndeterminate),
      limit: args.limit ?? 100,
    };
  },
  async run(input: TemporalRelationshipsInput, context: VdbCommandContext) {
    const scopeInput = {
      ...(input.validAt ? { validAt: input.validAt } : {}),
      ...(input.recordedAt ? { recordedAt: input.recordedAt } : {}),
      consistency: input.consistency,
      ...(input.expectedWatermark
        ? {
          expectedWatermark: {
            namespace: context.namespace,
            sourceSequence: input.expectedWatermark,
          },
        }
        : {}),
      includeIndeterminate: input.includeIndeterminate,
    };

    let scope;
    try {
      scope = parseTemporalScope(scopeInput);
    } catch (error) {
      return temporalFailureFromUnknown('relationships', error);
    }

    try {
      const result = await context.temporalQueries.list(context.namespace, scope, input.limit, input.cursor);
      return temporalSuccess('relationships', toPayload(result));
    } catch (error) {
      return temporalFailureFromUnknown('relationships', error);
    }
  },
  exitCode(_input, result): number | undefined {
    return temporalExitCode(result);
  },
};