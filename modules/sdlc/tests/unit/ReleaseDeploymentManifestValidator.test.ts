import { describe, expect, it } from 'vitest';
import { validateReleaseDeploymentManifest } from '../../src/ReleaseDeploymentManifestValidator.mjs';
import { ReleaseManifestError } from '../../src/ReleaseDeploymentManifestParser.mjs';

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

const permissiveResolver = {
  resolve: (predicate: string) => ({ predicate, logicalId: `relationship_definition_sdlc_${predicate}` }),
};

describe('SDLC release/deployment manifest validator', () => {
  it('accepts a qualified {namespace, logicalId} ref through resolveCrossNamespaceEndpoint', () => {
    const result = validateReleaseDeploymentManifest({
      ...baseManifest,
      contains: [{ predicate: 'releaseContains', target: { namespace: 'rdi-svc', logicalId: 'c1' } }],
    }, { relationshipDefinitionResolver: permissiveResolver });
    expect(result.ok).toBe(true);
    expect(result.value.contains[0].target.namespace).toBe('rdi-svc');
  });

  it('rejects a bare-string ref through resolveCrossNamespaceEndpoint with RELEASE_MANIFEST_REFERENCE_UNRESOLVED', () => {
    // Construct a manifest whose builtAs[].target is a bare string instead of a {namespace, logicalId} object.
    expect(() => validateReleaseDeploymentManifest({
      ...baseManifest,
      builtAs: [{ source: { namespace: 'rdi-svc', logicalId: 'cs1' }, target: 'bare-id' as unknown as { namespace: string, logicalId: string } }],
    }, { relationshipDefinitionResolver: permissiveResolver })).toThrow(/qualified reference/);
    try {
      validateReleaseDeploymentManifest({
        ...baseManifest,
        builtAs: [{ source: { namespace: 'rdi-svc', logicalId: 'cs1' }, target: 'bare-id' as unknown as { namespace: string, logicalId: string } }],
      }, { relationshipDefinitionResolver: permissiveResolver });
    } catch (error) {
      expect((error as ReleaseManifestError).reasonCode).toBe('RELEASE_MANIFEST_REFERENCE_UNRESOLVED');
    }
  });

  it('rejects an unsupported predicate with RELEASE_MANIFEST_PREDICATE_UNDEFINED', () => {
    expect(() => validateReleaseDeploymentManifest({
      ...baseManifest,
      contains: [{ predicate: 'unknownPredicate' as never, target: { namespace: 'rdi-svc', logicalId: 'c1' } }],
    })).toThrow(/releaseContains/);
    try {
      validateReleaseDeploymentManifest({
        ...baseManifest,
        contains: [{ predicate: 'unknownPredicate' as never, target: { namespace: 'rdi-svc', logicalId: 'c1' } }],
      });
    } catch (error) {
      expect((error as ReleaseManifestError).reasonCode).toBe('RELEASE_MANIFEST_PREDICATE_UNDEFINED');
    }
  });

  it('skips predicate-existence validation when no relationshipDefinitionResolver is supplied', () => {
    const result = validateReleaseDeploymentManifest({
      ...baseManifest,
      deployments: [{
        logicalId: 'd1',
        payload: { environment: 'prod', status: 'succeeded', externalReferences: [{ system: 'k8s', externalId: 'cluster-x' }] },
        deployedRelease: { namespace: 'rdi-svc', logicalId: 'r1' },
      }],
    });
    expect(result.ok).toBe(true);
  });
});
