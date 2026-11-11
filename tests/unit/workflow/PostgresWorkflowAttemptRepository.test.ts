import { describe, expect, it, vi } from 'vitest';
import { PostgresWorkflowAttemptRepository } from '../../../src/core/workflow/PostgresWorkflowAttemptRepository.js';

describe('PostgresWorkflowAttemptRepository', () => {
  it('rejects a capability-aware claim without registration generation before storage access', async () => {
    const storage = {
      withTransaction: vi.fn(),
      query: vi.fn(),
    };
    const repository = new PostgresWorkflowAttemptRepository(storage);

    await expect(
      repository.claimNext(
        {
          workerInstance: 'worker-without-registration',
          sourceIdempotencyKey: 'claim-without-registration',
          leaseDurationMs: 60_000,
        } as never,
        async () => true,
      ),
    ).rejects.toMatchObject({
      code: 'WORKFLOW_CONTRACT_INVALID',
      reasonCode: 'WORKFLOW_CLAIM_INVALID',
    });

    expect(storage.withTransaction).not.toHaveBeenCalled();
    expect(storage.query).not.toHaveBeenCalled();
  });
});