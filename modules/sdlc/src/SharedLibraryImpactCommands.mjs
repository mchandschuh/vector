/**
 * SDLC shared-library/component impact query command factory (P4-08).
 *
 * Constructs the `sdlc impact depends-on` command. The command is a read-only
 * thin adapter over the P4-07 `VdbCommandContext.federatedTraversal` façade:
 * it calls `context.federatedTraversal.traverse(...)` exactly once and composes
 * the result through `composeImpactResult`. It does not call `traverseGraph`
 * directly, does not open a transaction, does not access `StorageProvider`,
 * `relationshipMutations`, `crossNamespaceAssertions`, or `records`. Every
 * cross-namespace node it surfaces was gated by the P4-07 authorization filter.
 *
 * Boundary reference: `phases/04/reconciliation-ledger.md` ("Modules receive only
 * generic façades and immutable validation candidates; they never receive
 * `StorageProviderTx`, a namespace-authorization bypass, or a raw cross-namespace
 * repository handle.").
 */

import { composeImpactResult, ImpactQueryInputError } from './SharedLibraryImpactQuery.mjs';

const DEFAULT_PREDICATES = Object.freeze(['dependsOn', 'requires', 'implements']);
const MAX_DEPTH = 3;

/**
 * @param {unknown} _runtime — passed by `vdbDomainModule.createCommands` for parity
 *   with the other module command factories; the impact query consumes no runtime
 *   fields (it uses `VdbCommandContext` only).
 */
export function createSharedLibraryImpactCommands(_runtime) {
  return [sharedLibraryImpactDependsOnCommand];
}

const sharedLibraryImpactDependsOnCommand = {
  apiVersion: 1,
  name: 'sdlc impact depends-on',
  command: 'sdlc impact depends-on <logical-id>',
  describe: 'List cross-namespace dependents of a shared library / component / external-dependency, gated by the federated traversal authorization filter',
  supportsCommandFile: true,
  inputSchema: {
    title: 'sdlc impact depends-on normalized input',
    type: 'object',
    description: 'Normalized input accepted by the sdlc impact depends-on command.',
    additionalProperties: false,
    required: ['anchorLogicalId'],
    properties: {
      anchorLogicalId: { type: 'string', minLength: 1, description: 'Logical identifier of the anchor record whose dependents are being queried.' },
      anchorNamespace: { type: 'string', minLength: 1, description: 'Namespace of the anchor; must equal the requesting namespace.' },
      maxDepth: { type: 'integer', minimum: 1, maximum: MAX_DEPTH, description: 'Maximum traversal depth (default 2, capped at 3).' },
      predicates: { type: 'array', items: { type: 'string', minLength: 1 }, description: 'Override the default [dependsOn, requires, implements] predicate allow-list.' },
      anchorType: { type: 'string', enum: ['component', 'external-dependency', 'repository', 'code-artifact'], description: 'Optional anchor-type discriminator recorded in the receipt.' },
    },
  },

  builder(yargs) {
    return yargs
      .positional('logical-id', { type: 'string', demandOption: 'logical-id is required', description: 'Logical identifier of the anchor record whose dependents are being queried.' })
      .option('anchor-namespace', { type: 'string', description: 'Namespace of the anchor; must equal the requesting namespace.' })
      .option('max-depth', { type: 'number', description: 'Maximum traversal depth (default 2, capped at 3).' })
      .option('predicates', { type: 'array', string: true, description: 'Override the default [dependsOn, requires, implements] predicate allow-list.' })
      .option('anchor-type', { type: 'string', choices: ['component', 'external-dependency', 'repository', 'code-artifact'], description: 'Optional anchor-type discriminator.' });
  },

  parse(argv) {
    const a = argv ?? {};
    const predicates = Array.isArray(a.predicates) ? a.predicates.map(String) : undefined;
    return {
      anchorLogicalId: String(a['logical-id'] ?? ''),
      anchorNamespace: a['anchor-namespace'] !== undefined ? String(a['anchor-namespace']) : undefined,
      maxDepth: a['max-depth'] !== undefined ? Number(a['max-depth']) : undefined,
      predicates,
      anchorType: a['anchor-type'] !== undefined ? String(a['anchor-type']) : undefined,
    };
  },

  /**
   * @param {{ anchorLogicalId: string; anchorNamespace?: string; maxDepth?: number; predicates?: string[]; anchorType?: string }} input
   * @param {{ namespace: string; federatedTraversal: { traverse: (req: unknown) => Promise<unknown> }; relationshipDefinitionResolver?: { resolve: (p: string) => unknown } }} context
   */
  async run(input, context) {
    if (!context || !context.federatedTraversal || typeof context.federatedTraversal.traverse !== 'function') {
      throw new Error('sdlc impact depends-on requires VdbCommandContext.federatedTraversal (P4-07)');
    }

    const requestingNamespace = context.namespace;
    const anchorNamespace = input.anchorNamespace ?? requestingNamespace;
    if (anchorNamespace !== requestingNamespace) {
      throw new ImpactQueryInputError(`sdlc impact depends-on: anchorNamespace (${anchorNamespace}) must equal the requesting namespace (${requestingNamespace})`, 'CROSS_NAMESPACE_ANCHOR_NOT_OWNED');
    }
    if (!input.anchorLogicalId) {
      throw new ImpactQueryInputError('sdlc impact depends-on: anchorLogicalId is required', 'CROSS_NAMESPACE_ANCHOR_INVALID');
    }

    const predicates = input.predicates ?? DEFAULT_PREDICATES;
    if (context.relationshipDefinitionResolver) {
      for (const predicate of predicates) {
        try {
          context.relationshipDefinitionResolver.resolve(predicate);
        } catch {
          throw new ImpactQueryInputError(`sdlc impact depends-on: predicate "${predicate}" is not installed in any namespace's relationship definitions`, 'CROSS_NAMESPACE_ANCHOR_INVALID');
        }
      }
    }

    const maxDepth = Math.min(MAX_DEPTH, Math.max(1, input.maxDepth ?? 2));

    const anchor = { namespace: anchorNamespace, logicalId: input.anchorLogicalId };

    // P4-07 façade is the only read path. No transaction. No repository handle.
    const traversalResult = await context.federatedTraversal.traverse({
      requestingNamespace,
      anchorLogicalId: input.anchorLogicalId,
      allowedPredicates: predicates,
      maxDepth,
    });

    const result = composeImpactResult(anchor, traversalResult, input.anchorType ? { eligibleAnchorLogicalTypes: [input.anchorType] } : undefined);
    return result;
  },
};