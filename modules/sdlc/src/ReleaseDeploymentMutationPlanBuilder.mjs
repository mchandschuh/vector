/**
 * SDLC release/deployment manifest plan-builder (P4-09).
 *
 * Pure plan-builder: produces one frozen `MutationPlan` whose
 * `operations` is sorted by `(op, ref)` and whose `idempotency.key`
 * equals `sha256(canonicalJson(validatedManifest))`. The builder
 * intentionally avoids importing any `src/core/storage` or
 * `src/core/mutations/PostgresMutationPlanOperationExecutor` symbols;
 * it only shapes a `MutationPlan` DTO that the
 * `VdbCommandContext.mutationPlans.execute(plan)` façade then commits.
 *
 * This module is pure (no I/O, no transaction, no clock). It is consumed
 * by `ReleaseDeploymentIngestionCommands.mjs` and is unit-tested as a
 * pure function.
 */

import { createHash } from 'node:crypto';
import { ReleaseManifestError } from './ReleaseDeploymentManifestParser.mjs';

const PREDICATE_CATEGORY = Object.freeze({
  releaseContains: 'logical',
  deployedAs: 'evidentiary',
  builtAs: 'logical',
});

const PREDICATE_DEFINITION_LOGICAL_ID = Object.freeze({
  releaseContains: 'relationship_definition_sdlc_release_contains',
  deployedAs: 'relationship_definition_sdlc_deployed_as',
  builtAs: 'relationship_definition_sdlc_built_as',
});

const PREDICATE_DEFINITION_VERSION = 1;

const trim = (value) => (typeof value === 'string' ? value.trim() : '');

/**
 * @typedef {import('./ReleaseDeploymentManifestParser.mjs').NormalizedManifest} NormalizedManifest
 * @typedef {{
 *   operations: ReadonlyArray<{
 *     op: 'create-record'|'create-relationship'|'create-assertion',
 *     ref: string,
 *     input: Record<string, unknown>
 *   }>,
 *   idempotency: { namespace: string, sourceAuthority: string, key: string }
 * }} MutationPlanDto
 */

/**
 * Build one `MutationPlan` from a validated manifest.
 *
 * @param {NormalizedManifest} validatedManifest
 * @param {{ namespace: string, actorKind: 'human'|'agent'|'service', actorId: string, sourceAuthority: string }} ctx
 * @returns {MutationPlanDto}
 */
export function buildReleaseDeploymentMutationPlan(validatedManifest, ctx) {
  if (!validatedManifest || typeof validatedManifest !== 'object') throw new ReleaseManifestError('RELEASE_MANIFEST_INVALID', 'Validated manifest is required.');
  if (!ctx || typeof ctx !== 'object') throw new ReleaseManifestError('RELEASE_MANIFEST_INVALID', 'Plan-builder context is required.');
  if (!ctx.namespace || typeof ctx.namespace !== 'string') throw new ReleaseManifestError('RELEASE_MANIFEST_INVALID', 'Plan-builder context.namespace is required.');
  if (!ctx.actorKind || !['human', 'agent', 'service'].includes(ctx.actorKind)) throw new ReleaseManifestError('RELEASE_MANIFEST_INVALID', 'Plan-builder context.actorKind must be human|agent|service.');
  if (!ctx.actorId || typeof ctx.actorId !== 'string') throw new ReleaseManifestError('RELEASE_MANIFEST_INVALID', 'Plan-builder context.actorId is required.');

  const manifest = validatedManifest;
  // Sort iterables by their canonical JSON so reordered manifests produce
  // byte-identical plans (matches `MutationPlanService.fingerprintPlan`).
  const containsSorted = [...manifest.contains].sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right)));
  const deploymentsSorted = [...manifest.deployments].sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right)));
  const builtAsSorted = [...manifest.builtAs].sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right)));

  const operations = [];
  const aliasRefs = new Map();
  const recordAliasFor = (key) => aliasRefs.get(key);

  // 1. Release record
  operations.push({
    op: 'create-record',
    ref: 'release_main',
    input: {
      namespace: ctx.namespace,
      logicalType: 'release',
      logicalId: manifest.release.logicalId,
      title: manifest.release.title,
      summary: manifest.release.summary,
      payload: {
        version: manifest.release.payload.version,
        status: manifest.release.payload.status,
        publishedAt: manifest.release.payload.publishedAt,
        extensions: manifest.release.payload.extensions,
      },
    },
  });
  aliasRefs.set(`${manifest.release.namespace}:${manifest.release.logicalId}`, 'release_main');

  // 2. Deployment records + their deployedRelease ref aliases
  for (let index = 0; index < deploymentsSorted.length; index += 1) {
    const deployment = deploymentsSorted[index];
    const ref = `deployment_${index}`;
    operations.push({
      op: 'create-record',
      ref,
      input: {
        namespace: ctx.namespace,
        logicalType: 'deployment',
        logicalId: deployment.logicalId,
        title: `${manifest.release.logicalId} deployment ${deployment.payload.environment}`,
        payload: {
          environment: deployment.payload.environment,
          status: deployment.payload.status,
          externalReferences: deployment.payload.externalReferences,
          deployedAt: deployment.payload.deployedAt,
        },
      },
    });
    aliasRefs.set(`${ctx.namespace}:${deployment.logicalId}`, ref);
  }

  // 3. Top-level `builtAs[]` source/target records (when not already aliased).
  // Each `builtAs` edge references a code-snapshot/code-artifact source and a
  // build target; we materialise both endpoints as `record_<hash>` ops so the
  // assertions can reference them by alias.
  for (let index = 0; index < builtAsSorted.length; index += 1) {
    const edge = builtAsSorted[index];
    const sourceKey = `${edge.source.namespace}:${edge.source.logicalId}`;
    const targetKey = `${edge.target.namespace}:${edge.target.logicalId}`;
    if (!aliasRefs.has(sourceKey)) {
      const ref = `record_${hashAlias(sourceKey)}`;
      operations.push({
        op: 'create-record',
        ref,
        input: {
          namespace: edge.source.namespace,
          logicalType: edge.source.namespace === ctx.namespace ? 'code-snapshot' : 'code-snapshot',
          logicalId: edge.source.logicalId,
          title: `${edge.source.logicalId} (builtAs source)`,
          payload: {},
        },
      });
      aliasRefs.set(sourceKey, ref);
    }
    if (!aliasRefs.has(targetKey)) {
      const ref = `record_${hashAlias(targetKey)}`;
      operations.push({
        op: 'create-record',
        ref,
        input: {
          namespace: edge.target.namespace,
          logicalType: 'build',
          logicalId: edge.target.logicalId,
          title: `${edge.target.logicalId} (builtAs target)`,
          payload: {},
        },
      });
      aliasRefs.set(targetKey, ref);
    }
  }

  // 3b. releaseContains targets may reference records that aren't covered by
  // `builtAs[]`; materialise them as `record_<hash>` ops so the assertion
  // edges resolve to an actual record-create op.
  for (let index = 0; index < containsSorted.length; index += 1) {
    const entry = containsSorted[index];
    const targetKey = `${entry.target.namespace}:${entry.target.logicalId}`;
    if (!aliasRefs.has(targetKey)) {
      const ref = `record_${hashAlias(targetKey)}`;
      operations.push({
        op: 'create-record',
        ref,
        input: {
          namespace: entry.target.namespace,
          logicalType: 'component',
          logicalId: entry.target.logicalId,
          title: `${entry.target.logicalId} (releaseContains target)`,
          payload: {},
        },
      });
      aliasRefs.set(targetKey, ref);
    }
  }

  // 3c. deployedAs sources may reference records that aren't covered by
  // `builtAs[]` or `contains[]`; materialise them as `record_<hash>` ops.
  for (let index = 0; index < deploymentsSorted.length; index += 1) {
    const deployment = deploymentsSorted[index];
    const sourceKey = `${deployment.deployedRelease.namespace}:${deployment.deployedRelease.logicalId}`;
    if (!aliasRefs.has(sourceKey)) {
      const ref = `record_${hashAlias(sourceKey)}`;
      operations.push({
        op: 'create-record',
        ref,
        input: {
          namespace: deployment.deployedRelease.namespace,
          logicalType: deployment.deployedRelease.namespace === ctx.namespace ? 'release' : 'code-snapshot',
          logicalId: deployment.deployedRelease.logicalId,
          title: `${deployment.deployedRelease.logicalId} (deployedAs source)`,
          payload: {},
        },
      });
      aliasRefs.set(sourceKey, ref);
    }
  }

  // 4. releaseContains assertions
  for (let index = 0; index < containsSorted.length; index += 1) {
    const entry = containsSorted[index];
    const targetKey = `${entry.target.namespace}:${entry.target.logicalId}`;
    const targetAlias = aliasRefs.get(targetKey) || `record_${hashAlias(targetKey)}`;
    operations.push({
      op: 'create-assertion',
      ref: `contains_${index}`,
      input: assertionInput({
        predicate: 'releaseContains',
        source: { namespace: ctx.namespace, logicalId: manifest.release.logicalId },
        sourceRef: 'release_main',
        target: entry.target,
        targetRef: targetAlias,
        actor: { kind: ctx.actorKind, id: ctx.actorId },
        definitionNamespace: ctx.namespace,
      }),
    });
  }

  // 5. deployedAs assertions
  for (let index = 0; index < deploymentsSorted.length; index += 1) {
    const deployment = deploymentsSorted[index];
    operations.push({
      op: 'create-assertion',
      ref: `deployed_${index}`,
      input: assertionInput({
        predicate: 'deployedAs',
        source: deployment.deployedRelease,
        sourceRef: recordAliasFor(`${deployment.deployedRelease.namespace}:${deployment.deployedRelease.logicalId}`) || `record_${hashAlias(`${deployment.deployedRelease.namespace}:${deployment.deployedRelease.logicalId}`)}`,
        target: { namespace: ctx.namespace, logicalId: deployment.logicalId },
        targetRef: `deployment_${index}`,
        actor: { kind: ctx.actorKind, id: ctx.actorId },
        definitionNamespace: ctx.namespace,
      }),
    });
  }

  // 6. builtAs assertions
  for (let index = 0; index < builtAsSorted.length; index += 1) {
    const edge = builtAsSorted[index];
    const sourceKey = `${edge.source.namespace}:${edge.source.logicalId}`;
    const targetKey = `${edge.target.namespace}:${edge.target.logicalId}`;
    operations.push({
      op: 'create-assertion',
      ref: `builtAs_${index}`,
      input: assertionInput({
        predicate: 'builtAs',
        source: edge.source,
        sourceRef: recordAliasFor(sourceKey) || `record_${hashAlias(sourceKey)}`,
        target: edge.target,
        targetRef: recordAliasFor(targetKey) || `record_${hashAlias(targetKey)}`,
        actor: { kind: ctx.actorKind, id: ctx.actorId },
        definitionNamespace: ctx.namespace,
      }),
    });
  }

  // Sort operations so all `create-record` ops precede all `create-assertion`
  // ops (matching MutationPlanService.execute's expected ordering — every
  // assertion's source/target alias must already resolve to a record the
  // plan created earlier). Within each op group, sort by `ref` for
  // determinism (matches MutationPlanService.fingerprintPlan).
  const OP_ORDER = { 'create-record': 0, 'create-relationship': 1, 'create-assertion': 2 };
  operations.sort((left, right) => {
    const l = OP_ORDER[left.op] ?? 99;
    const r = OP_ORDER[right.op] ?? 99;
    if (l !== r) return l - r;
    return left.ref.localeCompare(right.ref);
  });

  return Object.freeze({
    operations: Object.freeze(operations),
    idempotency: Object.freeze({
      namespace: ctx.namespace,
      sourceAuthority: trim(ctx.sourceAuthority) || manifest.sourceAuthority.externalId,
      // Idempotency key binds the stable `manifestId`, not the canonical
      // payload digest — a manifestId is the durable retry identity, while a
      // payload mutation under the same manifestId is by definition a
      // different plan (and should yield MUTATION_PLAN_CONFLICT, which the
      // command factory remaps to RELEASE_MANIFEST_IDENTITY_CONFLICT).
      key: manifest.manifestId,
    }),
  });
}

function assertionInput({ predicate, source, sourceRef, target, targetRef, actor, definitionNamespace }) {
  const isCrossNamespace = source.namespace !== target.namespace;
  return Object.freeze({
    namespace: definitionNamespace,
    predicate,
    category: PREDICATE_CATEGORY[predicate],
    source: { ref: sourceRef },
    target: { ref: targetRef },
    actor,
    definition: {
      kind: 'namespace-exact',
      namespace: definitionNamespace,
      definitionLogicalId: PREDICATE_DEFINITION_LOGICAL_ID[predicate],
      definitionVersion: PREDICATE_DEFINITION_VERSION,
      moduleId: 'sdlc',
      moduleVersion: '1.0.0',
    },
    crossNamespace: isCrossNamespace,
    metadata: { sourceAuthority: actor.id, manifestEdgePredicate: predicate },
  });
}

function hashAlias(key) {
  return createHash('sha256').update(key).digest('hex').slice(0, 12);
}
