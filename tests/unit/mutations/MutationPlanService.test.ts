import { describe, expect, it } from 'vitest';
import { MutationPlanConflictError, MutationPlanService, MutationPlanValidationError, type MutationPlan, type MutationPlanIdempotencyRepository, type MutationPlanOperationExecutor } from '../../../src/core/mutations/index.js';
import type { StorageProvider, StorageProviderTx } from '../../../src/core/contracts/StorageProvider.js';
import { TemporalLifecycleUnavailableError, TemporalNeverCarryError } from '../../../src/core/temporal/TemporalLifecycleService.js';

const tx = {} as StorageProviderTx;
const record = (logicalId: string, recordId: string) => ({ logicalId, recordId, namespace: 'work', logicalType: 'artifact', version: 1, embeddingState: 'pending' as const, createdAt: '2026-08-03T00:00:00.000Z', validationStatus: 'unvalidated' as const, schemaResolution: 'none' as const });
const plan = (): MutationPlan => ({ operations: [
  { op: 'create-record', ref: 'run', input: { namespace: 'work', logicalType: 'run', content: 'run' } },
  { op: 'create-record', ref: 'requirement', input: { namespace: 'work', logicalType: 'requirement', content: 'requirement' } },
  { op: 'create-relationship', ref: 'executes', input: { namespace: 'work', predicate: 'executes', category: 'logical', source: { ref: 'run' }, target: { ref: 'requirement' }, actorId: 'agent' } },
  { op: 'create-assertion', ref: 'supports', input: { namespace: 'work', predicate: 'supports', category: 'evidentiary', source: { ref: 'run' }, target: { ref: 'requirement' }, evidenceRefs: [{ ref: 'run' }], actor: { kind: 'service', id: 'ci' }, definition: { kind: 'namespace-exact', namespace: 'work', definitionLogicalId: 'def_supports', definitionVersion: 1, moduleId: 'demo', moduleVersion: '1.0.0' } } },
] });
function fixture(failAt?: string, idempotency?: MutationPlanIdempotencyRepository) {
  const calls: string[] = []; let transactions = 0; let rollbacks = 0;
  const storage: Pick<StorageProvider, 'withTransaction'> = { withTransaction: async <T>(work: (inner: StorageProviderTx) => Promise<T>) => { transactions += 1; try { return await work(tx); } catch (error) { rollbacks += 1; throw error; } } };
  const executor: MutationPlanOperationExecutor = {
    prepareCreateRecord: (input) => ({ namespace: input.namespace, logicalId: input.logicalId ?? `generated-${input.logicalType}`, logicalType: input.logicalType, recordId: `prepared-${input.logicalType}`, version: 1 }),
    createRecord: async (_tx, input, prepared) => { calls.push(`record:${input.logicalType}`); if (failAt === input.logicalType) throw new Error('fault'); return input.logicalType === 'run' ? record('run', prepared.recordId) : record('requirement', prepared.recordId); },
    updateRecord: async (_tx, logicalId, input, namespace) => { calls.push(`update:${logicalId}`); if (failAt === 'update') throw new Error('fault'); return { ...record(logicalId, 'rec_updated'), namespace, version: (input.expectedVersion ?? 0) + 1 }; },
    createDirectRelationship: async (_tx, input) => { calls.push(`relationship:${input.source.recordId}->${input.target.recordId}`); if (failAt === 'relationship') throw new Error('fault'); return { relationshipId: 'rel_01' }; },
    createAssertion: async (_tx, input) => { calls.push(`assertion:${input.source.recordId}->${input.target.recordId}:${input.evidenceRefs?.[0]?.recordId}`); if (failAt === 'assertion') throw new Error('fault'); return { assertion: {} as never, receipt: { assertionId: 'assert_01' } as never }; },
  };
  return { service: new MutationPlanService(storage, executor, idempotency), calls, state: () => ({ transactions, rollbacks }) };
}

describe('MutationPlanService', () => {
  it('resolves preceding aliases and composes all generic operation kinds in one transaction', async () => {
    const f = fixture(); const receipt = await f.service.execute(plan());
    expect(f.calls).toEqual(['record:run', 'record:requirement', 'relationship:prepared-run->prepared-requirement', 'assertion:prepared-run->prepared-requirement:prepared-run']);
    expect(f.state()).toEqual({ transactions: 1, rollbacks: 0 });
    expect(receipt.operationReceipts.map((entry) => entry.resultId)).toEqual(['prepared-run', 'prepared-requirement', 'rel_01', 'assert_01']);
  });
  it('executes expected-version update-record operations in the same transaction and receipt', async () => {
    const f = fixture();
    const receipt = await f.service.execute({ operations: [{ op: 'update-record', ref: 'requirement-successor', namespace: 'work', logicalId: 'requirement-1', input: { expectedVersion: 1, payload: { kind: 'functional', status: 'draft', acceptanceCriteria: [{ id: 'AC-1', statement: 'Updated.' }] } } }] });
    expect(f.calls).toEqual(['update:requirement-1']);
    expect(receipt.operationReceipts).toEqual([{ ref: 'requirement-successor', op: 'update-record', resultId: 'rec_updated' }]);
    expect(f.state()).toEqual({ transactions: 1, rollbacks: 0 });
  });
  it('rejects duplicate and forward aliases before opening a transaction', async () => {
    const f = fixture(); const invalid: MutationPlan = { operations: [{ op: 'create-relationship', ref: 'same', input: { namespace: 'work', predicate: 'uses', category: 'logical', source: { ref: 'later' }, target: { namespace: 'work', logicalId: 'x', recordId: 'rec_x', version: 1 }, actorId: 'agent' } }, { op: 'create-record', ref: 'same', input: { namespace: 'work', logicalType: 'later', content: 'later' } }] };
    await expect(f.service.execute(invalid)).rejects.toBeInstanceOf(MutationPlanValidationError);
    expect(f.calls).toEqual([]); expect(f.state()).toEqual({ transactions: 0, rollbacks: 0 });
  });
  it('rejects update-record operations without a positive expected version before opening a transaction', async () => {
    const f = fixture();
    await expect(f.service.execute({ operations: [{ op: 'update-record', ref: 'bad', namespace: 'work', logicalId: 'requirement-1', input: { payload: {} } }] })).rejects.toBeInstanceOf(MutationPlanValidationError);
    expect(f.calls).toEqual([]); expect(f.state()).toEqual({ transactions: 0, rollbacks: 0 });
  });
  it.each([['run', 1], ['requirement', 2], ['relationship', 3], ['assertion', 4]] as const)('rolls back the whole plan when %s stage faults', async (stage, callsBeforeFault) => {
    const f = fixture(stage); await expect(f.service.execute(plan())).rejects.toThrow('fault');
    expect(f.calls).toHaveLength(callsBeforeFault); expect(f.state()).toEqual({ transactions: 1, rollbacks: 1 });
  });
  it('rolls back operations when durable idempotency receipt persistence faults', async () => {
    const idempotency: MutationPlanIdempotencyRepository = { findInTransaction: async () => null, saveInTransaction: async () => { throw new Error('receipt fault'); } };
    const f = fixture(undefined, idempotency); await expect(f.service.execute({ ...plan(), idempotency: { namespace: 'work', sourceAuthority: 'test', key: 'receipt' } })).rejects.toThrow('receipt fault');
    expect(f.calls).toHaveLength(4); expect(f.state()).toEqual({ transactions: 1, rollbacks: 1 });
  });
  it('replays a durable receipt without rerunning operations and rejects a changed plan', async () => {
    const receipts = new Map<string, { fingerprint: string; receipt: never }>();
    const idempotency: MutationPlanIdempotencyRepository = {
      findInTransaction: async (_tx, identity) => receipts.get(`${identity.namespace}:${identity.sourceAuthority}:${identity.key}`) ?? null,
      saveInTransaction: async (_tx, identity, fingerprint, receipt) => { receipts.set(`${identity.namespace}:${identity.sourceAuthority}:${identity.key}`, { fingerprint, receipt: receipt as never }); },
    };
    const f = fixture(undefined, idempotency);
    const retryable = { ...plan(), idempotency: { namespace: 'work', sourceAuthority: 'importer', key: 'run-1' } } as const;
    const first = await f.service.execute(retryable);
    const replay = await f.service.execute(retryable);
    expect(replay).toEqual(first); expect(f.calls).toHaveLength(4);
    await expect(f.service.execute({ ...retryable, operations: [...retryable.operations, { op: 'create-record', ref: 'later', input: { namespace: 'work', logicalType: 'later', content: 'later' } }] })).rejects.toBeInstanceOf(MutationPlanConflictError);
    expect(f.calls).toHaveLength(4);
  });
  it('uses an explicit canonical fingerprint when plan operations contain presentation-only fields', async () => {
    const receipts = new Map<string, { fingerprint: string; receipt: never }>();
    const idempotency: MutationPlanIdempotencyRepository = {
      findInTransaction: async (_tx, identity) => receipts.get(`${identity.namespace}:${identity.sourceAuthority}:${identity.key}`) ?? null,
      saveInTransaction: async (_tx, identity, fingerprint, receipt) => { receipts.set(`${identity.namespace}:${identity.sourceAuthority}:${identity.key}`, { fingerprint, receipt: receipt as never }); },
    };
    const f = fixture(undefined, idempotency);
    const retryable = { ...plan(), idempotency: { namespace: 'work', sourceAuthority: 'importer', key: 'run-1', canonicalPlanFingerprint: 'sha256:semantic' } } as const;
    const first = await f.service.execute(retryable);
    const replay = await f.service.execute({ ...retryable, operations: retryable.operations.map((operation) => operation.op === 'create-record' && operation.ref === 'run' ? { ...operation, input: { ...operation.input, content: 'presentation-only change' } } : operation) });
    expect(replay).toEqual(first);
    expect(f.calls).toHaveLength(4);
  });
  it('rejects idempotency metadata when no durable repository is configured', async () => {
    const f = fixture();
    await expect(f.service.execute({ ...plan(), idempotency: { namespace: 'work', sourceAuthority: 'importer', key: 'run-1' } })).rejects.toBeInstanceOf(MutationPlanValidationError);
    expect(f.calls).toEqual([]); expect(f.state()).toEqual({ transactions: 1, rollbacks: 1 });
  });
  it('fails temporal composition closed before opening its legacy transaction', async () => {
    const f = fixture();
    await expect(f.service.execute({ ...plan(), temporalTransition: { route: 'mutation-plan-record-composition', kind: 'automatic-carry', carryPolicy: 'always' } })).rejects.toThrow(TemporalLifecycleUnavailableError);
    await expect(f.service.execute({ ...plan(), temporalTransition: { route: 'mutation-plan-record-composition', kind: 'automatic-carry', carryPolicy: 'never' } })).rejects.toThrow(TemporalNeverCarryError);
    expect(f.calls).toEqual([]); expect(f.state()).toEqual({ transactions: 0, rollbacks: 0 });
  });
  it('preallocates all record identities and resolves nested forward payload references', async () => {
    const f = fixture();
    const payloads: Record<string, unknown>[] = [];
    const executor = {
      prepareCreateRecord: (input: any) => ({ namespace: input.namespace, logicalId: input.logicalId ?? input.logicalType, logicalType: input.logicalType, recordId: `prepared-${input.logicalType}`, version: 1 }),
      createRecord: async (_tx: any, input: any, prepared: any) => { payloads.push(input.payload); return { ...record(input.logicalId ?? input.logicalType, prepared.recordId), logicalType: input.logicalType, namespace: input.namespace }; },
      updateRecord: f.service ? async (_tx: any, logicalId: string, input: any, namespace: string) => ({ ...record(logicalId, 'updated'), namespace, version: (input.expectedVersion ?? 0) + 1 }) : undefined,
      createDirectRelationship: async () => ({ relationshipId: 'rel' }),
      createAssertion: async () => ({ assertion: {} as never, receipt: { assertionId: 'assert' } as never }),
    } as unknown as MutationPlanOperationExecutor;
    const service = new MutationPlanService({ withTransaction: async (work) => work(tx) }, executor);
    await service.execute({ operations: [
      { op: 'create-record', ref: 'first', input: { namespace: 'work', logicalType: 'first', logicalId: 'first', payload: { later: { $planRef: 'second' }, nested: [{ self: { $planRef: 'first' } }] } } },
      { op: 'create-record', ref: 'second', input: { namespace: 'work', logicalType: 'second', logicalId: 'second', payload: { first: { $planRef: 'first' } } } },
    ] });
    expect(payloads[0].later).toMatchObject({ logicalId: 'second', recordId: 'prepared-second', version: 1 });
    expect(payloads[0].nested[0].self).toMatchObject({ logicalId: 'first', recordId: 'prepared-first', version: 1 });
    expect(payloads[1].first).toMatchObject({ logicalId: 'first', recordId: 'prepared-first', version: 1 });
  });
  it('rejects malformed and unknown payload references before executing any operation', async () => {
    const f = fixture();
    const prepare = vi.fn((input: any) => ({ namespace: input.namespace, logicalId: input.logicalId ?? input.logicalType, logicalType: input.logicalType, recordId: `prepared-${input.logicalType}`, version: 1 }));
    const executor = { ...({} as MutationPlanOperationExecutor), prepareCreateRecord: prepare, createRecord: vi.fn(), updateRecord: vi.fn(), createDirectRelationship: vi.fn(), createAssertion: vi.fn() } as unknown as MutationPlanOperationExecutor;
    const service = new MutationPlanService({ withTransaction: async (work) => work(tx) }, executor);
    await expect(service.execute({ operations: [{ op: 'create-record', ref: 'first', input: { namespace: 'work', logicalType: 'first', payload: { missing: { $planRef: 'nope' } } } }] })).rejects.toThrow('unknown payload alias');
    await expect(service.execute({ operations: [{ op: 'create-record', ref: 'first', input: { namespace: 'work', logicalType: 'first', payload: { malformed: { $planRef: 'first', extra: true } } } }] })).rejects.toThrow('malformed payload alias');
    expect(prepare).not.toHaveBeenCalled();
    expect(executor.createRecord).not.toHaveBeenCalled();
  });
  it('rejects payload references to non-record operation aliases', async () => {
    const executor = { prepareCreateRecord: vi.fn(), createRecord: vi.fn(), updateRecord: vi.fn(), createDirectRelationship: vi.fn(), createAssertion: vi.fn() } as unknown as MutationPlanOperationExecutor;
    const service = new MutationPlanService({ withTransaction: async (work) => work(tx) }, executor);
    await expect(service.execute({ operations: [
      { op: 'create-record', ref: 'first', input: { namespace: 'work', logicalType: 'first', payload: { relationship: { $planRef: 'edge' } } } },
      { op: 'create-relationship', ref: 'edge', input: { namespace: 'work', predicate: 'contains', category: 'logical', source: { namespace: 'work', logicalId: 'source', recordId: 'source', version: 1 }, target: { namespace: 'work', logicalId: 'target', recordId: 'target', version: 1 }, actorId: 'test' } },
    ] })).rejects.toThrow('unknown payload alias');
    expect(executor.prepareCreateRecord).not.toHaveBeenCalled();
  });
});