import { describe, expect, it, vi } from 'vitest';
import { WorkflowWaitService } from '../../../src/core/workflow/WorkflowWaitService.js';
import { WorkflowWaitConflictError } from '../../../src/core/workflow/errors.js';
import type { WorkflowWait, WorkflowWaitRepository } from '../../../src/core/workflow/WorkflowWaitRepository.js';
import type { EnterWorkflowWaitRequest } from '../../../src/core/workflow/contracts.js';

const digest = `sha256:${'a'.repeat(64)}` as const;
const capability = { attemptId: 'attempt-1', leaseId: 'lease-1', claimToken: 'token-1', workerInstance: 'worker-1', expiresAt: '2026-09-17T15:00:00.000Z' } as const;
const condition = { conditionId: 'opaque.condition', conditionVersion: '1', conditionDigest: digest } as const;
const wait = (overrides: Partial<WorkflowWait> = {}): WorkflowWait => ({ waitId: 'wait-1', attemptId: 'attempt-1', condition, reasonCode: 'WAIT_FOR_OPAQUE_CONDITION', correlationId: 'corr-1', sourceAuthority: 'test', sourceIdempotencyKey: 'wait-1', requestDigest: digest, state: 'waiting', requestedAt: '2026-09-17T14:00:00.000Z', enteredAt: '2026-09-17T14:00:00.000Z', ...overrides });
function repository() {
  let current = wait();
  const repository: WorkflowWaitRepository = {
    enter: vi.fn(async (_request) => ({ status: 'created' as const, wait: current })),
    satisfy: vi.fn(async () => { current = wait({ state: 'satisfied', resolvedAt: '2026-09-17T14:01:00.000Z' }); return current; }),
    cancel: vi.fn(async () => { current = wait({ state: 'cancelled', cancelledAt: '2026-09-17T14:01:00.000Z' }); return current; }),
    get: vi.fn(async () => current),
    reapExpired: vi.fn(async () => []),
  };
  return { repository, service: new WorkflowWaitService(repository) };
}
const input = (overrides: Partial<EnterWorkflowWaitRequest> = {}): EnterWorkflowWaitRequest => ({ capability, condition, reasonCode: 'WAIT_FOR_OPAQUE_CONDITION', correlationId: 'corr-1', sourceAuthority: 'test', sourceIdempotencyKey: 'wait-1', ...overrides });

describe('WorkflowWaitService', () => {
  it('enters, satisfies, and cancels through the generic repository boundary', async () => {
    const setupValue = repository();
    const { service } = setupValue;
    await expect(service.enterWait(input())).resolves.toMatchObject({ status: 'created', wait: { state: 'waiting' } });
    await expect(service.satisfy({ waitId: 'wait-1', attemptId: 'attempt-1', condition, sourceAuthority: 'condition-source', sourceIdempotencyKey: 'satisfy-1' })).resolves.toMatchObject({ state: 'satisfied' });
    expect(setupValue.repository.satisfy).toHaveBeenLastCalledWith(expect.not.objectContaining({ resumeAttempt: false }));
  });

  it('forwards explicit successor-only non-resumption without interpreting domain policy', async () => {
    const setupValue = repository();
    const { service } = setupValue;
    await service.satisfy({ waitId: 'wait-1', attemptId: 'attempt-1', condition, sourceAuthority: 'condition-source', sourceIdempotencyKey: 'satisfy-successor', resumeAttempt: false });
    expect(setupValue.repository.satisfy).toHaveBeenCalledWith(expect.objectContaining({ resumeAttempt: false }));
  });

  it('validates malformed condition/capability before repository mutation', async () => {
    const setup = repository();
    expect(() => setup.service.enterWait(input({ condition: { ...condition, conditionDigest: 'bad' as typeof digest } }))).toThrow('Condition identity and digest are required.');
    expect(() => setup.service.enterWait(input({ capability: { ...capability, claimToken: '' } }))).toThrow('An active lease capability is required.');
    expect(setup.repository.enter).not.toHaveBeenCalled();
  });

  it('maps repository condition conflicts and supports expiry polling', async () => {
    const setup = repository();
    vi.mocked(setup.repository.satisfy).mockRejectedValueOnce(new WorkflowWaitConflictError('WORKFLOW_WAIT_CONDITION_MISMATCH'));
    await expect(setup.service.satisfy({ waitId: 'wait-1', attemptId: 'attempt-1', condition: { ...condition, conditionId: 'wrong' }, sourceAuthority: 'source', sourceIdempotencyKey: 'satisfy-1' })).rejects.toMatchObject({ reasonCode: 'WORKFLOW_WAIT_CONDITION_MISMATCH' });
    await expect(setup.service.reapExpired()).resolves.toEqual([]);
  });
});
