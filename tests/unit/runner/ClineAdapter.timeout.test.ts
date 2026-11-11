import { describe, expect, it, vi } from 'vitest';
import { ClineAdapter } from '../../../src/runner/ClineAdapter.js';
import { BoundedClineSessionBudgetPolicy } from '../../../src/runner/ClineSessionPolicy.js';

const digest = `sha256:${'a'.repeat(64)}` as const;
const capability = { attemptId: 'attempt', leaseId: 'lease', claimToken: 'token', workerInstance: 'worker', expiresAt: new Date(Date.now() + 60_000).toISOString() };
const manifest: any = {
  manifestDigest: digest, manifestApiVersion: 1, manifestId: 'manifest-attempt', createdAt: new Date().toISOString(), expiresAt: capability.expiresAt,
  correlationId: 'correlation', sessionRequestId: 'session-request', attemptId: 'attempt', lease: { attemptId: 'attempt', leaseId: 'lease', workerInstance: 'worker', expiresAt: capability.expiresAt },
  hostCapability: capability, workerInstance: 'worker', registrationGeneration: 1, registrationDigest: digest, profileId: 'profile', profileDeclarationVersion: 1, grantDigest: digest, target: {}, context: { status: 'compiled', redactions: [], omissions: [] }, tools: [],
};

describe('ClineAdapter session timeout', () => {
  it('rejects an invalid or over-limit budget before provider session creation', async () => {
    const session = { sessionId: 'session', start: vi.fn(), abort: vi.fn(async () => undefined), stop: vi.fn(async () => undefined), dispose: vi.fn(async () => undefined) };
    const adapter = new ClineAdapter({ heartbeat: vi.fn(async () => capability) } as any, { create: vi.fn(async () => session) } as any);
    await expect(adapter.run(manifest, { profileId: 'profile', declarationVersion: 1, roleId: 'role', agentSettings: { systemPrompt: 'Policy.', modelChain: [{ provider: 'provider', model: 'model' }] } }, 'Task.', { listTools: () => [], callTool: vi.fn() }, 1000, 120_001)).rejects.toThrow('WORKFLOW_CLINE_SESSION_BUDGET_INVALID');
    expect(session.start).not.toHaveBeenCalled();
  });

  it('clamps a valid budget to the remaining manifest lifetime', () => {
    const policy = new BoundedClineSessionBudgetPolicy();
    expect(policy.resolve({ manifest: { expiresAt: new Date(10_000).toISOString() }, heartbeatMs: 60_000, sessionTimeoutMs: 120_000, nowMs: 0 })).toMatchObject({ heartbeatMs: 9_999, sessionTimeoutMs: 9_999, availableMs: 10_000 });
  });

  it('aborts and disposes a provider session that never returns from start', async () => {
    const session = { sessionId: 'session', start: vi.fn(() => new Promise<any>(() => undefined)), abort: vi.fn(async () => undefined), stop: vi.fn(async () => undefined), dispose: vi.fn(async () => undefined) };
    const timers: Array<() => void> = [];
    const adapter = new ClineAdapter(
      { heartbeat: vi.fn(async () => capability) } as any,
      { create: vi.fn(async () => session) } as any,
      Date.now,
      (() => 1) as any,
      (() => undefined) as any,
      () => undefined,
      ((callback: () => void) => { timers.push(callback); callback(); return 1; }) as any,
      (() => undefined) as any,
    );
    await expect(adapter.run(manifest, { profileId: 'profile', declarationVersion: 1, roleId: 'role', agentSettings: { systemPrompt: 'Policy.', modelChain: [{ provider: 'provider', model: 'model' }] } }, 'Task.', { listTools: () => [], callTool: vi.fn() }, 1000, 1)).rejects.toThrow('WORKFLOW_CLINE_SESSION_TIMEOUT');
    expect(timers).toHaveLength(1);
    expect(session.abort).toHaveBeenCalledOnce();
    expect(session.stop).toHaveBeenCalledOnce();
    expect(session.dispose).toHaveBeenCalledOnce();
    expect(adapter.getLastFailureReceipt()).toMatchObject({ errorCode: 'WORKFLOW_CLINE_SESSION_TIMEOUT' });
  });
});