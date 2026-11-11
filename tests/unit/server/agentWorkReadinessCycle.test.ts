import { describe, expect, it, vi } from 'vitest';
import { AgentWorkReadinessCycle } from '../../../src/server/agentWorkReadinessCycle.js';

describe('AgentWorkReadinessCycle', () => {
  it('does not fabricate work when no trusted module definitions are admitted', async () => {
    const storage = { query: vi.fn(), withTransaction: vi.fn() };
    const cycle = new AgentWorkReadinessCycle({ storage, modules: { getAll: () => [] } });
    await expect(cycle.processCycle()).resolves.toEqual({ processedDefinitions: 0, processedChanges: 0, queuedTargets: 0, failedDefinitions: 0 });
    expect(storage.query).not.toHaveBeenCalled();
  });
});