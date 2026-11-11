import { existsSync, readFileSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { VerdictEvaluator } from './verdict.js';

function readJsonIfExists(path) {
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

/** Best-effort desktop alert via notify-send (see .cline/skills/ubuntu-desktop-notifications). Never throws. */
function desktopAlert(title, body) {
  try {
    execFile('notify-send', [title, body], () => {});
  } catch {
    // Best-effort only.
  }
}

/**
 * `Monitor` -- owns the poll loop for ONE {adapter, supervisor} pair. Per
 * the current scope this is intentionally NOT abstracted further (a
 * `Monitor` always pairs with exactly one running `AgenticTaskAdapter`
 * instance); `automation/orchestrator.js` is the extension point for
 * supporting additional agentic tasks (see `AgenticTaskRegistry`), not
 * `Monitor` itself.
 *
 * Every poll: (1) read the monitored task's own status/summary files
 * through the adapter's file-path methods, (2) run `VerdictEvaluator`'s
 * deterministic checks first (free, no LLM call), (3) only if no
 * deterministic verdict applies, consult a `ReviewerAgent` for a
 * reviewer-judged verdict, (4) act on the verdict's bucket per
 * `onStalled`/`onFailed`/`onConcerning` (default: terminate/terminate/alert).
 */
export class Monitor {
  /**
   * @param {object} opts
   * @param {import('./agentic_task_adapter.js').AgenticTaskAdapter} opts.adapter
   * @param {import('./child_process_supervisor.js').ChildProcessSupervisor} opts.supervisor
   * @param {import('./reviewer_agent.js').ReviewerAgent} opts.reviewerAgent
   * @param {import('./orchestrator_run_logger.js').OrchestratorRunLogger} opts.runLogger
   * @param {object} opts.monitoringConfig resolved monitoring config (intervalSeconds, stallLimit, onStalled, onFailed, onConcerning, timeoutSeconds, maxCostUsd, maxTokens).
   * @param {string} opts.logDir the monitored task's own log directory (from adapter.resolveLogDir()).
   * @param {import('@cline/sdk')|null} opts.sdk loaded @cline/sdk module, or null if reviewer calls should be skipped (e.g. tests).
   */
  constructor({ adapter, supervisor, reviewerAgent, runLogger, monitoringConfig, logDir, sdk }) {
    this.adapter = adapter;
    this.supervisor = supervisor;
    this.reviewerAgent = reviewerAgent;
    this.runLogger = runLogger;
    this.monitoringConfig = monitoringConfig;
    this.logDir = logDir;
    this.sdk = sdk;
    this.evaluator = new VerdictEvaluator(monitoringConfig);
    this.lastRunLogLineRead = 0;
    this.lastVerdict = null;
    this.consecutiveStalledVerdicts = 0;
    this.stallActionTriggered = false;
    this.startedAt = null;
    this.stopped = false;
  }

  readRunLogDelta() {
    const path = this.adapter.runLogPath(this.logDir);
    if (!existsSync(path)) return '';
    const lines = readFileSync(path, 'utf8').split('\n');
    const delta = lines.slice(this.lastRunLogLineRead).join('\n');
    this.lastRunLogLineRead = lines.length;
    return delta;
  }

  async pollOnce() {
    const status = readJsonIfExists(this.adapter.statusFilePath(this.logDir));
    const summary = readJsonIfExists(this.adapter.summaryFilePath(this.logDir));
    const childAlive = this.supervisor.isAlive();
    const elapsedMs = this.startedAt ? Date.now() - this.startedAt : 0;

    let verdict = this.evaluator.evaluate({ childAlive, summary, status, elapsedMs });
    let tokensThisReview = null;
    if (!verdict && this.sdk) {
      const runLogDelta = this.readRunLogDelta();
      const { verdict: reviewedVerdict, tokensThisReview: t } = await this.reviewerAgent.review(this.sdk, {
        taskDescription: this.adapter.describeForPrompt(),
        statusSnapshot: status,
        runLogDelta,
        previousVerdict: this.lastVerdict,
      });
      verdict = reviewedVerdict;
      tokensThisReview = t;
    } else if (!verdict) {
      // No SDK available (e.g. a test context) and no deterministic
      // verdict fired: report "healthy" rather than silently doing nothing.
      verdict = { bucket: 'healthy', cause: 'healthy', reason: 'No deterministic issue detected (no reviewer configured).', confidence: 'low', deterministic: true, toJSON() { return this; } };
    }

    this.lastVerdict = verdict;
    if (verdict.cause === 'stalled') {
      this.consecutiveStalledVerdicts += 1;
    } else {
      this.consecutiveStalledVerdicts = 0;
      this.stallActionTriggered = false;
    }
    this.runLogger.writeReview(verdict, {
      tokensThisReview,
      consecutiveStalledVerdicts: this.consecutiveStalledVerdicts,
      stallLimit: this.monitoringConfig.stallLimit ?? 3,
    });
    this.runLogger.log(`[monitor] poll: bucket=${verdict.bucket} cause=${verdict.cause} confidence=${verdict.confidence} reason=${verdict.reason}`);
    this.runLogger.writeStatus({
      phase: 'polling',
      lastVerdict: verdict.toJSON ? verdict.toJSON() : verdict,
      childAlive,
      consecutiveStalledVerdicts: this.consecutiveStalledVerdicts,
      stallLimit: this.monitoringConfig.stallLimit ?? 3,
      stallLimitReached: this.consecutiveStalledVerdicts >= (this.monitoringConfig.stallLimit ?? 3),
    });

    this.actOn(verdict);
    return verdict;
  }

  actOn(verdict) {
    const cfg = this.monitoringConfig;
    const actionKey = { stalled: 'onStalled', failed: 'onFailed', concerning: 'onConcerning' }[verdict.bucket];
    if (!actionKey) return; // healthy: no action
    if (verdict.cause === 'stalled') {
      const stallLimit = cfg.stallLimit ?? 3;
      if (this.consecutiveStalledVerdicts < stallLimit || this.stallActionTriggered) {
        if (this.consecutiveStalledVerdicts < stallLimit) {
          this.runLogger.log(`[monitor] stalled verdict ${this.consecutiveStalledVerdicts}/${stallLimit}; deferring ${cfg[actionKey] ?? 'terminate'} action.`);
        }
        return;
      }
      this.stallActionTriggered = true;
    }
    const action = cfg[actionKey] ?? (actionKey === 'onConcerning' ? 'alert' : 'terminate');

    desktopAlert(`Orchestrator: ${verdict.bucket}`, `${verdict.cause}: ${verdict.reason}`);
    this.runLogger.logWarn(`[monitor] verdict bucket "${verdict.bucket}" (${actionKey}=${action}): ${verdict.cause} -- ${verdict.reason}`);

    if (action === 'terminate' && this.supervisor.isAlive()) {
      this.runLogger.logWarn(`[monitor] terminating monitored process (SIGINT) due to "${verdict.bucket}" verdict.`);
      this.supervisor.signal('SIGINT');
    }
  }

  /** Runs the poll loop until the monitored child exits or is terminated by a verdict action. */
  async run() {
    this.startedAt = Date.now();
    const intervalMs = (this.monitoringConfig.intervalSeconds ?? 120) * 1000;
    while (!this.stopped) {
      const verdict = await this.pollOnce();
      if (!this.supervisor.isAlive()) break;
      if (verdict.bucket === 'failed' || verdict.bucket === 'stalled') {
        const actionKey = { stalled: 'onStalled', failed: 'onFailed' }[verdict.bucket];
        if ((this.monitoringConfig[actionKey] ?? 'terminate') === 'terminate') break;
      }
      await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }
    const exitInfo = await this.supervisor.waitForExit(30000);
    return { lastVerdict: this.lastVerdict, exitInfo };
  }

  stop() {
    this.stopped = true;
  }
}
