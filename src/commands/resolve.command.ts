/**
 * vector resolve command
 *
 * Namespace-qualified read-only resolution of a QualifiedLogicalRef (P4-02/P4-06).
 * This is resolution-shape validation plus a public record read — never an
 * authorization decision and never a cross-namespace write. A bare local ID is
 * same-namespace shorthand only; this command always requires an explicit namespace
 * positional, so every invocation is inherently a qualified reference.
 */

import type { Argv } from 'yargs';
import type { VdbCommandModule } from '../core/contracts/VdbCommandModule.js';
import type { VdbCommandContext } from '../core/contracts/VdbCommandContext.js';
import { resolveCrossNamespaceEndpoint } from '../core/relationships/crossNamespacePolicy.js';

export interface ResolveInput {
  namespace: string;
  logicalId: string;
  versionId?: string;
}

export interface ResolveResult {
  namespace: string;
  logicalId: string;
  recordId: string;
  version: number;
  logicalType: string;
}

export const resolveCommand: VdbCommandModule<ResolveInput, ResolveResult> = {
  apiVersion: 1,
  name: 'resolve',
  command: 'resolve <namespace> <logical-id>',
  describe: 'Resolve a namespace-qualified logical reference to its current record identity',
  examples: [
    'vector resolve project-a decision-1',
    'vector resolve project-a decision-1 --version-id rec_abc123',
  ],
  supportsCommandFile: true,
  inputSchema: {
    title: 'resolve normalized input',
    type: 'object',
    description: 'Normalized input accepted by the resolve command.',
    required: ['namespace', 'logicalId'],
    additionalProperties: false,
    properties: {
      namespace: { type: 'string', minLength: 1, description: 'Namespace of the qualified reference.' },
      logicalId: { type: 'string', minLength: 1, description: 'Logical identifier of the qualified reference.' },
      versionId: { type: 'string', minLength: 1, description: 'Optional exact record version identifier to require.' },
    },
  },

  builder(yargs: Argv): Argv {
    return yargs
      .positional('namespace', {
        type: 'string',
        description: 'Namespace of the qualified reference',
        demandOption: 'Namespace is required',
      })
      .positional('logical-id', {
        type: 'string',
        description: 'Logical identifier of the qualified reference',
        demandOption: 'Logical ID is required',
      })
      .option('version-id', {
        type: 'string',
        description: 'Optional exact record version identifier to require',
      });
  },

  parse(argv: unknown): ResolveInput {
    const args = argv as { namespace?: string; 'logical-id'?: string; 'version-id'?: string };
    return {
      namespace: args.namespace ?? '',
      logicalId: args['logical-id'] ?? '',
      versionId: args['version-id'],
    };
  },

  async run(input: ResolveInput, context: VdbCommandContext): Promise<ResolveResult> {
    const qualified = resolveCrossNamespaceEndpoint({
      namespace: input.namespace,
      logicalId: input.logicalId,
      ...(input.versionId ? { versionId: input.versionId } : {}),
    });

    if (context.dryRun) {
      return {
        namespace: qualified.namespace,
        logicalId: qualified.logicalId,
        recordId: 'would-be-resolved',
        version: 0,
        logicalType: 'would-be-resolved',
      };
    }

    const record = await context.records.get(qualified.logicalId, qualified.namespace);
    const history = await context.records.getHistory(qualified.logicalId, qualified.namespace);
    const current = history.find((version) => version.isCurrent);
    if (!current) throw new Error(`Record '${qualified.namespace}/${qualified.logicalId}' has no current version.`);
    return {
      namespace: record.namespace,
      logicalId: record.logicalId,
      recordId: current.recordId,
      version: record.currentVersion,
      logicalType: record.logicalType,
    };
  },
};
