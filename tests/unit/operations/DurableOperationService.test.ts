import { describe, expect, it, vi } from 'vitest';
import { DurableOperationService } from '../../../src/core/operations/DurableOperationService.js';
import { DurableOperationConflictError } from '../../../src/core/operations/errors.js';
import type { ClaimedDurableOperation, DurableOperationRecord, DurableOperationRepository } from '../../../src/core/operations/contracts.js';

function record(overrides: Partial<DurableOperationRecord> = {}): DurableOperationRecord {
  return {
    operationId: 'op-1', sourceAuthority: 'test', idempotencyKey: 'key-1', kind: 'command-file', requestFingerprint: 'hash', payload: { command: 'help' }, status: 'queued', result: null, error: null, leaseOwner: null, leaseExpiresAt: null, createdAt: '2026-10-03T00:00:00.000Z', updatedAt: '2026-10-03T00:00:00.000Z', ...overrides,
  };
}

function repository(): DurableOperationRepository & { submitted: DurableOperationRecord[]; completed: unknown[]; failed: unknown[] } {
  const submitted: DurableOperationRecord[] = [];
  const completed: unknown[] = [];
  const failed: unknown[] = [];
  let claimable: ClaimedDurableOperation | null = null;
  return {
    submitted, completed, failed,
    submit: vi.fn(async (request) => {
      const existing = submitted.find((item) => item.sourceAuthority === request.sourceAuthority && item.idempotencyKey === request.idempotencyKey);
      if (existing) {
        if (existing.requestFingerprint !== request.requestFingerprint) throw new DurableOperationConflictError();
        return { operation: existing, replayed: true };
      }
      const operation = record({ operationId: request.operationId, sourceAuthority: request.sourceAuthority, idempotencyKey: request.idempotencyKey, kind: request.kind, requestFingerprint: request.requestFingerprint, payload: request.payload });
      submitted.push(operation);
      claimable = { ...operation, status: 'running', leaseOwner: 'worker-1', leaseExpiresAt: '2026-10-03T00:01:00.000Z' };
      return { operation, replayed: false };
    }),
    get: vi.fn(async (operationId) => submitted.find((item) => item.operationId === operationId) ?? null),
    claim: vi.fn(async () => claimable),
    renew: vi.fn(async () => true),
    complete: vi.fn(async (_operationId, _workerId, result) => { completed.push(result); claimable = null; return true; }),
    fail: vi.fn(async (_operationId, _workerId, error) => { failed.push(error); claimable = null; return true; }),
    cancel: vi.fn(async () => true),
  };
}

describe('DurableOperationService', () => {
  it('persists a bounded request and returns the original operation for an idempotent replay', async () => {
    const repo = repository();
    const service = new DurableOperationService({ repository: repo, execute: vi.fn(), workerId: 'worker-1' });
    const first = await service.submit({ sourceAuthority: 'test', idempotencyKey: 'key-1', kind: 'command-file', payload: { b: 2, a: 1 } });
    const replay = await service.submit({ sourceAuthority: 'test', idempotencyKey: 'key-1', kind: 'command-file', payload: { a: 1, b: 2 } });
    expect(first.replayed).toBe(false);
    expect(replay).toEqual({ operation: first.operation, replayed: true });
    expect(repo.submitted).toHaveLength(1);
  });

  it('rejects a conflicting idempotency payload before dispatch', async () => {
    const repo = repository();
    const service = new DurableOperationService({ repository: repo, execute: vi.fn(), workerId: 'worker-1' });
    await service.submit({ sourceAuthority: 'test', idempotencyKey: 'key-1', kind: 'command-file', payload: { command: 'help' } });
    await expect(service.submit({ sourceAuthority: 'test', idempotencyKey: 'key-1', kind: 'command-file', payload: { command: 'doctor' } })).rejects.toBeInstanceOf(DurableOperationConflictError);
  });

  it('claims, completes, and sanitizes a failed operation through the durable dispatcher seam', async () => {
    const repo = repository();
    const execute = vi.fn(async (operation: ClaimedDurableOperation) => { if (operation.kind === 'fail') throw Object.assign(new Error('private provider detail'), { code: 'PROVIDER_FAILED' }); return { ok: true }; });
    const service = new DurableOperationService({ repository: repo, execute, workerId: 'worker-1', pollMs: 5 });
    await service.submit({ sourceAuthority: 'test', idempotencyKey: 'key-1', kind: 'command-file', payload: {} });
    service.start();
    await vi.waitFor(() => expect(repo.completed).toEqual([{ ok: true }]));
    await service.stop();
    expect(execute).toHaveBeenCalledOnce();

    const failedRepo = repository();
    const failedService = new DurableOperationService({ repository: failedRepo, execute: async () => { throw Object.assign(new Error('private provider detail'), { code: 'PROVIDER_FAILED' }); }, workerId: 'worker-1', pollMs: 5 });
    await failedService.submit({ sourceAuthority: 'test', idempotencyKey: 'key-2', kind: 'fail', payload: {} });
    failedService.start();
    await vi.waitFor(() => expect(failedRepo.failed).toEqual([{ code: 'PROVIDER_FAILED', message: 'The asynchronous operation failed.' }]));
    await failedService.stop();
  });

  it('rejects non-JSON-compatible or oversized payloads without repository writes', async () => {
    const repo = repository();
    const service = new DurableOperationService({ repository: repo, execute: vi.fn(), maxPayloadBytes: 10 });
    await expect(service.submit({ sourceAuthority: 'test', idempotencyKey: 'key-1', kind: 'command-file', payload: { too: 'large payload' } })).rejects.toThrow('size limit');
    await expect(service.submit({ sourceAuthority: 'test', idempotencyKey: 'key-2', kind: 'command-file', payload: { value: Number.NaN } })).rejects.toThrow('finite JSON');
    expect(repo.submit).not.toHaveBeenCalled();
  });

  it('cancels a queued operation through the fenced repository boundary', async () => {
    const repo = repository();
    const service = new DurableOperationService({ repository: repo, execute: vi.fn(), workerId: 'worker-1' });
    await service.submit({ sourceAuthority: 'test', idempotencyKey: 'key-1', kind: 'command-file', payload: {} });
    await expect(service.cancel('op-1')).resolves.toBe(true);
    expect(repo.cancel).toHaveBeenCalledWith('op-1');
  });
});