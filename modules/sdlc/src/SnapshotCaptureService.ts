import { canonicalizeSnapshot, type SnapshotCanonicalInput } from './SnapshotCanonicalizer.js';

export interface CapturedSnapshotInput extends SnapshotCanonicalInput { readonly repository: SnapshotCanonicalInput['repository']; }
export interface SnapshotCaptureAdapter { capture(): Promise<CapturedSnapshotInput>; }
export interface SnapshotRecordWriter { create(input: { logicalType: 'code-snapshot'; title: string; payload: Record<string, unknown>; logicalId: string }): Promise<{ logicalId: string; recordId: string }>; }
export interface SnapshotRecordReader { get(logicalId: string): Promise<{ payload: { canonicalDigest: { algorithm: string; value: string } } } | null>; }
export type SnapshotCaptureResult = { status: 'captured'; snapshot: { logicalId: string; recordId: string; canonicalDigest: string } } | { status: 'input-changed'; code: 'SNAPSHOT_INPUT_CHANGED' };
export type SnapshotVerificationResult = { status: 'verified' | 'mismatch' | 'unavailable'; expectedDigest?: string; actualDigest?: string };

/** Coordinates module capture without exposing a repository/transaction to the adapter. */
export class SnapshotCaptureService {
  constructor(private readonly adapter: SnapshotCaptureAdapter, private readonly records: SnapshotRecordWriter, private readonly now: () => string) {}

  async capture(repository: { system: string; externalId: string; canonicalUrl?: string }): Promise<SnapshotCaptureResult> {
    const initial = canonicalizeSnapshot(await this.adapter.capture());
    const rechecked = canonicalizeSnapshot(await this.adapter.capture());
    if (initial.canonicalDigest !== rechecked.canonicalDigest) return { status: 'input-changed', code: 'SNAPSHOT_INPUT_CHANGED' };
    const stored = await this.records.create({ logicalType: 'code-snapshot', logicalId: `snapshot_${initial.canonicalDigest}`, title: `Snapshot ${initial.canonicalDigest.slice(0, 12)}`, payload: {
      formatVersion: initial.formatVersion, capturedAt: this.now(), repository, canonicalDigest: { algorithm: initial.algorithm, value: initial.canonicalDigest }, completeness: 'complete',
      components: JSON.parse(initial.canonicalPayload).components.map((component: { kind: string; digest: string; availability: 'available' | 'unavailable' }) => ({ kind: component.kind, digest: { algorithm: initial.algorithm, value: component.digest }, availability: component.availability })),
    } });
    return { status: 'captured', snapshot: { ...stored, canonicalDigest: initial.canonicalDigest } };
  }
}

export class SnapshotVerificationService {
  constructor(private readonly adapter: SnapshotCaptureAdapter, private readonly records: SnapshotRecordReader) {}
  async verify(logicalId: string): Promise<SnapshotVerificationResult> {
    const stored = await this.records.get(logicalId); if (!stored) return { status: 'unavailable' };
    const actualDigest = canonicalizeSnapshot(await this.adapter.capture()).canonicalDigest;
    const expectedDigest = stored.payload.canonicalDigest.value;
    return { status: actualDigest === expectedDigest ? 'verified' : 'mismatch', expectedDigest, actualDigest };
  }
}