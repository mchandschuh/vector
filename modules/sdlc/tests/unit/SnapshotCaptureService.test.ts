import { describe, expect, it } from 'vitest';
import { SnapshotCaptureService, SnapshotVerificationService, type SnapshotCaptureAdapter } from '../../src/SnapshotCaptureService.js';

const digest = (char: string) => char.repeat(64);
const captured = (patch = digest('c')) => ({ repository: { authority: 'https://example.test/vector', objectFormat: 'sha1' as const, baseCommitOid: 'a'.repeat(40) }, completeness: 'complete' as const, components: [{ kind: 'base-commit' as const, digest: digest('a'), availability: 'available' as const }, { kind: 'tracked-patch' as const, digest: patch, availability: 'available' as const }] });
const adapter = (...values: ReturnType<typeof captured>[]): SnapshotCaptureAdapter => { let next = 0; return { capture: async () => values[Math.min(next++, values.length - 1)] }; };

describe('SDLC snapshot capture service', () => {
  it('rechecks mutable capture before writing a deterministic snapshot record', async () => {
    const writes: unknown[] = []; const service = new SnapshotCaptureService(adapter(captured(), captured()), { create: async (input) => { writes.push(input); return { logicalId: input.logicalId, recordId: 'snapshot-v1' }; } }, () => '2026-08-03T00:00:00Z');
    await expect(service.capture({ system: 'git', externalId: 'vector', canonicalUrl: 'https://example.test/vector' })).resolves.toMatchObject({ status: 'captured', snapshot: { recordId: 'snapshot-v1' } });
    expect(writes).toHaveLength(1); expect(writes[0]).toMatchObject({ logicalType: 'code-snapshot', payload: { canonicalDigest: { algorithm: 'sha256' } } });
  });
  it('does not persist when the worktree changes between candidate and commit recheck', async () => {
    const service = new SnapshotCaptureService(adapter(captured(), captured(digest('d'))), { create: async () => { throw new Error('must not write'); } }, () => '2026-08-03T00:00:00Z');
    await expect(service.capture({ system: 'git', externalId: 'vector' })).resolves.toEqual({ status: 'input-changed', code: 'SNAPSHOT_INPUT_CHANGED' });
  });
  it('verifies without mutation and reports mismatch/unavailable truthfully', async () => {
    const actual = 'x'.repeat(64); const verification = new SnapshotVerificationService(adapter(captured()), { get: async () => ({ payload: { canonicalDigest: { algorithm: 'sha256', value: actual } } }) });
    await expect(verification.verify('snapshot_x')).resolves.toMatchObject({ status: 'mismatch', expectedDigest: actual });
    await expect(new SnapshotVerificationService(adapter(captured()), { get: async () => null }).verify('missing')).resolves.toEqual({ status: 'unavailable' });
  });
});