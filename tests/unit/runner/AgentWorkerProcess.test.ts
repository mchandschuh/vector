import { describe, expect, it, vi } from 'vitest';
import { AgentWorkerProcess } from '../../../src/runner/AgentWorkerProcess.js';
import type { WorkflowAttemptManifest } from '../../../src/core/workflow/WorkflowAttemptManifestService.js';

const capability = { attemptId: 'attempt-1', leaseId: 'lease-1', claimToken: 'token-1', workerInstance: 'worker-1', expiresAt: '2099-01-01T00:00:00.000Z' };
const manifest = { attemptId: 'attempt-1', profileId: 'profile', profileDeclarationVersion: 1, expiresAt: '2099-01-01T00:00:00.000Z' } as unknown as WorkflowAttemptManifest;

function protocol(overrides: Record<string, unknown> = {}) {
  return {
    register: vi.fn(async () => ({ status: 'created', registration: {} })),
    renew: vi.fn(), claim: vi.fn(async () => ({ claim: { status: 'created', attempt: { attemptId: 'attempt-1', state: 'leased', workerInstance: 'worker-1', sourceIdempotencyKey: 'claim', claimedAt: 'now' }, capability }, manifest })),
    heartbeat: vi.fn(), complete: vi.fn(async () => ({ state: 'completed' })), fail: vi.fn(async () => ({ state: 'failed' })), release: vi.fn(), revoke: vi.fn(), markExecutedNotRecorded: vi.fn(), attemptStatus: vi.fn(), ...overrides,
  } as never;
}

describe('AgentWorkerProcess', () => {
  it('registers, claims, executes a bounded attempt, completes, and stops without local storage', async () => {
    const control = protocol({ claim: vi.fn().mockResolvedValueOnce({ claim: { status: 'created', attempt: { attemptId: 'attempt-1', state: 'leased', workerInstance: 'worker-1', sourceIdempotencyKey: 'claim', claimedAt: 'now' }, capability }, manifest }).mockResolvedValueOnce(null) });
    let observedManifest: WorkflowAttemptManifest | undefined;
    const adapter = { run: vi.fn(async (value: WorkflowAttemptManifest) => { observedManifest = value; return { rawCompletion: { status: 'completed' } }; }) };
    const worker = new AgentWorkerProcess({ protocol: control, sdk: { create: vi.fn() }, resolveRuntime: vi.fn(async () => ({ profileId: 'profile', declarationVersion: 1, roleId: 'role', agentSettings: { systemPrompt: 'safe', modelChain: [{ provider: 'audit', model: 'audit' }] } })), createAdapter: () => adapter as never, workerInstance: 'worker-1', registrationGeneration: 1, registerRequest: { profileReferences: [{ profileId: 'profile', declarationVersion: 1 }], grantedCapabilityIds: ['cap.read'], sourceAuthority: 'worker', sourceIdempotencyKey: 'register-1', expiresInMs: 60000 }, sleep: async () => new Promise((resolve) => setTimeout(resolve, 0)) });
    const running = worker.start();
    await vi.waitFor(() => expect(adapter.run).toHaveBeenCalledOnce());
    await worker.stop();
    await running;
    expect(control.register).toHaveBeenCalledOnce();
    expect(control.complete).toHaveBeenCalledOnce();
    expect(observedManifest?.hostCapability.claimToken).toBe(capability.claimToken);
    expect(JSON.stringify(observedManifest)).not.toContain(capability.claimToken);
    expect(worker.getStatus()).toMatchObject({ running: false, completedAttempts: 1, activeAttemptId: null });
  });

  it('fails a provider/session attempt and remains replaceable', async () => {
    const control = protocol({ claim: vi.fn().mockResolvedValueOnce({ claim: { status: 'created', attempt: { attemptId: 'attempt-1', state: 'leased', workerInstance: 'worker-1', sourceIdempotencyKey: 'claim', claimedAt: 'now' }, capability }, manifest }).mockResolvedValueOnce(null) });
    const worker = new AgentWorkerProcess({ protocol: control, sdk: { create: vi.fn() }, resolveRuntime: vi.fn(async () => ({ profileId: 'profile', declarationVersion: 1, roleId: 'role', agentSettings: { systemPrompt: 'safe', modelChain: [{ provider: 'audit', model: 'audit' }] } })), createAdapter: () => ({ run: vi.fn(async () => { throw new Error('provider secret=do-not-leak'); }), cleanup: vi.fn(async () => true) }) as never, workerInstance: 'worker-1', registrationGeneration: 2, registerRequest: { profileReferences: [{ profileId: 'profile', declarationVersion: 1 }], grantedCapabilityIds: ['cap.read'], sourceAuthority: 'worker', sourceIdempotencyKey: 'register-2', expiresInMs: 60000 }, sleep: async () => new Promise((resolve) => setTimeout(resolve, 0)) });
    const running = worker.start();
    await vi.waitFor(() => expect(control.fail).toHaveBeenCalledOnce());
    await worker.stop();
    await running;
    expect(worker.getStatus()).toMatchObject({ failedAttempts: 1, registrationGeneration: 2 });
    expect(worker.getStatus().lastError).not.toContain('do-not-leak');
  });

  it('uses the injected structured lifecycle and does not invoke the Cline adapter', async () => {
    const control = protocol({ claim: vi.fn().mockResolvedValueOnce({ claim: { status: 'created', attempt: { attemptId: 'attempt-1', state: 'leased', workerInstance: 'worker-1', sourceIdempotencyKey: 'claim', claimedAt: 'now' }, capability }, manifest }).mockResolvedValueOnce(null) });
    const cline = { run: vi.fn(), cleanup: vi.fn() };
    const structured = { run: vi.fn(async () => ({ status: 'completed' as const, capability })) };
    const worker = new AgentWorkerProcess({ protocol: control, sdk: { create: vi.fn() }, resolveRuntime: vi.fn(async () => ({ profileId: 'profile', declarationVersion: 1, roleId: 'role', agentSettings: { systemPrompt: 'safe', modelChain: [{ provider: 'audit', model: 'audit' }] } })), createAdapter: () => cline as never, structuredExecutor: structured, workerInstance: 'worker-1', registrationGeneration: 1, registerRequest: { profileReferences: [{ profileId: 'profile', declarationVersion: 1 }], grantedCapabilityIds: ['cap.read'], sourceAuthority: 'worker', sourceIdempotencyKey: 'register-structured', expiresInMs: 60000 }, sleep: async () => new Promise((resolve) => setTimeout(resolve, 0)) });
    const running = worker.start();
    await vi.waitFor(() => expect(structured.run).toHaveBeenCalledOnce());
    await worker.stop();
    await running;
    expect(cline.run).not.toHaveBeenCalled();
    expect(control.complete).toHaveBeenCalledOnce();
    expect(worker.getStatus()).toMatchObject({ completedAttempts: 1, failedAttempts: 0 });
  });

  it('does not fail a lease again when the structured executor reports lease loss', async () => {
    const control = protocol({ claim: vi.fn().mockResolvedValueOnce({ claim: { status: 'created', attempt: { attemptId: 'attempt-1', state: 'leased', workerInstance: 'worker-1', sourceIdempotencyKey: 'claim', claimedAt: 'now' }, capability }, manifest }).mockResolvedValueOnce(null) });
    const structured = { run: vi.fn(async () => ({ status: 'lease-lost' as const, capability, reasonCode: 'WORKFLOW_LEASE_HEARTBEAT_FAILED' })) };
    const worker = new AgentWorkerProcess({ protocol: control, sdk: { create: vi.fn() }, resolveRuntime: vi.fn(async () => ({ profileId: 'profile', declarationVersion: 1, roleId: 'role', agentSettings: { systemPrompt: 'safe', modelChain: [{ provider: 'audit', model: 'audit' }] } })), structuredExecutor: structured, workerInstance: 'worker-1', registrationGeneration: 1, registerRequest: { profileReferences: [{ profileId: 'profile', declarationVersion: 1 }], grantedCapabilityIds: ['cap.read'], sourceAuthority: 'worker', sourceIdempotencyKey: 'register-lease-loss', expiresInMs: 60000 }, sleep: async () => new Promise((resolve) => setTimeout(resolve, 0)) });
    const running = worker.start();
    await vi.waitFor(() => expect(structured.run).toHaveBeenCalledOnce());
    await worker.stop();
    await running;
    expect(control.complete).not.toHaveBeenCalled();
    expect(control.fail).not.toHaveBeenCalled();
    expect(worker.getStatus().lastError).toBe('WORKFLOW_LEASE_HEARTBEAT_FAILED');
  });
});