import { describe, expect, it } from 'vitest';
import { canonicalizeSnapshot, SNAPSHOT_CANONICAL_FORMAT_VERSION } from '../../src/SnapshotCanonicalizer.js';

const digest = (character: string) => character.repeat(64);
const baseline = () => ({
  repository: { authority: 'https://example.test/vector.git', objectFormat: 'sha1' as const, baseCommitOid: 'a'.repeat(40), repositoryId: 'repo-vector' },
  completeness: 'complete' as const,
  components: [
    { kind: 'base-commit' as const, digest: digest('a'), availability: 'available' as const },
    { kind: 'committed-tree' as const, digest: digest('b'), availability: 'available' as const },
    { kind: 'index-tree' as const, digest: digest('c'), availability: 'available' as const },
    { kind: 'tracked-patch' as const, digest: digest('d'), availability: 'available' as const, value: { patch: 'diff --git a/a\r\n+line\r\n' } },
    { kind: 'untracked-manifest' as const, digest: digest('e'), availability: 'available' as const, value: [{ path: 'a.txt', bytes: 1, digest: digest('f') }] },
    { kind: 'submodule-gitlinks' as const, digest: digest('1'), availability: 'available' as const },
    { kind: 'configuration' as const, digest: digest('2'), availability: 'available' as const },
    { kind: 'lockfile' as const, digest: digest('3'), availability: 'available' as const },
    { kind: 'toolchain' as const, digest: digest('4'), availability: 'available' as const },
    { kind: 'image' as const, digest: digest('5'), availability: 'available' as const },
    { kind: 'environment' as const, digest: digest('6'), availability: 'available' as const },
    { kind: 'limitations' as const, digest: digest('7'), availability: 'available' as const },
  ],
  exclusions: ['machine-local-path', 'credentials'],
});

describe('SDLC snapshot canonicalizer', () => {
  it('has stable vectors for clean and complete dirty execution inputs independent of ordering and CRLF', () => {
    const complete = canonicalizeSnapshot(baseline());
    const reordered = canonicalizeSnapshot({ ...baseline(), components: [...baseline().components].reverse(), exclusions: ['credentials', 'machine-local-path'] });
    const clean = canonicalizeSnapshot({ ...baseline(), components: baseline().components.filter(({ kind }) => !['tracked-patch', 'untracked-manifest'].includes(kind)) });
    expect(complete).toMatchObject({ formatVersion: SNAPSHOT_CANONICAL_FORMAT_VERSION, algorithm: 'sha256', canonicalDigest: '2ee583a65f7467cd64a5c181a3b116b9a29e3f39c08ea22c938fdd0abee5ac3d' });
    expect(reordered.canonicalDigest).toBe(complete.canonicalDigest);
    expect(complete.canonicalPayload).toContain('diff --git a/a\\n+line\\n');
    expect(clean.canonicalDigest).toBe('7659cdda2eb322226b43c5ef14788e97252ea8f0cd43284abf699c3b582eab12');
    expect(clean.canonicalDigest).not.toBe(complete.canonicalDigest);
  });

  it('changes identity for every selected input family and rejects ambiguous component identity', () => {
    const original = canonicalizeSnapshot(baseline()).canonicalDigest;
    for (const kind of ['index-tree', 'tracked-patch', 'untracked-manifest', 'submodule-gitlinks', 'configuration', 'lockfile', 'toolchain', 'image', 'environment', 'limitations'] as const) {
      const changed = baseline(); const component = changed.components.find((candidate) => candidate.kind === kind)!;
      Object.assign(component, { digest: digest('9') });
      expect(canonicalizeSnapshot(changed).canonicalDigest).not.toBe(original);
    }
    expect(() => canonicalizeSnapshot({ ...baseline(), components: [...baseline().components, baseline().components[0]] })).toThrow('Duplicate snapshot component kind');
  });
});