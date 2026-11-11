/**
 * vector relationship cross-namespace create command
 *
 * Explicit, namespace-qualified cross-namespace relationship-assertion creation
 * (P4-D1/P4-D2/P4-D3/P4-06). Always writes an assertion, never a same-namespace-style
 * direct edge. Rejected unless both the generic cross-namespace authorization policy
 * and the governing relationship-type definition's declared `crossNamespace` posture
 * explicitly permit the pair; no module receives the write-path transaction.
 */

import type { Argv } from 'yargs';
import type { VdbCommandModule } from '../../core/contracts/VdbCommandModule.js';
import type { VdbCommandContext } from '../../core/contracts/VdbCommandContext.js';
import type { AssertionMutationResult } from '../../core/assertions/contracts.js';

export interface RelationshipCrossNamespaceCreateInput {
  predicate: string;
  category: 'logical' | 'evidentiary';
  sourceNamespace: string;
  sourceLogicalId: string;
  targetNamespace: string;
  targetLogicalId: string;
  reason?: string;
  confidence?: number;
}

export interface RelationshipCrossNamespaceCreatePlan {
  readonly kind: 'cross-namespace-relationship-assertion-create';
  readonly targetNamespace: string;
  readonly reads: readonly { readonly kind: 'record'; readonly ref: string }[];
  readonly validations: readonly { readonly ruleId: string; readonly outcome: 'pending' }[];
  readonly writes: readonly { readonly kind: 'assertion'; readonly operation: 'create'; readonly identity: { readonly predicate: string } }[];
  readonly provenance: { readonly moduleId?: string };
  readonly warnings: readonly string[];
}

export type RelationshipCrossNamespaceCreateResult =
  | { readonly dryRun: true; readonly plan: RelationshipCrossNamespaceCreatePlan }
  | { readonly dryRun: false; readonly result: AssertionMutationResult };

export const relationshipCrossNamespaceCreateCommand: VdbCommandModule<
  RelationshipCrossNamespaceCreateInput,
  RelationshipCrossNamespaceCreateResult
> = {
  apiVersion: 1,
  name: 'relationship cross-namespace create',
  command: 'relationship cross-namespace create',
  describe: 'Create an explicit, authorization-gated cross-namespace relationship assertion',
  examples: [
    'vector relationship cross-namespace create --predicate dependsOn --category logical --source-namespace service-a --source-id checkout --target-namespace shared-lib --target-id auth-sdk --json',
  ],
  supportsCommandFile: true,
  inputSchema: {
    title: 'relationship cross-namespace create normalized input',
    type: 'object',
    description: 'Normalized input accepted by the relationship cross-namespace create command.',
    required: ['predicate', 'category', 'sourceNamespace', 'sourceLogicalId', 'targetNamespace', 'targetLogicalId'],
    additionalProperties: false,
    properties: {
      predicate: { type: 'string', minLength: 1, description: 'Relationship predicate to create.' },
      category: { type: 'string', enum: ['logical', 'evidentiary'], description: 'Core relationship category.' },
      sourceNamespace: { type: 'string', minLength: 1, description: 'Namespace of the source qualified reference.' },
      sourceLogicalId: { type: 'string', minLength: 1, description: 'Logical identifier of the source qualified reference.' },
      targetNamespace: { type: 'string', minLength: 1, description: 'Namespace of the target qualified reference.' },
      targetLogicalId: { type: 'string', minLength: 1, description: 'Logical identifier of the target qualified reference.' },
      reason: { type: 'string', description: 'Optional explanation for creating the assertion.' },
      confidence: { type: 'number', minimum: 0, maximum: 1, description: 'Optional confidence score between 0 and 1.' },
    },
  },

  builder(yargs: Argv): Argv {
    return yargs
      .option('predicate', { type: 'string', demandOption: 'Predicate is required', description: 'Relationship predicate to create' })
      .option('category', { type: 'string', choices: ['logical', 'evidentiary'] as const, default: 'logical', description: 'Core relationship category' })
      .option('source-namespace', { type: 'string', demandOption: 'Source namespace is required', description: 'Namespace of the source qualified reference' })
      .option('source-id', { type: 'string', demandOption: 'Source logical ID is required', description: 'Logical identifier of the source qualified reference' })
      .option('target-namespace', { type: 'string', demandOption: 'Target namespace is required', description: 'Namespace of the target qualified reference' })
      .option('target-id', { type: 'string', demandOption: 'Target logical ID is required', description: 'Logical identifier of the target qualified reference' })
      .option('reason', { type: 'string', description: 'Optional explanation for creating the assertion' })
      .option('confidence', { type: 'number', description: 'Optional confidence score between 0 and 1' });
  },

  parse(argv: unknown): RelationshipCrossNamespaceCreateInput {
    const args = argv as {
      predicate?: string;
      category?: 'logical' | 'evidentiary';
      'source-namespace'?: string;
      'source-id'?: string;
      'target-namespace'?: string;
      'target-id'?: string;
      reason?: string;
      confidence?: number;
    };
    return {
      predicate: args.predicate ?? '',
      category: args.category ?? 'logical',
      sourceNamespace: args['source-namespace'] ?? '',
      sourceLogicalId: args['source-id'] ?? '',
      targetNamespace: args['target-namespace'] ?? '',
      targetLogicalId: args['target-id'] ?? '',
      reason: args.reason,
      confidence: args.confidence,
    };
  },

  async run(input: RelationshipCrossNamespaceCreateInput, context: VdbCommandContext): Promise<RelationshipCrossNamespaceCreateResult> {
    const source = { namespace: input.sourceNamespace, logicalId: input.sourceLogicalId };
    const target = { namespace: input.targetNamespace, logicalId: input.targetLogicalId };

    if (context.dryRun) {
      return {
        dryRun: true,
        plan: {
          kind: 'cross-namespace-relationship-assertion-create',
          targetNamespace: target.namespace,
          reads: [
            { kind: 'record', ref: `${source.namespace}:${source.logicalId}` },
            { kind: 'record', ref: `${target.namespace}:${target.logicalId}` },
          ],
          validations: [
            { ruleId: 'core.cross-namespace.policy', outcome: 'pending' },
            { ruleId: 'core.cross-namespace.definition-permits', outcome: 'pending' },
          ],
          writes: [{ kind: 'assertion', operation: 'create', identity: { predicate: input.predicate } }],
          provenance: {},
          warnings: [],
        },
      };
    }

    const result = await context.crossNamespaceAssertions.create({
      predicate: input.predicate,
      category: input.category,
      source,
      target,
      actor: { kind: 'agent', id: 'cli' },
      reason: input.reason,
      confidence: input.confidence,
    });
    return { dryRun: false, result };
  },
};
