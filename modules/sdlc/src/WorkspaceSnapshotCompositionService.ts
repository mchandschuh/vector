import { canonicalizeWorkspaceSnapshot, type WorkspaceSnapshotCanonicalInput, type WorkspaceSnapshotRepositoryInput } from './WorkspaceSnapshotCanonicalizer.js';

/** Per-repository input: an already-captured Phase 02 snapshot plus its verification port. */
export interface WorkspaceSnapshotRepositoryCandidate {
  readonly repository: WorkspaceSnapshotRepositoryInput['repository'];
  readonly snapshotLogicalId: string;
  readonly revision: Omit<WorkspaceSnapshotRepositoryInput, 'repository'>;
  /** Reuses the Phase 02 `SnapshotVerificationService.verify` contract exactly; never re-implements capture. */
  verify(): Promise<{ status: 'verified' | 'mismatch' | 'unavailable' }>;
}
export interface WorkspaceSnapshotRecordWriter {
  create(input: { logicalType: 'workspace-snapshot'; logicalId: string; title: string; payload: Record<string, unknown> }): Promise<{ logicalId: string; recordId: string }>;
}
export interface WorkspaceSnapshotRecordReader {
  get(logicalId: string): Promise<{ logicalType: string; payload: { canonicalDigest: { algorithm: string; value: string } } } | null>;
}
export type WorkspaceSnapshotCompositionResult =
  | { status: 'composed'; snapshot: { logicalId: string; recordId: string; canonicalDigest: string; repositories: readonly WorkspaceSnapshotRepositoryInput[] } }
  | { status: 'reused'; snapshot: { logicalId: string; recordId: string; canonicalDigest: string } }
  | { status: 'conflict'; code: 'WORKSPACE_SNAPSHOT_IDENTITY_CONFLICT'; logicalId: string; canonicalDigest: string }
  | { status: 'repository-snapshot-invalid'; code: 'WORKSPACE_SNAPSHOT_REPOSITORY_INVALID'; failedRepository: { namespace: string; logicalId: string }; verificationStatus: 'mismatch' | 'unavailable' };

/**
 * Binds one or more independently Phase-02-verified per-repository snapshots plus
 * workspace-level inputs into one immutable workspace record (P4-D4). Every
 * participating repository must independently pass Phase 02 verification before any
 * write is attempted; an incomplete/failed repository fails the whole composition
 * closed with zero writer calls. No new PostgreSQL table is used — see
 * `.docs/workflows/sdlc/phases/04/persistence.md` and the module database boundary in
 * `.cline/skills/process/SKILL.md`.
 */
export class WorkspaceSnapshotCompositionService {
  constructor(private readonly writer: WorkspaceSnapshotRecordWriter, private readonly reader: WorkspaceSnapshotRecordReader, private readonly now: () => string) {}

  async compose(repositories: readonly WorkspaceSnapshotRepositoryCandidate[], workspaceInputs?: WorkspaceSnapshotCanonicalInput['workspaceInputs']): Promise<WorkspaceSnapshotCompositionResult> {
    if (repositories.length === 0) throw new Error('A workspace snapshot must include at least one repository.');
    for (const candidate of repositories) {
      const verification = await candidate.verify();
      if (verification.status !== 'verified') {
        return { status: 'repository-snapshot-invalid', code: 'WORKSPACE_SNAPSHOT_REPOSITORY_INVALID', failedRepository: candidate.repository, verificationStatus: verification.status };
      }
    }
    const repositoryInputs: readonly WorkspaceSnapshotRepositoryInput[] = repositories.map((candidate) => ({ repository: candidate.repository, ...candidate.revision }));
    const canonical = canonicalizeWorkspaceSnapshot({ repositories: repositoryInputs, workspaceInputs });
    const logicalId = `workspace-snapshot_${canonical.canonicalDigest}`;
    const existing = await this.reader.get(logicalId);
    if (existing) {
      const existingDigest = existing.payload?.canonicalDigest;
      if (existing.logicalType !== 'workspace-snapshot' || !existingDigest || existingDigest.value !== canonical.canonicalDigest) {
        return { status: 'conflict', code: 'WORKSPACE_SNAPSHOT_IDENTITY_CONFLICT', logicalId, canonicalDigest: canonical.canonicalDigest };
      }
      return { status: 'reused', snapshot: { logicalId, recordId: 'unknown', canonicalDigest: canonical.canonicalDigest } };
    }
    const payload = {
      formatVersion: canonical.formatVersion,
      capturedAt: this.now(),
      repositories: repositoryInputs,
      canonicalDigest: { algorithm: canonical.algorithm, value: canonical.canonicalDigest },
    };
    const stored = await this.writer.create({ logicalType: 'workspace-snapshot', logicalId, title: `Workspace snapshot ${canonical.canonicalDigest.slice(0, 12)}`, payload });
    return { status: 'composed', snapshot: { logicalId: stored.logicalId, recordId: stored.recordId, canonicalDigest: canonical.canonicalDigest, repositories: repositoryInputs } };
  }
}
