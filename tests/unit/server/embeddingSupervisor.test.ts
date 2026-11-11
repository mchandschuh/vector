import { describe, expect, it, vi } from 'vitest';
import { EmbeddingSupervisor } from '../../../src/server/embeddingSupervisor.js';

function storage() {
  return { query: vi.fn().mockResolvedValue([{ count: '2' }]) } as never;
}

describe('EmbeddingSupervisor', () => {
  it('runs configured workers independently of an HTTP caller and reports queue state', async () => {
    const run = vi.fn().mockResolvedValue({ workerId: 'w', namespaces: [], processed: 1, completed: 1, retryQueued: 0, failed: 0, emptyClaims: 0 });
    const supervisor = new EmbeddingSupervisor({
      storage: storage(),
      config: { cadenceMs: 10, concurrency: 2 },
      createWorker: () => ({ run } as never),
    });

    await supervisor.start();
    const status = supervisor.getStatus();
    await supervisor.stop();

    expect(run).toHaveBeenCalledTimes(2);
    expect(status.enabled).toBe(true);
    expect(status.queueDepth).toBe(2);
    expect(status.lastSummary?.completed).toBe(1);
  });

  it('does not start when explicitly disabled', async () => {
    const run = vi.fn();
    const supervisor = new EmbeddingSupervisor({ storage: storage(), config: { enabled: false }, createWorker: () => ({ run } as never) });
    await supervisor.start();
    await supervisor.stop();
    expect(run).not.toHaveBeenCalled();
    expect(supervisor.getStatus().enabled).toBe(false);
  });

  it('records provider failures while continuing to expose lifecycle state', async () => {
    const supervisor = new EmbeddingSupervisor({
      storage: storage(),
      createWorker: () => ({ run: vi.fn().mockRejectedValue(new Error('provider unavailable')) } as never),
    });
    await supervisor.start();
    expect(supervisor.getStatus().lastError).toBe('provider unavailable');
    await supervisor.stop();
  });
});
