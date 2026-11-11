import type { WorkflowAttemptManifest } from '../core/workflow/WorkflowAttemptManifestService.js';

export interface ClineSessionBudgetInput {
  readonly manifest: Pick<WorkflowAttemptManifest, 'expiresAt'>;
  readonly heartbeatMs: number;
  readonly sessionTimeoutMs: number;
  readonly nowMs: number;
}

export interface ClineSessionBudget {
  readonly heartbeatMs: number;
  readonly sessionTimeoutMs: number;
  readonly availableMs: number;
}

export interface ClineSessionBudgetPolicy {
  resolve(input: ClineSessionBudgetInput): ClineSessionBudget;
}

/**
 * Calculates one bounded session budget without granting a session time beyond its
 * manifest. The policy is deliberately independent of the provider/SDK adapter so
 * callers can inject deterministic policy implementations in tests.
 */
export class BoundedClineSessionBudgetPolicy implements ClineSessionBudgetPolicy {
  constructor(private readonly maxSessionTimeoutMs = 120_000, private readonly maxHeartbeatMs = 60_000) {
    if (!positiveInteger(maxSessionTimeoutMs) || !positiveInteger(maxHeartbeatMs)) throw new Error('WORKFLOW_CLINE_SESSION_POLICY_INVALID');
  }

  resolve(input: ClineSessionBudgetInput): ClineSessionBudget {
    if (!positiveInteger(input.heartbeatMs) || !positiveInteger(input.sessionTimeoutMs) || input.sessionTimeoutMs > this.maxSessionTimeoutMs || input.heartbeatMs > this.maxHeartbeatMs || !Number.isFinite(input.nowMs)) throw new Error('WORKFLOW_CLINE_SESSION_BUDGET_INVALID');
    const availableMs = new Date(input.manifest.expiresAt).getTime() - input.nowMs;
    if (!Number.isFinite(availableMs) || availableMs <= 1) throw new Error('WORKFLOW_CLINE_MANIFEST_EXPIRED');
    const boundedAvailableMs = Math.max(1, Math.floor(availableMs - 1));
    const sessionTimeoutMs = Math.min(input.sessionTimeoutMs, this.maxSessionTimeoutMs, boundedAvailableMs);
    const heartbeatMs = Math.min(input.heartbeatMs, this.maxHeartbeatMs, boundedAvailableMs);
    if (sessionTimeoutMs < 1 || heartbeatMs < 1) throw new Error('WORKFLOW_CLINE_SESSION_BUDGET_INVALID');
    return Object.freeze({ heartbeatMs, sessionTimeoutMs, availableMs: Math.floor(availableMs) });
  }
}

function positiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}