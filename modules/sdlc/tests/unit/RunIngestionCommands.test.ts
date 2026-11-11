import { describe, expect, it } from 'vitest';
import { createRunIngestionCommands } from '../../src/RunIngestionCommands.mjs';

const input = { kind: 'test', sourceAuthority: { system: 'github-actions', externalId: 'run-42' }, idempotencyKey: 'attempt-1', command: 'npm test', result: { outcome: 'passed', summary: 'all tests passed', coverage: 'complete', artifact: { availability: 'available' } } };
describe('SDLC normalized run ingestion', () => {
  it('normalizes a local/CI run plus result into stable idempotent record identities', async () => {
    const [command] = createRunIngestionCommands(); const missing = Object.assign(new Error('missing'), { code: 'NOT_FOUND' }); const writes: any[] = [];
    const outcome = await command.run(input, { namespace: 'team', dryRun: false, clock: { now: () => new Date('2026-08-03T00:00:00Z') }, records: { get: async () => { throw missing; }, create: async (record) => { writes.push(record); return { logicalId: record.logicalId, recordId: `v${writes.length}` }; } } });
    expect(outcome).toMatchObject({ status: 'ingested', persisted: true, run: { status: 'created' }, result: { status: 'created' } }); expect(writes.map((write) => write.logicalType)).toEqual(['execution-run', 'execution-result']);
  });
  it('does not write during dry-run and rejects secret-bearing command text', async () => {
    const [command] = createRunIngestionCommands(); const context = { namespace: 'team', dryRun: true, clock: { now: () => new Date() }, records: { create: async () => { throw new Error('must not write'); } } };
    await expect(command.run(input, context)).resolves.toMatchObject({ dryRun: true, persisted: false }); await expect(command.run({ ...input, command: 'tool --token=secret' }, context)).rejects.toThrow('secret-bearing');
  });
  it('reuses a matching source-authority idempotency identity and rejects a corrupted identity', async () => {
    const [command] = createRunIngestionCommands(); const clock = { now: () => new Date('2026-08-03T00:00:00Z') };
    const first = await command.run(input, { namespace: 'team', dryRun: true, clock, records: {} });
    const shared = { logicalId: first.run.logicalId, recordId: 'run-v1', logicalType: 'execution-run', payload: { kind: input.kind, idempotencyKey: input.idempotencyKey, sourceAuthority: input.sourceAuthority } };
    const reused = await command.run({ ...input, result: undefined }, { namespace: 'team', dryRun: false, clock, records: { get: async () => shared, create: async () => { throw new Error('must not write'); } } });
    expect(reused).toMatchObject({ status: 'ingested', persisted: false, run: { status: 'reused' } });
    const conflict = await command.run({ ...input, result: undefined }, { namespace: 'team', dryRun: false, clock, records: { get: async () => ({ ...shared, payload: { ...shared.payload, idempotencyKey: 'wrong' } }), create: async () => { throw new Error('must not write'); } } });
    expect(conflict).toMatchObject({ status: 'conflict', persisted: false });
  });
});