/**
 * Verdict taxonomy for `Monitor`. Two layers:
 *
 * DETERMINISTIC causes (computed by `VerdictEvaluator` from the monitored
 * task's own status.json/process state -- no reviewer LLM call needed):
 *   - process_crashed             child exited without a terminal summary file
 *   - iteration_budget_exhausted  task's own totalSessions >= maxIterations
 *                                 (progress WAS happening; ran out of budget)
 *   - cost_budget_exceeded        runTotals.costUsd >= monitoring.maxCostUsd
 *   - token_budget_exceeded       runTotals input+output >= monitoring.maxTokens
 *   - timeout_exceeded            wall-clock >= monitoring.timeoutSeconds
 *                                 (ignored by default: timeoutSeconds=0)
 *   - child_reported_terminal_failure  child's own summary.json.status is
 *                                 already step-failed/stalled/budget-exhausted
 *
 * REVIEWER-JUDGED causes (need the LLM's read of the run.log delta):
 *   - healthy             normal progress
 *   - stalled             no meaningful progress signal for a while (the
 *                         reviewer is explicitly warned about the
 *                         token-counter-looks-frozen-but-is-streaming false
 *                         alarm documented in
 *                         phase5_iterate_supervised_run_2026-09-11.md)
 *   - model_insufficient  a repeating failure pattern (same test failing,
 *                         same tool error recurring) suggesting the model
 *                         is stuck, not merely slow
 *   - concerning          reviewer is not confident which case applies
 *
 * Every Verdict carries a `bucket` (healthy/stalled/concerning/failed) that
 * `Monitor`'s onStalled/onFailed/onConcerning config keys act on.
 */

export const CAUSE_TO_BUCKET = {
  healthy: 'healthy',
  stalled: 'stalled',
  model_insufficient: 'failed',
  concerning: 'concerning',
  process_crashed: 'failed',
  iteration_budget_exhausted: 'failed',
  cost_budget_exceeded: 'failed',
  token_budget_exceeded: 'failed',
  timeout_exceeded: 'failed',
  child_reported_terminal_failure: 'failed',
};

export class Verdict {
  /**
   * @param {object} opts
   * @param {keyof CAUSE_TO_BUCKET} opts.cause
   * @param {string} opts.reason free-text explanation.
   * @param {'low'|'medium'|'high'} [opts.confidence]
   * @param {boolean} [opts.deterministic] true if computed without a reviewer LLM call.
   */
  constructor({ cause, reason, confidence = 'high', deterministic = false }) {
    if (!(cause in CAUSE_TO_BUCKET)) {
      throw new Error(`Verdict: unknown cause "${cause}".`);
    }
    this.cause = cause;
    this.bucket = CAUSE_TO_BUCKET[cause];
    this.reason = reason;
    this.confidence = confidence;
    this.deterministic = deterministic;
    this.at = new Date().toISOString();
  }

  toJSON() {
    return { bucket: this.bucket, cause: this.cause, reason: this.reason, confidence: this.confidence, deterministic: this.deterministic, at: this.at };
  }
}

/**
 * `VerdictEvaluator` -- runs the deterministic (no-LLM-call) checks against
 * a snapshot of the monitored task's status.json/summary.json content plus
 * process/wall-clock facts the `Monitor` supplies. Returns `null` when no
 * deterministic verdict applies, signaling the `Monitor` to fall back to a
 * `ReviewerAgent` call for a reviewer-judged verdict instead.
 */
export class VerdictEvaluator {
  /** @param {{ timeoutSeconds?: number, maxCostUsd?: number|null, maxTokens?: number|null }} monitoringConfig */
  constructor(monitoringConfig) {
    this.timeoutSeconds = monitoringConfig.timeoutSeconds ?? 0;
    this.maxCostUsd = monitoringConfig.maxCostUsd ?? null;
    this.maxTokens = monitoringConfig.maxTokens ?? null;
  }

  /**
   * @param {object} facts
   * @param {boolean} facts.childAlive
   * @param {object|null} facts.summary parsed summary.json if it exists, else null.
   * @param {object|null} facts.status parsed status.json if it exists, else null.
   * @param {number} facts.elapsedMs wall-clock since the child started.
   * @returns {Verdict|null}
   */
  evaluate(facts) {
    const { childAlive, summary, status, elapsedMs } = facts;

    if (!childAlive && !summary) {
      return new Verdict({
        cause: 'process_crashed', deterministic: true,
        reason: 'The monitored process exited without writing a terminal summary file (hard fault or unexpected self-termination).',
      });
    }

    if (summary && ['step-failed', 'stalled', 'budget-exhausted'].includes(summary.status)) {
      return new Verdict({
        cause: 'child_reported_terminal_failure', deterministic: true,
        reason: `The monitored task's own summary reported status "${summary.status}".`,
      });
    }

    const totalSessions = status?.totalSessions;
    const maxIterations = status?.maxIterations;
    if (typeof totalSessions === 'number' && typeof maxIterations === 'number' && totalSessions >= maxIterations && !summary) {
      return new Verdict({
        cause: 'iteration_budget_exhausted', deterministic: true,
        reason: `The monitored task used its full session budget (${totalSessions}/${maxIterations}) while still running.`,
      });
    }

    const runTotals = status?.runTotals ?? summary?.runTotals;
    if (this.maxCostUsd != null && typeof runTotals?.costUsd === 'number' && runTotals.costUsd >= this.maxCostUsd) {
      return new Verdict({
        cause: 'cost_budget_exceeded', deterministic: true,
        reason: `Cumulative cost $${runTotals.costUsd.toFixed(4)} reached the configured maxCostUsd ($${this.maxCostUsd}).`,
      });
    }
    if (this.maxTokens != null && runTotals) {
      const totalTokens = (runTotals.input ?? 0) + (runTotals.output ?? 0);
      if (totalTokens >= this.maxTokens) {
        return new Verdict({
          cause: 'token_budget_exceeded', deterministic: true,
          reason: `Cumulative tokens ${totalTokens} reached the configured maxTokens (${this.maxTokens}).`,
        });
      }
    }

    if (this.timeoutSeconds > 0 && elapsedMs >= this.timeoutSeconds * 1000) {
      return new Verdict({
        cause: 'timeout_exceeded', deterministic: true,
        reason: `Wall-clock time (${Math.round(elapsedMs / 1000)}s) reached the configured timeoutSeconds (${this.timeoutSeconds}).`,
      });
    }

    if (!childAlive && summary && summary.status === 'complete') {
      return new Verdict({ cause: 'healthy', deterministic: true, reason: 'The monitored task completed successfully.' });
    }

    return null; // no deterministic verdict -- Monitor should consult the ReviewerAgent
  }
}
