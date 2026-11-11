import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import { createSnapshotCommands } from '../../src/SnapshotCommands.mjs';

const exec = promisify(execFile);

describe('SDLC snapshot command factory', () => {
  it('creates normal, closed-schema commands from module startup runtime rather than command context capabilities', () => {
    const commands = createSnapshotCommands({ moduleId: 'sdlc', moduleVersion: '1.0.0', moduleRoot: process.cwd(), config: { cwd: process.cwd(), modules: { trustedLocalRoots: [process.cwd()] } } });
    expect(commands.map((command) => command.name)).toEqual(['sdlc snapshot capture', 'sdlc snapshot verify', 'sdlc git observe', 'sdlc git ingest-commit']);
    expect(commands.every((command) => command.supportsCommandFile && command.inputSchema.additionalProperties === false)).toBe(true);
  });
  it('captures through its closed-over Git adapter, respects dry-run, and verifies without a write', async () => {
    const [capture, verify] = createSnapshotCommands({ moduleId: 'sdlc', moduleVersion: '1.0.0', moduleRoot: process.cwd(), config: { cwd: process.cwd(), modules: { trustedLocalRoots: [process.cwd()] } } });
    const writes: unknown[] = []; const clock = { now: () => new Date('2026-08-03T00:00:00Z') };
    const result = await capture.run({ path: process.cwd() }, { namespace: 'test', dryRun: true, clock, records: { create: async (input) => { writes.push(input); return { logicalId: input.logicalId, recordId: 'must-not-write' }; } } });
    expect(result).toMatchObject({ status: 'captured', persisted: false, dryRun: true }); expect(writes).toEqual([]);
    const verified = await verify.run({ id: 'snapshot_known', path: process.cwd() }, { namespace: 'test', records: { get: async () => ({ payload: { canonicalDigest: { value: result.snapshot.canonicalDigest } } }) } });
    expect(verified).toMatchObject({ status: 'verified', snapshotId: 'snapshot_known' });
  });
  it('reuses an identical canonical snapshot and refuses a conflicting durable identity', async () => {
    const [capture] = createSnapshotCommands({ moduleId: 'sdlc', moduleVersion: '1.0.0', moduleRoot: process.cwd(), config: { cwd: process.cwd(), modules: { trustedLocalRoots: [process.cwd()] } } });
    const clock = { now: () => new Date('2026-08-03T00:00:00Z') }; const missing = Object.assign(new Error('missing'), { code: 'NOT_FOUND' });
    const initial = await capture.run({ path: process.cwd() }, { namespace: 'test', dryRun: false, clock, records: { get: async () => { throw missing; }, create: async (input) => ({ logicalId: input.logicalId, recordId: 'snapshot-v1' }) } });
    const reused = await capture.run({ path: process.cwd() }, { namespace: 'test', dryRun: false, clock, records: { get: async () => ({ logicalId: initial.snapshot.logicalId, recordId: 'snapshot-v1', logicalType: 'code-snapshot', payload: { canonicalDigest: { value: initial.snapshot.canonicalDigest } } }), create: async () => { throw new Error('must not write'); } } });
    expect(reused).toMatchObject({ status: 'reused', persisted: false, snapshot: { recordId: 'snapshot-v1' } });
    const conflict = await capture.run({ path: process.cwd() }, { namespace: 'test', dryRun: false, clock, records: { get: async () => ({ logicalId: initial.snapshot.logicalId, recordId: 'unexpected', logicalType: 'code-snapshot', payload: { canonicalDigest: { value: 'wrong' } } }), create: async () => { throw new Error('must not write'); } } });
    expect(conflict).toMatchObject({ status: 'conflict', code: 'SNAPSHOT_IDENTITY_CONFLICT', persisted: false });
  });
  it('reuses a matching captured Git commit projection rather than repeating its durable effect', async () => {
    const root = await mkdtemp(join(tmpdir(), 'snapshot-commit-')); const records = new Map<string, any>(); let writes = 0;
    try {
      await exec('git', ['init'], { cwd: root }); await exec('git', ['-c', 'user.name=t', '-c', 'user.email=t@x', 'commit', '--allow-empty', '-m', 'base'], { cwd: root });
      const oid = (await exec('git', ['rev-parse', 'HEAD'], { cwd: root })).stdout.trim(); const commit = createSnapshotCommands({ moduleId: 'sdlc', moduleVersion: '1.0.0', moduleRoot: process.cwd(), config: { cwd: root, modules: { trustedLocalRoots: [root] } } })[3]; const context = { namespace: 'test', dryRun: false, clock: { now: () => new Date() }, records: { get: async (logicalId: string) => { const value = records.get(logicalId); if (!value) throw Object.assign(new Error('missing'), { code: 'NOT_FOUND' }); return value; }, create: async (input: any) => { writes += 1; const value = { ...input, recordId: 'commit-v1' }; records.set(input.logicalId, value); return value; } } };
      const first = await commit.run({ repository: root, oid }, context); const second = await commit.run({ repository: root, oid }, context);
      expect(first).toMatchObject({ status: 'ingested', projection: { recordId: 'commit-v1', oid } }); expect(second).toMatchObject({ status: 'reused', persisted: false, projection: { recordId: 'commit-v1', oid } }); expect(writes).toBe(1);
    } finally { await rm(root, { recursive: true, force: true }); }
  });
});