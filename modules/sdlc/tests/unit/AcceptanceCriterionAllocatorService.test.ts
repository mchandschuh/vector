import { describe, expect, it } from 'vitest';
import { AcceptanceCriterionAllocatorService, ALLOCATION_POLICY_VERSION, ALLOCATOR_STATE_KIND, boundedRetryDecision, createInitialAllocatorState } from '../../src/AcceptanceCriterionAllocatorService.mjs';
import { DurableAcceptanceCriterionAllocatorError, DurableAcceptanceCriterionAllocatorService } from '../../src/DurableAcceptanceCriterionAllocatorService.mjs';
import { createAcceptanceCriterionAllocatorCommands } from '../../src/AcceptanceCriterionAllocatorCommands.mjs';

const scope = { namespace: 'team', logicalId: 'product-hello' };
const state = (nextNumber = 1, allocations = []) => ({ productScope: scope, nextNumber, allocations });
const input = (overrides = {}) => ({ productScope: scope, statement: 'The application renders Hello World without an error.', sourceIdempotencyKey: 'criterion-hello-1', allocatorState: state(), ...overrides });

describe('P9-12 acceptance criterion allocator contract', () => {
  it('allocates a deterministic product-scoped identity without finalization or persistence', () => {
    const result = new AcceptanceCriterionAllocatorService().allocate(input());
    expect(result).toMatchObject({ status: 'allocated', persisted: false, replayed: false, semanticStatus: 'unfinalized', allocatorLogicalId: 'criterion-allocator:team:product-hello' });
    expect(result.allocation).toMatchObject({ criterionId: 'AC-1-the-application-renders-hello-world-without-an-e', semanticStatus: 'unfinalized' });
    expect(result).not.toHaveProperty('approved');
    expect(result).not.toHaveProperty('ready');
  });

  it('normalizes a durable state contract with policy provenance and a bounded retry budget', () => {
    const durable = createInitialAllocatorState(scope);
    expect(durable).toEqual({ kind: ALLOCATOR_STATE_KIND, productScope: scope, nextNumber: 1, allocationPolicyVersion: ALLOCATION_POLICY_VERSION, maxRetries: 3, allocations: [] });
    const result = new AcceptanceCriterionAllocatorService().allocate(input({ allocatorState: durable }));
    expect(result.stateCandidate).toMatchObject({ kind: ALLOCATOR_STATE_KIND, allocationPolicyVersion: ALLOCATION_POLICY_VERSION, maxRetries: 3 });
  });

  it('replays the same source key and canonical content without changing state', () => {
    const service = new AcceptanceCriterionAllocatorService();
    const first = service.allocate(input());
    const replay = service.allocate(input({ allocatorState: first.stateCandidate }));
    expect(replay).toMatchObject({ replayed: true, allocation: { criterionId: first.allocation.criterionId } });
    expect(replay.stateCandidate).toEqual(first.stateCandidate);
  });

  it('advances to a distinct unused number for a new source key', () => {
    const service = new AcceptanceCriterionAllocatorService();
    const first = service.allocate(input());
    const second = service.allocate(input({ sourceIdempotencyKey: 'criterion-hello-2', statement: 'The application starts without an error.', allocatorState: first.stateCandidate }));
    expect(second).toMatchObject({ replayed: false, allocation: { criterionId: 'AC-2-the-application-starts-without-an-error' }, stateCandidate: { nextNumber: 3 } });
    expect(second.stateCandidate.allocations).toHaveLength(2);
  });

  it('rejects same-key changed content without returning a mutated candidate', () => {
    const service = new AcceptanceCriterionAllocatorService();
    const first = service.allocate(input());
    expect(() => service.allocate(input({ statement: 'A changed statement.', allocatorState: first.stateCandidate }))).toThrowError(expect.objectContaining({ reasonCode: 'IDEMPOTENCY_CONFLICT' }));
    expect(first.stateCandidate.allocations).toHaveLength(1);
  });

  it('makes CAS retry exhaustion explicit and bounded', () => {
    expect(boundedRetryDecision(0, 2)).toMatchObject({ retry: true, reasonCode: 'VERSION_CONFLICT_RETRY', attempt: 0, maxRetries: 2 });
    expect(boundedRetryDecision(2, 2)).toMatchObject({ retry: false, reasonCode: 'CAS_RETRY_EXHAUSTED', attempt: 2, maxRetries: 2 });
    expect(() => boundedRetryDecision(0, 9)).toThrowError(expect.objectContaining({ reasonCode: 'RETRY_POLICY_INVALID' }));
  });

  it.each([
    ['scope mismatch', input({ allocatorState: { ...state(), productScope: { namespace: 'other', logicalId: 'product-hello' } } }), 'PRODUCT_SCOPE_MISMATCH'],
    ['invalid next number', input({ allocatorState: state(0) }), 'STATE_INVALID'],
    ['duplicate state ID', input({ allocatorState: state(3, [{ criterionId: 'AC-1-first', sourceIdempotencyKey: 'old', requestDigest: `sha256:${'a'.repeat(64)}` }, { criterionId: 'AC-1-first', sourceIdempotencyKey: 'old-2', requestDigest: `sha256:${'b'.repeat(64)}` }]) }), 'STATE_INVALID'],
    ['unsupported policy version', input({ allocatorState: { ...state(), allocationPolicyVersion: 'phase09-criterion-allocator@2.0.0' } }), 'POLICY_VERSION_INVALID'],
    ['unbounded retry policy', input({ allocatorState: { ...state(), maxRetries: 9 } }), 'RETRY_POLICY_INVALID'],
    ['blank statement', input({ statement: '  ' }), 'STATEMENT_INVALID'],
  ])('rejects %s before producing an allocation', (_label, candidate, reasonCode) => {
    expect(() => new AcceptanceCriterionAllocatorService().allocate(candidate)).toThrowError(expect.objectContaining({ reasonCode }));
  });
});

function durableRecords() {
  let current: any = null;
  const calls = { create: [] as any[], get: [] as any[], update: [] as any[] };
  return {
    calls,
    get current() { return current; },
    replaceCurrent(value: any) { current = value; },
    async get(logicalId: string, namespace: string) { calls.get.push([logicalId, namespace]); if (!current) throw Object.assign(new Error('missing'), { code: 'NOT_FOUND' }); return current; },
    async create(input: any) { calls.create.push(input); current = { ...input, recordId: 'allocator-v1', currentRecordId: 'allocator-v1', version: 1, currentVersion: 1 }; return current; },
    async update(logicalId: string, input: any, namespace: string) { calls.update.push([logicalId, input, namespace]); if (input.expectedVersion !== current.currentVersion) throw Object.assign(new Error('stale'), { code: 'VERSION_CONFLICT' }); current = { ...current, recordId: `allocator-v${current.currentVersion + 1}`, currentRecordId: `allocator-v${current.currentVersion + 1}`, version: current.currentVersion + 1, currentVersion: current.currentVersion + 1, payload: input.payload }; return current; },
  };
}

describe('P9-13 durable acceptance criterion allocator', () => {
  it('creates a generic allocator record and replays without a successor write', async () => {
    const records = durableRecords();
    const service = new DurableAcceptanceCriterionAllocatorService(records);
    const request = { productScope: scope, statement: 'The application renders Hello World without an error.', sourceIdempotencyKey: 'criterion-hello-1', maxRetries: 3 };
    const first = await service.allocate(request, { namespace: 'team' });
    expect(first).toMatchObject({ persisted: true, status: 'created', allocation: { criterionId: 'AC-1-the-application-renders-hello-world-without-an-e' }, record: { version: 1 } });
    const replay = await service.allocate(request, { namespace: 'team' });
    expect(replay).toMatchObject({ persisted: true, status: 'unchanged', replayed: true, record: { version: 1 } });
    expect(records.calls.create).toHaveLength(1);
    expect(records.calls.update).toHaveLength(0);
  });

  it('updates only the generic allocator record with expected-version CAS', async () => {
    const records = durableRecords();
    const service = new DurableAcceptanceCriterionAllocatorService(records);
    await service.allocate({ productScope: scope, statement: 'First.', sourceIdempotencyKey: 'criterion-1' }, { namespace: 'team' });
    const result = await service.allocate({ productScope: scope, statement: 'Second.', sourceIdempotencyKey: 'criterion-2' }, { namespace: 'team' });
    expect(result.allocation.criterionId).toBe('AC-2-second');
    expect(records.calls.update[0][1]).toMatchObject({ expectedVersion: 1, payload: { nextNumber: 3, allocations: [{ criterionId: 'AC-1-first' }, { criterionId: 'AC-2-second' }] } });
    expect(records.calls.update[0][1]).not.toHaveProperty('requirement');
  });

  it('retries one stale CAS from the newly read durable state', async () => {
    const records = durableRecords();
    const service = new DurableAcceptanceCriterionAllocatorService(records);
    await service.allocate({ productScope: scope, statement: 'First.', sourceIdempotencyKey: 'criterion-1' }, { namespace: 'team' });
    const originalUpdate = records.update.bind(records);
    let conflicted = false;
    records.update = async (logicalId: string, input: any, namespace: string) => {
      if (!conflicted) {
        conflicted = true;
        records.calls.update.push([logicalId, input, namespace]);
        const competitor = createInitialAllocatorState(scope);
        const candidate = new AcceptanceCriterionAllocatorService().allocate({ productScope: scope, statement: 'Competitor.', sourceIdempotencyKey: 'competitor', allocatorState: competitor });
        records.replaceCurrent({ ...records.current, payload: candidate.stateCandidate, recordId: 'allocator-v2', currentRecordId: 'allocator-v2', version: 2, currentVersion: 2 });
        throw Object.assign(new Error('stale'), { code: 'VERSION_CONFLICT' });
      }
      return originalUpdate(logicalId, input, namespace);
    };
    const result = await service.allocate({ productScope: scope, statement: 'Second.', sourceIdempotencyKey: 'criterion-2' }, { namespace: 'team' });
    expect(result.allocation.criterionId).toBe('AC-2-second');
    expect(records.calls.update).toHaveLength(2);
  });

  it('recovers a first-create race with one reread and a bounded CAS update', async () => {
    const records = durableRecords();
    const originalCreate = records.create.bind(records);
    let raced = false;
    records.create = async (input: any) => {
      if (!raced) {
        raced = true;
        const competitor = createInitialAllocatorState(scope);
        const candidate = new AcceptanceCriterionAllocatorService().allocate({ productScope: scope, statement: 'Competitor.', sourceIdempotencyKey: 'competitor', allocatorState: competitor });
        records.replaceCurrent({ ...input, payload: candidate.stateCandidate, recordId: 'allocator-v1', currentRecordId: 'allocator-v1', version: 1, currentVersion: 1 });
        throw Object.assign(new Error('duplicate'), { code: '23505' });
      }
      return originalCreate(input);
    };
    const result = await new DurableAcceptanceCriterionAllocatorService(records).allocate({ productScope: scope, statement: 'Winner.', sourceIdempotencyKey: 'winner' }, { namespace: 'team' });
    expect(result).toMatchObject({ persisted: true, allocation: { criterionId: 'AC-2-winner' }, record: { version: 2 } });
    expect(records.calls.create).toHaveLength(0);
    expect(records.calls.update).toHaveLength(1);
  });

  it('returns bounded exhaustion and exposes the durable command contract', async () => {
    const records = durableRecords();
    const service = new DurableAcceptanceCriterionAllocatorService(records);
    await service.allocate({ productScope: scope, statement: 'First.', sourceIdempotencyKey: 'criterion-1', maxRetries: 0 }, { namespace: 'team' });
    records.update = async () => { throw Object.assign(new Error('stale'), { code: 'VERSION_CONFLICT' }); };
    await expect(service.allocate({ productScope: scope, statement: 'Second.', sourceIdempotencyKey: 'criterion-2' }, { namespace: 'team' })).rejects.toMatchObject({ reasonCode: 'CAS_RETRY_EXHAUSTED' });
    const [command] = createAcceptanceCriterionAllocatorCommands();
    expect(command.inputSchema.required).toEqual(['productScope', 'statement', 'sourceIdempotencyKey', 'allocatorState']);
    await expect(command.run({ productScope: scope, statement: 'Works.', sourceIdempotencyKey: 'key', allocatorState: createInitialAllocatorState(scope) }, { records: durableRecords(), namespace: 'team' } as any)).resolves.toMatchObject({ persisted: true });
  });
});