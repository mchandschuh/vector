import { describe, expect, it, vi } from 'vitest';
import { TestPlannerProposalAttemptController } from '../../src/agent-work/TestPlannerProposalAttemptController.mjs';

describe('TestPlannerProposalAttemptController', () => {
  it('allows bounded retryable corrections and terminalizes the final rejection immutably', () => {
    const validate = vi.fn()
      .mockReturnValueOnce({ status: 'rejected', retryable: true, reasonCode: 'KIND_INVALID' })
      .mockReturnValueOnce({ status: 'rejected', retryable: true, reasonCode: 'SHAPE_INVALID' });
    const terminalize = vi.fn((result, attempts, maxAttempts) => attempts >= maxAttempts ? { ...result, retryable: false, terminalAttempt: attempts, maxAttempts } : result);
    const controller = new TestPlannerProposalAttemptController({ maxAttempts: 2, validate, terminalize });
    const first = controller.submit({ attempt: 1 });
    const second = controller.submit({ attempt: 2 });
    const later = controller.submit({ attempt: 3 });
    expect(first.retryable).toBe(true);
    expect(second).toMatchObject({ reasonCode: 'SHAPE_INVALID', retryable: false, terminalAttempt: 2 });
    expect(later).toBe(second);
    expect(validate).toHaveBeenCalledTimes(2);
    expect(terminalize).toHaveBeenCalledTimes(1);
    expect(Object.isFrozen(second)).toBe(true);
    expect(controller.canAttempt()).toBe(false);
  });

  it('persists a valid result and suppresses later validation/tool work', () => {
    const validate = vi.fn().mockReturnValue({ status: 'valid', proposal: { title: 'bounded' } });
    const controller = new TestPlannerProposalAttemptController({ maxAttempts: 3, validate });
    const result = controller.submit({ valid: true });
    expect(result).toMatchObject({ status: 'valid' });
    expect(controller.terminal).toBe(true);
    expect(controller.submit({ valid: false })).toBe(result);
    expect(controller.attempts).toBe(1);
    expect(validate).toHaveBeenCalledOnce();
  });

  it('does not invoke validation after a terminal non-retryable result', () => {
    const validate = vi.fn().mockReturnValue({ status: 'rejected', retryable: false, reasonCode: 'TERMINAL' });
    const controller = new TestPlannerProposalAttemptController({ maxAttempts: 3, validate });
    const result = controller.submit({});
    expect(controller.submit({ again: true })).toBe(result);
    expect(validate).toHaveBeenCalledOnce();
  });

  it('rejects invalid budgets and callbacks before any attempt', () => {
    expect(() => new TestPlannerProposalAttemptController({ maxAttempts: 0, validate: () => ({}) })).toThrow('SDLC_TEST_PLANNER_ATTEMPT_BUDGET_INVALID');
    expect(() => new TestPlannerProposalAttemptController({ maxAttempts: 1 })).toThrow('SDLC_TEST_PLANNER_ATTEMPT_CONTROLLER_CALLBACK_INVALID');
  });

  it('coordinates exactly one cleanup request and shares its result', async () => {
    const controller = new TestPlannerProposalAttemptController({ maxAttempts: 1, validate: () => ({ status: 'valid' }) });
    const cleanup = vi.fn(async () => ({ absent: true }));
    const first = controller.cleanup(cleanup);
    const second = controller.cleanup(cleanup);
    await expect(first).resolves.toEqual({ absent: true });
    await expect(second).resolves.toEqual({ absent: true });
    expect(cleanup).toHaveBeenCalledOnce();
  });
});