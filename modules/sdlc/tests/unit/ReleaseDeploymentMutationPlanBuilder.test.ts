import { describe, expect, it } from 'vitest';
import { validateReleaseDeploymentManifest } from '../../src/ReleaseDeploymentManifestValidator.mjs';
import { buildReleaseDeploymentMutationPlan } from '../../src/ReleaseDeploymentMutationPlanBuilder.mjs';

const baseManifest = {
  manifestId: 'm-2026-09-11-001',
  capturedAt: '2026-09-11T00:00:00Z',
  sourceAuthority: { system: 'ci', externalId: 'job-42' },
  actorKind: 'service',
  actorId: 'ci-runner-1',
  release: {
    namespace: 'rdi-svc',
    logicalId: 'r1',
    title: 'Release r1',
    payload: { version: '1.0.0', status: 'published' },
  },
};

describe('SDLC release/deployment mutation plan-builder', () => {
  it('emits one create-record per top-level record and one create-assertion per edge', () => {
    const manifest = validateReleaseDeploymentManifest({
      ...baseManifest,
      contains: [{ predicate: 'releaseContains', target: { namespace: 'rdi-component', logicalId: 'c1' } }],
      deployments: [{
        logicalId: 'd1',
        payload: { environment: 'prod', status: 'succeeded', externalReferences: [{ system: 'k8s', externalId: 'cluster-x' }] },
        deployedRelease: { namespace: 'rdi-svc', logicalId: 'r1' },
      }],
      builtAs: [{ source: { namespace: 'rdi-svc', logicalId: 'cs1' }, target: { namespace: 'rdi-build', logicalId: 'b1' } }],
    }).value;
    const plan = buildReleaseDeploymentMutationPlan(manifest, { namespace: 'rdi-svc', actorKind: 'service', actorId: 'ci-runner-1', sourceAuthority: 'job-42' });
    const ops = plan.operations;
    const records = ops.filter((op) => op.op === 'create-record');
    const assertions = ops.filter((op) => op.op === 'create-assertion');
    // Records: release_main + deployment_0 + record_<cs1> + record_<b1> +
    // record_<c1>. (deployedAs source `rdi-svc:r1` matches release_main.)
    // Assertions: contains_0 + deployed_0 + builtAs_0.
    expect(records.length).toBe(5); // release + 1 deployment + 2 builtAs endpoints + 1 releaseContains target
    expect(assertions.length).toBe(3); // releaseContains + deployedAs + builtAs
    // releaseContains assertion
    const contains = assertions.find((a) => a.ref.startsWith('contains_'));
    expect(contains.input.predicate).toBe('releaseContains');
    expect(contains.input.category).toBe('logical');
    expect(contains.input.crossNamespace).toBe(true); // spans rdi-svc -> rdi-component
    // deployedAs assertion
    const deployed = assertions.find((a) => a.ref.startsWith('deployed_'));
    expect(deployed.input.predicate).toBe('deployedAs');
    expect(deployed.input.category).toBe('evidentiary');
    expect(deployed.input.crossNamespace).toBe(false); // rdi-svc -> rdi-svc
    // builtAs assertion
    const built = assertions.find((a) => a.ref.startsWith('builtAs_'));
    expect(built.input.predicate).toBe('builtAs');
    expect(built.input.category).toBe('logical');
    expect(built.input.crossNamespace).toBe(true); // rdi-svc -> rdi-build
  });

  it('sorts operations by (op, ref) so identical canonical manifests produce identical fingerprints', () => {
    const containsA = [{ predicate: 'releaseContains', target: { namespace: 'rdi-component', logicalId: 'c-a' } }, { predicate: 'releaseContains', target: { namespace: 'rdi-component', logicalId: 'c-b' } }];
    const containsB = [{ predicate: 'releaseContains', target: { namespace: 'rdi-component', logicalId: 'c-b' } }, { predicate: 'releaseContains', target: { namespace: 'rdi-component', logicalId: 'c-a' } }];
    const a = validateReleaseDeploymentManifest({ ...baseManifest, contains: containsA }).value;
    const b = validateReleaseDeploymentManifest({ ...baseManifest, contains: containsB }).value;
    const planA = buildReleaseDeploymentMutationPlan(a, { namespace: 'rdi-svc', actorKind: 'service', actorId: 'ci-runner-1', sourceAuthority: 'job-42' });
    const planB = buildReleaseDeploymentMutationPlan(b, { namespace: 'rdi-svc', actorKind: 'service', actorId: 'ci-runner-1', sourceAuthority: 'job-42' });
    expect(planA.operations.map((op) => op.ref)).toEqual(planB.operations.map((op) => op.ref));
    expect(planA.operations.map((op) => JSON.stringify(op))).toEqual(planB.operations.map((op) => JSON.stringify(op)));
  });

  it('binds the idempotency key to the stable manifestId', () => {
    const manifest = validateReleaseDeploymentManifest(baseManifest).value;
    const plan = buildReleaseDeploymentMutationPlan(manifest, { namespace: 'rdi-svc', actorKind: 'service', actorId: 'ci-runner-1', sourceAuthority: 'job-42' });
    expect(plan.idempotency).toEqual({ namespace: 'rdi-svc', sourceAuthority: 'job-42', key: 'm-2026-09-11-001' });
  });

  it('sets crossNamespace=true on assertions whose endpoints span namespaces', () => {
    const manifest = validateReleaseDeploymentManifest({
      ...baseManifest,
      deployments: [{
        logicalId: 'd1',
        payload: { environment: 'prod', status: 'succeeded', externalReferences: [{ system: 'k8s', externalId: 'cluster-x' }] },
        deployedRelease: { namespace: 'rdi-other', logicalId: 'r1-other' },
      }],
    }).value;
    const plan = buildReleaseDeploymentMutationPlan(manifest, { namespace: 'rdi-svc', actorKind: 'service', actorId: 'ci-runner-1', sourceAuthority: 'job-42' });
    const deployed = plan.operations.find((op) => op.op === 'create-assertion' && op.ref.startsWith('deployed_'));
    expect(deployed.input.crossNamespace).toBe(true);
    // After MutationPlanService.execute resolves the alias refs, the
    // assertions record the source/target namespaces; here, before
    // resolution, the input carries the alias refs and the
    // `crossNamespace` flag captures the endpoint-namespace spread.
    expect(deployed.input.source).toEqual({ ref: expect.stringMatching(/^record_/) });
    expect(deployed.input.target).toEqual({ ref: 'deployment_0' });
  });

  it('uses the P4-03 relationship_definition_sdlc_<predicate> logical IDs and sdlc 1.0.0 module identity', () => {
    const manifest = validateReleaseDeploymentManifest({
      ...baseManifest,
      contains: [{ predicate: 'releaseContains', target: { namespace: 'rdi-component', logicalId: 'c1' } }],
    }).value;
    const plan = buildReleaseDeploymentMutationPlan(manifest, { namespace: 'rdi-svc', actorKind: 'service', actorId: 'ci-runner-1', sourceAuthority: 'job-42' });
    const contains = plan.operations.find((op) => op.op === 'create-assertion' && op.ref.startsWith('contains_'));
    expect(contains.input.definition).toEqual({ kind: 'namespace-exact', namespace: 'rdi-svc', definitionLogicalId: 'relationship_definition_sdlc_release_contains', definitionVersion: 1, moduleId: 'sdlc', moduleVersion: '1.0.0' });
  });
});
