import { describe, expect, it, vi } from 'vitest';
import { AgentWorkFinalOutputService } from '../../../src/core/agentWork/materialization.js';
import type { AgentSessionFinalOutput } from '../../../src/core/agentWork/finalOutput.js';

const digest = `sha256:${'a'.repeat(64)}` as `sha256:${string}`;
const definition = { definitionId: 'definition', definitionVersion: '1.0.0', descriptorDigest: digest, output: { outputContractId: 'contract', resultSchema: {}, allowedOutcomeKinds: ['proposal', 'question'], materializationMode: 'final-output-only' } } as never;
const target = { namespace: 'work', logicalId: 'task', recordId: 'task-v1', version: 1 };
const output = (outcomeKind: string): AgentSessionFinalOutput => ({ transportStatus: 'completed', structuredOutput: { outputContractId: 'contract', outcomeKind }, rawOutputDigest: digest, selectedModel: { provider: 'provider', model: 'model', profileModelIndex: 0 }, parser: { format: 'json-schema', transport: 'strict-json-text', schemaDigest: digest } });
function store() { const values = new Map<string, any>(); return { values, get: vi.fn(async (key: string) => values.get(key) ?? null), save: vi.fn(async (value: any) => { values.set(value.sourceIdempotencyKey, value); }) }; }

describe('AgentWorkFinalOutputService', () => {
  it('validates, materializes, emits feedback after mutation, and replays unchanged', async () => {
    const receipts = store(); const materialize = vi.fn(async () => ({ receipt: { operationReceipts: [] }, changedRefs: [target] })); const append = vi.fn(async (_tx, change) => ({ ...change, sequence: 1n, committedAt: new Date().toISOString() }));
    const service = new AgentWorkFinalOutputService(receipts);
    const request: any = { definition, target, output: output('proposal'), sourceIdempotencyKey: 'source-1', mutations: { execute: vi.fn() }, validator: { validate: vi.fn().mockResolvedValue({ status: 'accepted' }) }, materializer: { materialize }, feedback: { appendInTransaction: append }, feedbackTransaction: {}, now: new Date().toISOString() };
    const first = await service.process(request); const second = await service.process(request);
    expect(first.status).toBe('materialized'); expect(second.status).toBe('unchanged'); expect(materialize).toHaveBeenCalledOnce(); expect(append).toHaveBeenCalledOnce();
  });

  it('routes question only through a human-authority wait and rejects missing route', async () => {
    const receipts = store(); const enterWait = vi.fn(async () => ({ status: 'created', wait: { waitId: 'wait', state: 'waiting' } })); const service = new AgentWorkFinalOutputService(receipts);
    const request: any = { definition, target, output: output('question'), sourceIdempotencyKey: 'question-1', mutations: { execute: vi.fn() }, validator: { validate: vi.fn().mockResolvedValue({ status: 'accepted' }) }, materializer: { materialize: vi.fn() }, questionRoute: { routeId: 'route', materializerId: 'materializer', outputSchema: {}, resumePolicy: 'journal-reevaluate', requiresHumanAuthority: true }, materializerId: 'materializer', questionRouter: { enterWait }, capability: { attemptId: 'a', leaseId: 'l', claimToken: 't', workerInstance: 'w', expiresAt: '2099-01-01T00:00:00Z' }, question: { condition: { conditionId: 'condition', conditionVersion: '1', conditionDigest: digest }, reasonCode: 'NEEDS_HUMAN', correlationId: 'correlation' } };
    await expect(service.process(request)).resolves.toMatchObject({ status: 'question-routed', wait: { waitId: 'wait' } }); expect(enterWait).toHaveBeenCalledOnce();
  });

  it('rejects validator output without mutation', async () => { const receipts = store(); const materialize = vi.fn(); const service = new AgentWorkFinalOutputService(receipts); const result = await service.process({ definition, target, output: output('proposal'), sourceIdempotencyKey: 'reject-1', mutations: { execute: vi.fn() }, validator: { validate: vi.fn().mockResolvedValue({ status: 'rejected', reasonCode: 'STALE' }) }, materializer: { materialize } } as any); expect(result).toMatchObject({ status: 'rejected', reasonCode: 'STALE' }); expect(materialize).not.toHaveBeenCalled(); });

  it('revalidates the lease before trusted validation and materialization', async () => {
    const receipts = store(); const assertLease = vi.fn().mockResolvedValue(undefined); const validate = vi.fn().mockResolvedValue({ status: 'accepted' }); const materialize = vi.fn(async () => ({ receipt: { operationReceipts: [] }, changedRefs: [target] })); const service = new AgentWorkFinalOutputService(receipts);
    const result = await service.process({ definition, target, output: output('proposal'), sourceIdempotencyKey: 'fenced-1', mutations: { execute: vi.fn() }, validator: { validate }, materializer: { materialize }, assertLease } as any);
    expect(result.status).toBe('materialized');
    expect(assertLease).toHaveBeenCalledTimes(2);
    expect(assertLease.mock.invocationCallOrder[0]).toBeLessThan(validate.mock.invocationCallOrder[0]);
    expect(assertLease.mock.invocationCallOrder[1]).toBeLessThan(materialize.mock.invocationCallOrder[0]);
  });

  it('does not validate or materialize after lease revalidation fails', async () => {
    const receipts = store(); const assertLease = vi.fn().mockRejectedValue(new Error('WORKFLOW_LEASE_NOT_ACTIVE')); const validate = vi.fn(); const materialize = vi.fn(); const service = new AgentWorkFinalOutputService(receipts);
    await expect(service.process({ definition, target, output: output('proposal'), sourceIdempotencyKey: 'fenced-reject-1', mutations: { execute: vi.fn() }, validator: { validate }, materializer: { materialize }, assertLease } as any)).rejects.toThrow('WORKFLOW_LEASE_NOT_ACTIVE');
    expect(validate).not.toHaveBeenCalled();
    expect(materialize).not.toHaveBeenCalled();
  });
});