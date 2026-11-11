import { describe, expect, it } from 'vitest';
import { parseReleaseDeploymentManifest, canonicalManifestDigest, ReleaseManifestError } from '../../src/ReleaseDeploymentManifestParser.mjs';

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

describe('SDLC release/deployment manifest parser', () => {
  it('parses a minimal manifest into a frozen normalized envelope', () => {
    const result = parseReleaseDeploymentManifest(baseManifest);
    expect(result.ok).toBe(true);
    expect(result.value.manifestId).toBe('m-2026-09-11-001');
    expect(result.value.release.namespace).toBe('rdi-svc');
    expect(result.value.release.logicalId).toBe('r1');
    expect(Object.isFrozen(result.value)).toBe(true);
    expect(Object.isFrozen(result.value.release)).toBe(true);
  });

  it('accepts a JSON string and rejects malformed JSON', () => {
    const asString = JSON.stringify(baseManifest);
    const result = parseReleaseDeploymentManifest(asString);
    expect(result.value.manifestId).toBe('m-2026-09-11-001');
    expect(() => parseReleaseDeploymentManifest('{not json')).toThrow(ReleaseManifestError);
    expect(() => parseReleaseDeploymentManifest('{not json')).toThrow(/not parseable/);
  });

  it('rejects an empty object with RELEASE_MANIFEST_INVALID', () => {
    expect(() => parseReleaseDeploymentManifest({})).toThrow(ReleaseManifestError);
    try { parseReleaseDeploymentManifest({}); throw new Error('expected throw'); }
    catch (error) {
      expect(error).toBeInstanceOf(ReleaseManifestError);
      expect((error as ReleaseManifestError).reasonCode).toBe('RELEASE_MANIFEST_INVALID');
    }
  });

  it('rejects a missing release block with RELEASE_MANIFEST_INVALID', () => {
    expect(() => parseReleaseDeploymentManifest({ ...baseManifest, release: undefined })).toThrow(/release is required/);
  });

  it('rejects a release with missing payload.version with RELEASE_MANIFEST_INVALID', () => {
    expect(() => parseReleaseDeploymentManifest({ ...baseManifest, release: { ...baseManifest.release, payload: { status: 'draft' } } })).toThrow(/payload.version is required/);
  });

  it('rejects secret-bearing release.title with RELEASE_MANIFEST_INVALID', () => {
    expect(() => parseReleaseDeploymentManifest({ ...baseManifest, release: { ...baseManifest.release, title: 'token=abcd1234' } })).toThrow(/secret-bearing/);
  });

  it('rejects contains[].target missing namespace with RELEASE_MANIFEST_REFERENCE_UNRESOLVED', () => {
    expect(() => parseReleaseDeploymentManifest({
      ...baseManifest,
      contains: [{ predicate: 'releaseContains', target: { logicalId: 'c1' } }],
    })).toThrow(/qualified reference/);
    try {
      parseReleaseDeploymentManifest({ ...baseManifest, contains: [{ predicate: 'releaseContains', target: { logicalId: 'c1' } }] });
    } catch (error) {
      expect((error as ReleaseManifestError).reasonCode).toBe('RELEASE_MANIFEST_REFERENCE_UNRESOLVED');
    }
  });

  it('rejects an unknown contains[].predicate with RELEASE_MANIFEST_PREDICATE_UNDEFINED', () => {
    expect(() => parseReleaseDeploymentManifest({
      ...baseManifest,
      contains: [{ predicate: 'dependsOn', target: { namespace: 'rdi-svc', logicalId: 'c1' } }],
    })).toThrow(ReleaseManifestError);
    try {
      parseReleaseDeploymentManifest({ ...baseManifest, contains: [{ predicate: 'dependsOn', target: { namespace: 'rdi-svc', logicalId: 'c1' } }] });
    } catch (error) {
      expect((error as ReleaseManifestError).reasonCode).toBe('RELEASE_MANIFEST_PREDICATE_UNDEFINED');
    }
  });

  it('rejects duplicate logicalId between release and deployments[] with RELEASE_MANIFEST_INVALID', () => {
    expect(() => parseReleaseDeploymentManifest({
      ...baseManifest,
      deployments: [{
        logicalId: 'r1', // same as release.logicalId
        payload: { environment: 'prod', status: 'succeeded', externalReferences: [{ system: 'k8s', externalId: 'cluster-x' }] },
        deployedRelease: { namespace: 'rdi-svc', logicalId: 'r1' },
      }],
    })).toThrow(/Duplicate logicalId/);
  });

  it('preserves reordered contains[] order in the canonical digest (digest is order-stable by sort)', () => {
    const containsA = [{ predicate: 'releaseContains', target: { namespace: 'rdi-svc', logicalId: 'c-a' } }, { predicate: 'releaseContains', target: { namespace: 'rdi-svc', logicalId: 'c-b' } }];
    const containsB = [{ predicate: 'releaseContains', target: { namespace: 'rdi-svc', logicalId: 'c-b' } }, { predicate: 'releaseContains', target: { namespace: 'rdi-svc', logicalId: 'c-a' } }];
    const a = parseReleaseDeploymentManifest({ ...baseManifest, contains: containsA }).value;
    const b = parseReleaseDeploymentManifest({ ...baseManifest, contains: containsB }).value;
    expect(canonicalManifestDigest(a)).toBe(canonicalManifestDigest(b));
  });
});
