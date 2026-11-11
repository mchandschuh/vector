import { describe, expect, it, vi } from 'vitest';
import { AgentWorkReadinessSupervisor } from '../../../src/server/agentWorkReadinessSupervisor.js';

describe('AgentWorkReadinessSupervisor', () => {
  it('runs one bounded cycle and records its result', async () => {
    const processCycle = vi.fn().mockResolvedValue({ processedDefinitions: 1, processedChanges: 2, queuedTargets: 1, failedDefinitions: 0 });
    const supervisor = new AgentWorkReadinessSupervisor({ processCycle, config: { cadenceMs: 10, concurrency: 1 } });
    await supervisor.start();
    expect(processCycle).toHaveBeenCalledTimes(1);
    expect(supervisor.getStatus()).toMatchObject({ running: true, lastResult: { queuedTargets: 1 }, lastError: null });
    await supervisor.stop();
  });

  it('does not run while disabled or paused', async () => {
    const processCycle = vi.fn();
    for (const config of [{ enabled: false }, { paused: true }]) {
      const supervisor = new AgentWorkReadinessSupervisor({ processCycle, config });
      await supervisor.start();
      await supervisor.stop();
    }
    expect(processCycle).not.toHaveBeenCalled();
  });

  it('bounds provider failures and waits for an active cycle during stop', async () => {
    let release!: () => void;
    const processCycle = vi.fn(() => new Promise<never>((_, resolve) => { release = () => resolve(new Error('provider unavailable')); }));
    const supervisor = new AgentWorkReadinessSupervisor({ processCycle });
    const started = supervisor.start();
    await vi.waitFor(() => expect(processCycle).toHaveBeenCalledTimes(1));
    const stopped = supervisor.stop();
    expect(supervisor.getStatus().stopping).toBe(true);
    release();
    await Promise.all([started, stopped]);
    expect(supervisor.getStatus().lastError).toBe('provider unavailable');
  });

  it('does not run duplicate global cursor cycles when configured concurrency is greater than one', async () => {
    let release!: () => void;
    const processCycle = vi.fn(() => new Promise<{ processedDefinitions: number; processedChanges: number; queuedTargets: number; failedDefinitions: number }>((resolve) => { release = () => resolve({ processedDefinitions: 1, processedChanges: 1, queuedTargets: 1, failedDefinitions: 0 }); }));
    const supervisor = new AgentWorkReadinessSupervisor({ processCycle, config: { cadenceMs: 10, concurrency: 4 } });
    const started = supervisor.start();
    await vi.waitFor(() => expect(processCycle).toHaveBeenCalledTimes(1));
    expect(supervisor.getStatus().activeCycles).toBe(1);
    release();
    await started;
    await supervisor.stop();
    expect(processCycle).toHaveBeenCalledTimes(1);
  });
});