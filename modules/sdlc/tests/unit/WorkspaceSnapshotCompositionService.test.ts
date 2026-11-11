import { describe, expect, it } from 'vitest';
import { WorkspaceSnapshotCompositionService, type WorkspaceSnapshotRepositoryCandidate } from '../../src/WorkspaceSnapshotCompositionService.js';

const digest = (character: string) => character.repeat(64);
const candidate = (logicalId: string, oid: string, verifyStatus: 'verified' | 'mismatch' | 'unavailable' = 'verified', dirtyState: 'clean' | 'dirty' | 'unknown' = 'clean', dirtyDigest?: string): WorkspaceSnapshotRepositoryCandidate => ({
  repository: { namespace: 'default', logicalId },
  snapshotLogicalId: `snapshot_${oid}`,
  revision: { objectFormat: 'sha1', oid, dirtyState, ...(dirtyDigest ? { dirtyDigest: { algorithm: 'sha256', value: dirtyDigest } } : {}) },
  verify: async () => ({ status: verifyStatus }),
});
const writer = () => { const writes: unknown[] = []; return { writes, create: async (input: { logicalId: string }) => { writes.push(input); return { logicalId: input.logicalId, recordId: 'workspace-snapshot-v1' }; } }; };
const readerMissing = { get: async () => null };
const clock = () => '2026-09-10T00:00:00Z';

describe('SDLC workspace snapshot composition service', () => {
  it('reproduces exact per-repository revisions/digests for a three-repository fixture including a dirty repository', async () => {
    const w = writer();
    const service = new WorkspaceSnapshotCompositionService(w, readerMissing, clock);
    const verifyCalls: string[] = [];
    const track = (input: WorkspaceSnapshotRepositoryCandidate): WorkspaceSnapshotRepositoryCandidate => ({ ...input, verify: async () => { verifyCalls.push(input.repository.logicalId); return { status: 'verified' }; } });
    const serviceRepo = track(candidate('repo.service', 'a'.repeat(40)));
    const uiRepo = track(candidate('repo.ui', 'b'.repeat(40)));
    const sharedRepo = track(candidate('repo.shared-library', 'c'.repeat(40), 'verified', 'dirty', digest('d')));

    const result = await service.compose([serviceRepo, uiRepo, sharedRepo]);

    expect(verifyCalls).toEqual(['repo.service', 'repo.ui', 'repo.shared-library']);
    expect(result.status).toBe('composed');
    if (result.status !== 'composed') throw new Error('expected composed');
    expect(result.snapshot.repositories).toEqual([
      { repository: { namespace: 'default', logicalId: 'repo.service' }, objectFormat: 'sha1', oid: 'a'.repeat(40), dirtyState: 'clean' },
      { repository: { namespace: 'default', logicalId: 'repo.ui' }, objectFormat: 'sha1', oid: 'b'.repeat(40), dirtyState: 'clean' },
      { repository: { namespace: 'default', logicalId: 'repo.shared-library' }, objectFormat: 'sha1', oid: 'c'.repeat(40), dirtyState: 'dirty', dirtyDigest: { algorithm: 'sha256', value: digest('d') } },
    ]);
    expect(w.writes).toHaveLength(1);
    expect(w.writes[0]).toMatchObject({ logicalType: 'workspace-snapshot', logicalId: result.snapshot.logicalId, payload: { capturedAt: '2026-09-10T00:00:00Z', canonicalDigest: { algorithm: 'sha256', value: result.snapshot.canonicalDigest } } });
  });

  it('fails the whole workspace snapshot closed with zero writer calls when one repository capture is invalid', async () => {
    const w = writer();
    const service = new WorkspaceSnapshotCompositionService(w, readerMissing, clock);
    const result = await service.compose([
      candidate('repo.service', 'a'.repeat(40), 'verified'),
      candidate('repo.ui', 'b'.repeat(40), 'mismatch'),
      candidate('repo.shared-library', 'c'.repeat(40), 'verified'),
    ]);
    expect(result).toEqual({ status: 'repository-snapshot-invalid', code: 'WORKSPACE_SNAPSHOT_REPOSITORY_INVALID', failedRepository: { namespace: 'default', logicalId: 'repo.ui' }, verificationStatus: 'mismatch' });
    expect(w.writes).toEqual([]);
  });

  it('fails closed with zero writer calls on an unavailable repository capture', async () => {
    const w = writer();
    const service = new WorkspaceSnapshotCompositionService(w, readerMissing, clock);
    const result = await service.compose([
      candidate('repo.service', 'a'.repeat(40), 'unavailable'),
      candidate('repo.ui', 'b'.repeat(40), 'verified'),
    ]);
    expect(result).toMatchObject({ status: 'repository-snapshot-invalid', code: 'WORKSPACE_SNAPSHOT_REPOSITORY_INVALID', verificationStatus: 'unavailable' });
    expect(w.writes).toEqual([]);
  });

  it('reuses an identical canonical workspace snapshot and refuses a conflicting durable identity', async () => {
    const w = writer();
    const service = new WorkspaceSnapshotCompositionService(w, readerMissing, clock);
    const initial = await service.compose([candidate('repo.service', 'a'.repeat(40)), candidate('repo.ui', 'b'.repeat(40))]);
    if (initial.status !== 'composed') throw new Error('expected composed');

    const reusingReader = { get: async () => ({ logicalType: 'workspace-snapshot', payload: { canonicalDigest: { algorithm: 'sha256', value: initial.snapshot.canonicalDigest } } }) };
    const reuseService = new WorkspaceSnapshotCompositionService({ create: async () => { throw new Error('must not write'); } }, reusingReader, clock);
    const reused = await reuseService.compose([candidate('repo.service', 'a'.repeat(40)), candidate('repo.ui', 'b'.repeat(40))]);
    expect(reused).toMatchObject({ status: 'reused', snapshot: { canonicalDigest: initial.snapshot.canonicalDigest } });

    const conflictingReader = { get: async () => ({ logicalType: 'workspace-snapshot', payload: { canonicalDigest: { algorithm: 'sha256', value: 'wrong-digest' } } }) };
    const conflictService = new WorkspaceSnapshotCompositionService({ create: async () => { throw new Error('must not write'); } }, conflictingReader, clock);
    const conflict = await conflictService.compose([candidate('repo.service', 'a'.repeat(40)), candidate('repo.ui', 'b'.repeat(40))]);
    expect(conflict).toMatchObject({ status: 'conflict', code: 'WORKSPACE_SNAPSHOT_IDENTITY_CONFLICT' });
  });

  it('rejects an empty repository list before any verification or write', async () => {
    const w = writer();
    const service = new WorkspaceSnapshotCompositionService(w, readerMissing, clock);
    await expect(service.compose([])).rejects.toThrow('at least one repository');
    expect(w.writes).toEqual([]);
  });
});
