import { describe, expect, it } from 'vitest';
import { canonicalizeWorkspaceSnapshot } from '../../src/WorkspaceSnapshotCanonicalizer.js';

const digest = (character: string) => character.repeat(64);
const repo = (logicalId: string, oid: string, dirtyState: 'clean' | 'dirty' | 'unknown' = 'clean', dirtyDigest?: string) => ({
  repository: { namespace: 'default', logicalId },
  objectFormat: 'sha1' as const,
  oid,
  dirtyState,
  ...(dirtyDigest ? { dirtyDigest: { algorithm: 'sha256', value: dirtyDigest } } : {}),
});
const baseline = () => ({
  repositories: [
    repo('repo.service', 'a'.repeat(40)),
    repo('repo.ui', 'b'.repeat(40)),
    repo('repo.shared-library', 'c'.repeat(40), 'dirty', digest('d')),
  ],
  workspaceInputs: [{ kind: 'toolchain', digest: digest('9'), availability: 'available' as const, value: { node: '20.0.0' } }],
});

describe('SDLC workspace snapshot canonicalizer', () => {
  it('is independent of input ordering and CRLF normalization', () => {
    const original = canonicalizeWorkspaceSnapshot(baseline());
    const reordered = canonicalizeWorkspaceSnapshot({ ...baseline(), repositories: [...baseline().repositories].reverse() });
    expect(reordered.canonicalDigest).toBe(original.canonicalDigest);
    const withCrlf = canonicalizeWorkspaceSnapshot({ ...baseline(), workspaceInputs: [{ kind: 'toolchain', digest: digest('9'), availability: 'available', value: { node: '20.0.0\r\n' } }] });
    expect(withCrlf.canonicalPayload).toContain('20.0.0\\n');
  });

  it('changes identity when any one repository or workspace input changes', () => {
    const original = canonicalizeWorkspaceSnapshot(baseline()).canonicalDigest;
    const changedOid = canonicalizeWorkspaceSnapshot({ ...baseline(), repositories: [repo('repo.service', 'f'.repeat(40)), ...baseline().repositories.slice(1)] });
    expect(changedOid.canonicalDigest).not.toBe(original);
    const changedDirty = canonicalizeWorkspaceSnapshot({ ...baseline(), repositories: [baseline().repositories[0], baseline().repositories[1], repo('repo.shared-library', 'c'.repeat(40), 'clean')] });
    expect(changedDirty.canonicalDigest).not.toBe(original);
    const changedWorkspaceInput = canonicalizeWorkspaceSnapshot({ ...baseline(), workspaceInputs: [{ kind: 'toolchain', digest: digest('8'), availability: 'available' }] });
    expect(changedWorkspaceInput.canonicalDigest).not.toBe(original);
  });

  it('rejects a duplicate repository, an empty repository list, and a non-hex OID', () => {
    expect(() => canonicalizeWorkspaceSnapshot({ repositories: [] })).toThrow('at least one repository');
    expect(() => canonicalizeWorkspaceSnapshot({ repositories: [repo('repo.service', 'a'.repeat(40)), repo('repo.service', 'b'.repeat(40))] })).toThrow('Duplicate workspace snapshot repository');
    expect(() => canonicalizeWorkspaceSnapshot({ repositories: [repo('repo.service', 'not-hex')] })).toThrow('hex object identifier');
  });

  it('rejects a duplicate workspace input kind and a non-sha256 digest', () => {
    expect(() => canonicalizeWorkspaceSnapshot({ repositories: [repo('repo.service', 'a'.repeat(40))], workspaceInputs: [{ kind: 'toolchain', digest: digest('1'), availability: 'available' }, { kind: 'toolchain', digest: digest('2'), availability: 'available' }] })).toThrow('Duplicate workspace snapshot input kind');
    expect(() => canonicalizeWorkspaceSnapshot({ repositories: [repo('repo.service', 'a'.repeat(40))], workspaceInputs: [{ kind: 'toolchain', digest: 'not-a-digest', availability: 'available' }] })).toThrow('lowercase SHA-256 digest');
  });
});
