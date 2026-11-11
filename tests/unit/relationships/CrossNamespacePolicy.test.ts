import { describe, expect, it } from 'vitest';
import {
  CrossNamespaceEndpointError,
  DenyAllCrossNamespacePolicy,
  isQualifiedLogicalRef,
  resolveCrossNamespaceEndpoint,
  type QualifiedLogicalRef,
} from '../../../src/core/contracts/index.js';

describe('QualifiedLogicalRef resolution', () => {
  it('rejects a bare ID as a cross-namespace endpoint', () => {
    expect(() => resolveCrossNamespaceEndpoint('decision-1')).toThrow(CrossNamespaceEndpointError);
    try {
      resolveCrossNamespaceEndpoint('decision-1');
    } catch (error) {
      expect(error).toBeInstanceOf(CrossNamespaceEndpointError);
      expect((error as CrossNamespaceEndpointError).details).toEqual({ candidate: 'decision-1' });
    }
  });

  it('accepts a qualified ref of the same logical ID for resolution (not yet for write)', () => {
    const bareLogicalId = 'decision-1';
    const qualified: QualifiedLogicalRef = { namespace: 'project-a', logicalId: bareLogicalId };
    expect(resolveCrossNamespaceEndpoint(qualified)).toEqual({ namespace: 'project-a', logicalId: 'decision-1' });
    expect(isQualifiedLogicalRef(qualified)).toBe(true);
    expect(isQualifiedLogicalRef(bareLogicalId)).toBe(false);
  });

  it('preserves an optional versionId and rejects malformed candidates', () => {
    expect(resolveCrossNamespaceEndpoint({ namespace: 'project-a', logicalId: 'decision-1', versionId: 'v2' }))
      .toEqual({ namespace: 'project-a', logicalId: 'decision-1', versionId: 'v2' });
    expect(() => resolveCrossNamespaceEndpoint({ namespace: '', logicalId: 'decision-1' } as QualifiedLogicalRef)).toThrow(CrossNamespaceEndpointError);
    expect(() => resolveCrossNamespaceEndpoint({ logicalId: 'decision-1' } as unknown as QualifiedLogicalRef)).toThrow(CrossNamespaceEndpointError);
    expect(() => resolveCrossNamespaceEndpoint(null as unknown as QualifiedLogicalRef)).toThrow(CrossNamespaceEndpointError);
  });
});

describe('DenyAllCrossNamespacePolicy', () => {
  const policy = new DenyAllCrossNamespacePolicy();
  const source: QualifiedLogicalRef = { namespace: 'project-a', logicalId: 'work-item-1' };
  const target: QualifiedLogicalRef = { namespace: 'project-b', logicalId: 'artifact-1' };

  it('denies every namespace pair for canCreate without an explicit permitting definition', async () => {
    await expect(policy.canCreate({ predicate: 'dependsOn', source, target })).resolves.toEqual({
      allowed: false,
      reasonCode: 'CROSS_NAMESPACE_POLICY_DEFAULT_DENY',
      message: 'No module explicitly permits this namespace pair; the default policy denies every pair (fail-closed).',
    });
  });

  it('denies every namespace pair for canTraverse without an explicit permitting definition', async () => {
    await expect(policy.canTraverse({ requestingNamespace: 'project-a', target })).resolves.toEqual({
      allowed: false,
      reasonCode: 'CROSS_NAMESPACE_POLICY_DEFAULT_DENY',
      message: 'No module explicitly permits this namespace pair; the default policy denies every pair (fail-closed).',
    });
  });

  it('denies deterministically across distinct namespace pairs, including same-namespace input', async () => {
    const pairs: readonly [QualifiedLogicalRef, QualifiedLogicalRef][] = [
      [{ namespace: 'alpha', logicalId: 'a' }, { namespace: 'beta', logicalId: 'b' }],
      [{ namespace: 'alpha', logicalId: 'a' }, { namespace: 'alpha', logicalId: 'a' }],
    ];
    for (const [src, dst] of pairs) {
      await expect(policy.canCreate({ predicate: 'dependsOn', source: src, target: dst })).resolves.toMatchObject({ allowed: false });
    }
  });
});
