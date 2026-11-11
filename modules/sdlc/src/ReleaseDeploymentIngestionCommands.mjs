/**
 * SDLC release/deployment manifest ingestion command factory (P4-09).
 *
 * Constructs the `sdlc release-deployment ingest` command. The command is
 * a thin adapter over the existing `VdbCommandContext.mutationPlans.execute`
 * façade: it parses + shape-validates the manifest, builds a
 * `MutationPlan`, and submits it. It does not import `StorageProvider`,
 * `StorageProviderTx`, `MutationPlanOperationExecutor`, or
 * `PostgresMutationPlanOperationExecutor` (per
 * `phases/04/reconciliation-ledger.md`'s module-receives-façades-only
 * rule).
 */

import { ReleaseManifestError } from './ReleaseDeploymentManifestParser.mjs';
import { validateReleaseDeploymentManifest } from './ReleaseDeploymentManifestValidator.mjs';
import { buildReleaseDeploymentMutationPlan } from './ReleaseDeploymentMutationPlanBuilder.mjs';

const INPUT_SCHEMA = {
  title: 'SDLC release/deployment manifest ingestion',
  type: 'object',
  additionalProperties: false,
  required: ['manifestId', 'capturedAt', 'sourceAuthority', 'actorKind', 'actorId', 'release'],
  properties: {
    manifestId: { type: 'string', minLength: 1, description: 'Stable manifest identity, bound to the idempotency key.' },
    capturedAt: { type: 'string', minLength: 1, description: 'ISO-8601 UTC instant the manifest was captured.' },
    sourceAuthority: {
      type: 'object',
      additionalProperties: false,
      required: ['system', 'externalId'],
      properties: {
        system: { type: 'string', minLength: 1 },
        externalId: { type: 'string', minLength: 1 },
      },
    },
    actorKind: { type: 'string', enum: ['human', 'agent', 'service'] },
    actorId: { type: 'string', minLength: 1 },
    release: {
      type: 'object',
      additionalProperties: true,
      required: ['logicalId', 'title', 'payload'],
      properties: {
        namespace: { type: 'string', minLength: 1 },
        logicalId: { type: 'string', minLength: 1 },
        title: { type: 'string', minLength: 1 },
        summary: { type: 'string' },
        payload: {
          type: 'object',
          additionalProperties: true,
          required: ['version', 'status'],
          properties: {
            version: { type: 'string', minLength: 1 },
            status: { type: 'string', enum: ['draft', 'published', 'withdrawn'] },
            publishedAt: { type: 'string' },
            extensions: { type: 'object' },
          },
        },
      },
    },
    contains: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['predicate', 'target'],
        properties: {
          predicate: { type: 'string', minLength: 1 },
          target: {
            type: 'object',
            additionalProperties: false,
            required: ['namespace', 'logicalId'],
            properties: {
              namespace: { type: 'string', minLength: 1 },
              logicalId: { type: 'string', minLength: 1 },
            },
          },
        },
      },
    },
    deployments: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['logicalId', 'payload', 'deployedRelease'],
        properties: {
          logicalId: { type: 'string', minLength: 1 },
          payload: {
            type: 'object',
            additionalProperties: true,
            required: ['environment', 'status', 'externalReferences'],
            properties: {
              environment: { type: 'string', minLength: 1 },
              status: { type: 'string', enum: ['planned', 'running', 'succeeded', 'failed', 'rolled-back', 'cancelled'] },
              externalReferences: {
                type: 'array',
                minItems: 1,
                items: {
                  type: 'object',
                  additionalProperties: false,
                  required: ['system', 'externalId'],
                  properties: {
                    system: { type: 'string', minLength: 1 },
                    externalId: { type: 'string', minLength: 1 },
                  },
                },
              },
              deployedAt: { type: 'string' },
            },
          },
          deployedRelease: {
            type: 'object',
            additionalProperties: false,
            required: ['namespace', 'logicalId'],
            properties: {
              namespace: { type: 'string', minLength: 1 },
              logicalId: { type: 'string', minLength: 1 },
            },
          },
        },
      },
    },
    builtAs: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['source', 'target'],
        properties: {
          source: {
            type: 'object',
            additionalProperties: false,
            required: ['namespace', 'logicalId'],
            properties: {
              namespace: { type: 'string', minLength: 1 },
              logicalId: { type: 'string', minLength: 1 },
            },
          },
          target: {
            type: 'object',
            additionalProperties: false,
            required: ['namespace', 'logicalId'],
            properties: {
              namespace: { type: 'string', minLength: 1 },
              logicalId: { type: 'string', minLength: 1 },
            },
          },
        },
      },
    },
  },
};

export function createReleaseDeploymentIngestionCommands(_runtime) {
  return [releaseDeploymentIngestCommand];
}

const releaseDeploymentIngestCommand = {
  apiVersion: 1,
  name: 'sdlc release-deployment ingest',
  command: 'sdlc release-deployment ingest',
  describe: 'Atomically ingest a release/deployment manifest as one MutationPlan (P4-09)',
  supportsCommandFile: true,
  inputSchema: INPUT_SCHEMA,

  builder(yargs) {
    return yargs.option('input', {
      type: 'string',
      demandOption: true,
      description: 'JSON release/deployment manifest envelope',
    });
  },

  parse(argv) {
    return JSON.parse(String(argv.input));
  },

  async run(input, context) {
    if (!context || !context.mutationPlans || typeof context.mutationPlans.execute !== 'function') {
      throw new ReleaseManifestError('RELEASE_MANIFEST_INVALID', 'sdlc release-deployment ingest requires VdbCommandContext.mutationPlans.execute');
    }
    if (!context.namespace || typeof context.namespace !== 'string') {
      throw new ReleaseManifestError('RELEASE_MANIFEST_INVALID', 'sdlc release-deployment ingest requires a context.namespace');
    }

    const manifest = validateReleaseDeploymentManifest(input, {
      relationshipDefinitionResolver: context.relationshipDefinitionResolver,
    }).value;
    if (context.relationshipDefinitionResolver && typeof context.relationshipDefinitionResolver.resolve === 'function') {
      const predicates = new Set();
      if (manifest.contains.length) predicates.add({ predicate: 'releaseContains', category: 'logical', targetLogicalType: 'component' });
      if (manifest.deployments.length) predicates.add({ predicate: 'deployedAs', category: 'evidentiary', targetLogicalType: 'deployment' });
      if (manifest.builtAs.length) predicates.add({ predicate: 'builtAs', category: 'logical', targetLogicalType: 'build' });
      for (const { predicate, category, targetLogicalType } of predicates) {
        try {
          await context.relationshipDefinitionResolver.resolve({
            namespace: context.namespace,
            predicate,
            category,
            source: manifest.release,
            sourceLogicalType: 'release',
            target: manifest.release,
            targetLogicalType,
            operation: 'validate',
          });
        } catch (error) {
          throw new ReleaseManifestError('RELEASE_MANIFEST_PREDICATE_UNDEFINED', `Predicate '${predicate}' is not installed in any namespace's relationship definitions: ${error?.message ?? String(error)}`);
        }
      }
    }

    const plan = buildReleaseDeploymentMutationPlan(manifest, {
      namespace: context.namespace,
      actorKind: manifest.actorKind,
      actorId: manifest.actorId,
      sourceAuthority: manifest.sourceAuthority.externalId,
    });

    const operationCount = plan.operations.length;
    const aliasRefs = Object.freeze(plan.operations.map((op) => op.ref));

    if (context.dryRun) {
      return Object.freeze({
        status: 'planned',
        dryRun: true,
        persisted: false,
        manifestId: manifest.manifestId,
        operationCount,
        aliasRefs,
      });
    }

    try {
      const receipt = await context.mutationPlans.execute(plan);
      return Object.freeze({
        status: 'ingested',
        persisted: true,
        manifestId: manifest.manifestId,
        operationCount,
        aliasReceipts: Object.freeze((receipt?.operationReceipts ?? []).map((entry) => ({ ref: entry.ref, op: entry.op, resultId: entry.resultId }))),
      });
    } catch (error) {
      if (error && error.code === 'MUTATION_PLAN_CONFLICT') {
        const remapped = new ReleaseManifestError('RELEASE_MANIFEST_IDENTITY_CONFLICT', `Manifest '${manifest.manifestId}' idempotency key was already used for different plan content.`, { manifestId: manifest.manifestId, originalCode: error.code });
        throw remapped;
      }
      if (error && error.code === 'MUTATION_PLAN_INVALID') {
        const remapped = new ReleaseManifestError('RELEASE_MANIFEST_INVALID', `MutationPlanService.execute rejected manifest '${manifest.manifestId}': ${(error.issues ?? []).join(' ')}`, { manifestId: manifest.manifestId, originalCode: error.code, originalIssues: error.issues ?? [] });
        throw remapped;
      }
      throw error;
    }
  },
};
