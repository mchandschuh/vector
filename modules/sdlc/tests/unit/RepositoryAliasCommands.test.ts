import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  AliasMergeCommandError,
  createRepositoryAliasCommands,
} from '../../src/RepositoryAliasCommands.mjs';

const baseAlias = {
  namespace: 'lib-auth-mirror',
  logicalId: 'auth-sdk-alias',
  logicalType: 'repository-alias',
  version: 2,
  payload: {
    canonicalCandidate: { namespace: 'lib-auth', logicalId: 'auth-sdk' },
    aliasUrl: 'https://github.com/org/auth-sdk',
    provider: 'github',
    reconciliationStatus: 'unreviewed',
  },
  metadata: { timestamp: '2026-09-11T00:00:00.000Z' },
};

function makeFakeContext({ records, clock, dryRun = false, namespace = 'lib-auth-mirror' }: {
  records: { list?: ReturnType<typeof vi.fn>; get?: ReturnType<typeof vi.fn>; update?: ReturnType<typeof vi.fn> };
  clock?: { now: ReturnType<typeof vi.fn> };
  dryRun?: boolean;
  namespace?: string;
}) {
  return {
    namespace,
    dryRun,
    records: {
      list: records.list ?? vi.fn(async () => ({ records: [], total: 0, limit: 100, offset: 0 })),
      get: records.get ?? vi.fn(async () => baseAlias),
      update: records.update ?? vi.fn(async () => ({ recordId: 'new-record-id', version: baseAlias.version + 1 })),
    },
    clock: clock ?? { now: vi.fn(() => '2026-09-11T01:02:03.000Z') },
  };
}

describe('createRepositoryAliasCommands factory (P4-10)', () => {
  it('returns two commands named sdlc alias detect and sdlc alias merge', () => {
    const commands = createRepositoryAliasCommands(undefined);
    expect(commands).toHaveLength(2);
    expect(commands.map((c) => c.name)).toEqual(['sdlc alias detect', 'sdlc alias merge']);
  });
});

describe('sdlc alias detect (P4-10)', () => {
  it('throws when context.records.list is missing', async () => {
    const [detect] = createRepositoryAliasCommands(undefined);
    await expect(detect.run({}, { namespace: 'lib-auth' } as never)).rejects.toBeInstanceOf(AliasMergeCommandError);
  });

  it('throws when context.namespace is missing', async () => {
    const [detect] = createRepositoryAliasCommands(undefined);
    const list = vi.fn(async () => ({ records: [], total: 0, limit: 100, offset: 0 }));
    await expect(detect.run({}, { records: { list } } as never)).rejects.toBeInstanceOf(AliasMergeCommandError);
  });

  it('calls context.records.list exactly 4 times for the requesting namespace (one per SDLC logical type) when no alias has a cross-namespace candidate', async () => {
    const [detect] = createRepositoryAliasCommands(undefined);
    const list = vi.fn(async () => ({ records: [], total: 0, limit: 100, offset: 0 }));
    const context = makeFakeContext({ records: { list }, namespace: 'lib-auth' });
    await detect.run({}, context);
    expect(list).toHaveBeenCalledTimes(4);
    const calledWithTypes = list.mock.calls.map((call) => call[0]?.logicalType);
    expect(calledWithTypes).toEqual(['component', 'external-dependency', 'repository', 'repository-alias']);
    for (const call of list.mock.calls) {
      expect(call[0]).toEqual({ namespace: 'lib-auth', logicalType: call[0].logicalType });
    }
  });

  it('also lists the cross-namespace candidate side when an alias points to another namespace', async () => {
    const [detect] = createRepositoryAliasCommands(undefined);
    const list = vi.fn(async (opts) => {
      if (opts.namespace === 'lib-auth' && opts.logicalType === 'repository-alias') {
        return { records: [{ ...baseAlias, namespace: 'lib-auth', payload: { ...baseAlias.payload, canonicalCandidate: { namespace: 'lib-auth-mirror', logicalId: 'auth-sdk' } } }], total: 1, limit: 100, offset: 0 };
      }
      return { records: [], total: 0, limit: 100, offset: 0 };
    });
    const context = makeFakeContext({ records: { list }, namespace: 'lib-auth' });
    await detect.run({}, context);
    const namespaces = new Set(list.mock.calls.map((call) => call[0]?.namespace));
    expect(namespaces.has('lib-auth')).toBe(true);
    expect(namespaces.has('lib-auth-mirror')).toBe(true);
  });

  it('never calls context.records.update or context.records.get on detect', async () => {
    const [detect] = createRepositoryAliasCommands(undefined);
    const list = vi.fn(async () => ({ records: [], total: 0, limit: 100, offset: 0 }));
    const get = vi.fn(async () => baseAlias);
    const update = vi.fn(async () => ({}));
    const context = makeFakeContext({ records: { list, get, update } });
    await detect.run({}, context);
    expect(get).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it('returns a frozen detect envelope with no findings when the list is empty', async () => {
    const [detect] = createRepositoryAliasCommands(undefined);
    const list = vi.fn(async () => ({ records: [], total: 0, limit: 100, offset: 0 }));
    const context = makeFakeContext({ records: { list } });
    const result = await detect.run({}, context);
    expect(result.status).toBe('detected');
    expect(result.persisted).toBe(false);
    expect(result.scannedRecordCount).toBe(0);
    expect(result.findings).toEqual([]);
    expect(Object.isFrozen(result)).toBe(true);
  });
});

describe('sdlc alias merge (P4-10)', () => {
  it('throws when context.records.get is missing', async () => {
    const [, mergeCmd] = createRepositoryAliasCommands(undefined);
    await expect(mergeCmd.run({ alias: 'lib-auth-mirror:auth-sdk-alias', into: 'lib-auth:auth-sdk', actor: 'human:alice', reason: 'r' }, { namespace: 'lib-auth-mirror', records: {} as never, clock: { now: () => 'now' } })).rejects.toBeInstanceOf(AliasMergeCommandError);
  });

  it('throws when context.clock.now is missing', async () => {
    const [, mergeCmd] = createRepositoryAliasCommands(undefined);
    const get = vi.fn(async () => baseAlias);
    const update = vi.fn(async () => ({}));
    await expect(mergeCmd.run({ alias: 'lib-auth-mirror:auth-sdk-alias', into: 'lib-auth:auth-sdk', actor: 'human:alice', reason: 'r' }, { namespace: 'lib-auth-mirror', records: { get, update }, clock: {} as never })).rejects.toBeInstanceOf(AliasMergeCommandError);
  });

  it('rejects without calling update when alias is missing (ALIAS_MERGE_INPUT_INCOMPLETE)', async () => {
    const [, mergeCmd] = createRepositoryAliasCommands(undefined);
    const get = vi.fn(async () => baseAlias);
    const update = vi.fn(async () => ({}));
    const context = makeFakeContext({ records: { get, update } });
    await expect(mergeCmd.run({ alias: '', into: 'lib-auth:auth-sdk', actor: 'human:alice', reason: 'r' }, context)).rejects.toMatchObject({ code: 'ALIAS_MERGE_INPUT_INCOMPLETE' });
    expect(get).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it('rejects without calling update when --into disagrees with payload.canonicalCandidate (ALIAS_CANONICAL_MISMATCH)', async () => {
    const [, mergeCmd] = createRepositoryAliasCommands(undefined);
    const get = vi.fn(async () => baseAlias);
    const update = vi.fn(async () => ({}));
    const context = makeFakeContext({ records: { get, update } });
    await expect(mergeCmd.run({ alias: 'lib-auth-mirror:auth-sdk-alias', into: 'lib-auth:different', actor: 'human:alice', reason: 'r' }, context)).rejects.toMatchObject({ code: 'ALIAS_CANONICAL_MISMATCH' });
    expect(update).not.toHaveBeenCalled();
  });

  it('rejects without calling update when reconciliationStatus is already confirmed-duplicate (ALIAS_ALREADY_MERGED)', async () => {
    const [, mergeCmd] = createRepositoryAliasCommands(undefined);
    const get = vi.fn(async () => ({ ...baseAlias, payload: { ...baseAlias.payload, reconciliationStatus: 'confirmed-duplicate' } }));
    const update = vi.fn(async () => ({}));
    const context = makeFakeContext({ records: { get, update } });
    await expect(mergeCmd.run({ alias: 'lib-auth-mirror:auth-sdk-alias', into: 'lib-auth:auth-sdk', actor: 'human:alice', reason: 'r' }, context)).rejects.toMatchObject({ code: 'ALIAS_ALREADY_MERGED' });
    expect(update).not.toHaveBeenCalled();
  });

  it('calls context.records.update exactly once on the happy path and returns before/after identity', async () => {
    const [, mergeCmd] = createRepositoryAliasCommands(undefined);
    const get = vi.fn(async () => baseAlias);
    const update = vi.fn(async () => ({ recordId: 'new-record-id', version: baseAlias.version + 1 }));
    const context = makeFakeContext({ records: { get, update } });
    const result = await mergeCmd.run({ alias: 'lib-auth-mirror:auth-sdk-alias', into: 'lib-auth:auth-sdk', actor: 'human:alice', reason: 'Confirmed mirror' }, context);
    expect(update).toHaveBeenCalledTimes(1);
    expect(result.status).toBe('merged');
    expect(result.persisted).toBe(true);
    expect(result.before.reconciliationStatus).toBe('unreviewed');
    expect(result.before.version).toBe(2);
    expect(result.after.reconciliationStatus).toBe('confirmed-duplicate');
    expect(result.after.version).toBe(3);
    expect(result.after.mergedInto.actor).toBe('human:alice');
    expect(result.after.mergedInto.reason).toBe('Confirmed mirror');
    expect(result.after.mergedInto.canonicalRef).toEqual({ namespace: 'lib-auth', logicalId: 'auth-sdk' });
    expect(result.after.mergedInto.beforeIdentity).toEqual({ namespace: 'lib-auth-mirror', logicalId: 'auth-sdk-alias', version: 2 });
    expect(result.after.mergedInto.afterIdentity).toEqual({ namespace: 'lib-auth-mirror', logicalId: 'auth-sdk-alias', version: 3 });
    expect(typeof result.after.mergedInto.mergedAt).toBe('string');
    expect(Object.isFrozen(result)).toBe(true);
  });

  it('calls context.records.update exactly once with the expectedVersion + changeReason + metadata.audit.mergedInto', async () => {
    const [, mergeCmd] = createRepositoryAliasCommands(undefined);
    const get = vi.fn(async () => baseAlias);
    const update = vi.fn(async () => ({ recordId: 'new-record-id', version: baseAlias.version + 1 }));
    const context = makeFakeContext({ records: { get, update } });
    await mergeCmd.run({ alias: 'lib-auth-mirror:auth-sdk-alias', into: 'lib-auth:auth-sdk', actor: 'human:alice', reason: 'Confirmed mirror' }, context);
    expect(update).toHaveBeenCalledTimes(1);
    const [logicalId, updateInput, namespace] = update.mock.calls[0];
    expect(logicalId).toBe('auth-sdk-alias');
    expect(namespace).toBe('lib-auth-mirror');
    expect(updateInput.expectedVersion).toBe(baseAlias.version);
    expect(updateInput.changeReason).toBe('Confirmed mirror');
    expect(updateInput.payload.reconciliationStatus).toBe('confirmed-duplicate');
    expect(updateInput.metadata.audit.mergedInto.actor).toBe('human:alice');
    expect(updateInput.metadata.audit.mergedInto.reason).toBe('Confirmed mirror');
    expect(updateInput.metadata.audit.mergedInto.beforeIdentity).toEqual({ namespace: 'lib-auth-mirror', logicalId: 'auth-sdk-alias', version: 2 });
    expect(updateInput.metadata.audit.mergedInto.afterIdentity).toEqual({ namespace: 'lib-auth-mirror', logicalId: 'auth-sdk-alias', version: 3 });
  });

  it('returns the dry-run envelope and never calls update when context.dryRun is true', async () => {
    const [, mergeCmd] = createRepositoryAliasCommands(undefined);
    const get = vi.fn(async () => baseAlias);
    const update = vi.fn(async () => ({}));
    const context = makeFakeContext({ records: { get, update }, dryRun: true });
    const result = await mergeCmd.run({ alias: 'lib-auth-mirror:auth-sdk-alias', into: 'lib-auth:auth-sdk', actor: 'human:alice', reason: 'Confirmed mirror' }, context);
    expect(result.status).toBe('planned');
    expect(result.persisted).toBe(false);
    expect(result.dryRun).toBe(true);
    expect(update).not.toHaveBeenCalled();
    expect(result.after.reconciliationStatus).toBe('confirmed-duplicate');
    expect(result.before.reconciliationStatus).toBe('unreviewed');
  });
});