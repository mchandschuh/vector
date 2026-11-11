import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * `RunLogger` -- owns `run.log` (line-numbered console mirror) and every
 * heartbeat/outcome JSON file a run writes: `status.json`, `summary.json`,
 * `<step>.status.json`, `<runId>.status.json`. Extracted from
 * `step_iterator.js`'s former module-level `log`/`logError`/`logWarn`/
 * `appendRunLog`/`writeStatus`/`writeSummary`/`writeStepStatus`/
 * `writeRunStatus` functions (which closed over `LOG_DIR`/`RUN_ID`/
 * `RUN_LOG_PATH`/`STATUS_PATH`/`runLogLineNumber` globals) as part of the
 * OOP prefactor described in
 * `.docs/long-term-planning/automation_orchestrator_design_notes.md`.
 * Output-file names, shapes, and the run.log line-numbering behavior are
 * byte-for-byte unchanged -- this is purely a seam so a future orchestrator
 * (`automation/orchestrator.js`) can reuse the exact same heartbeat/outcome
 * file conventions for its own child-task observability without
 * re-deriving them.
 */
export class RunLogger {
  /**
   * @param {string} logDir absolute log directory (created on demand).
   * @param {string} runId this invocation's run id, used to name `<runId>.status.json`.
   */
  constructor(logDir, runId) {
    this.logDir = logDir;
    this.runId = runId;
    this.runLogPath = join(logDir, 'run.log');
    this.statusPath = join(logDir, 'status.json');
    this.runLogLineNumber = 0;
  }

  log(message) {
    console.log(message);
    this.appendRunLog(message);
  }

  logError(message) {
    console.error(message);
    this.appendRunLog(message);
  }

  logWarn(message) {
    console.warn(message);
    this.appendRunLog(message);
  }

  // Every line written to stdout/stderr through log()/logError()/logWarn()
  // is ALSO appended to <logDir>/run.log with its 1-based line number in
  // that file, so a monitoring session can cite "run.log:412" to point at
  // exactly one event instead of re-describing or re-quoting it -- cheap,
  // precise indexing without re-parsing the whole run's console output.
  appendRunLog(message) {
    try {
      mkdirSync(this.logDir, { recursive: true });
      for (const line of String(message).split('\n')) {
        this.runLogLineNumber += 1;
        appendFileSync(this.runLogPath, `${this.runLogLineNumber}\t${line}\n`, 'utf8');
      }
    } catch {
      // Best-effort only -- never let run-log bookkeeping itself crash the run.
    }
  }

  /** Truncate run.log at the start of every real run (see step_iterator.js's main() for why --dry-run/--help must never reach this). */
  resetRunLog() {
    writeFileSync(this.runLogPath, '', 'utf8');
    this.runLogLineNumber = 0;
  }

  /**
   * Writes a small, cheap-to-poll heartbeat file at every phase transition
   * (plan-turn-1 -> memory-dump -> act -> done/error) AND throttled during
   * act turns with the live "activity" block. A supervising process
   * (human or agent) can answer, from status.json alone:
   *   - is the run still alive? (compare `updatedAt` and `lastEventAt` to
   *     the supervisor's own clock)
   *   - what is it doing right now? (currentState / currentTool)
   *   - what has it actually changed in the repo? (filesTouched)
   *   - what CLI commands has it run? (lastCliCalls)
   *   - how much has it cost so far? (tokensThisAttempt)
   * This is the direct analog of the "heartbeat_at" field on a lease in
   * `.docs/workflows/workflow/workflow_module_detailed_design.md` #24: a
   * stalled/hung run is detectable by this file's staleness, independent of
   * whether the process is still emitting console output.
   */
  writeStatus(status, activity) {
    const merged = { ...status, updatedAt: new Date().toISOString() };
    if (activity) merged.activity = { ...activity };
    writeFileSync(this.statusPath, JSON.stringify(merged, null, 2), 'utf8');
  }

  writeSummary(summary) {
    const summaryPath = join(this.logDir, 'summary.json');
    writeFileSync(summaryPath, JSON.stringify({ ...summary, generatedAt: new Date().toISOString() }, null, 2), 'utf8');
    console.log(`Summary written to ${summaryPath}`);
  }

  // Per-todo-item outcome/token file: <logDir>/<step.id>.status.json. Lets
  // a supervisor check exactly one ledger row's fate/cost without grepping
  // run.log or re-summing that step's attempt-NN.live-events.jsonl files.
  // Written once per step (skipped-already-proven steps get a minimal one
  // too), NOT throttled like the live status.json heartbeat -- a step's
  // outcome is a single point-in-time fact, not a stream.
  writeStepStatus(stepId, status) {
    const stepStatusPath = join(this.logDir, `${stepId}.status.json`);
    writeFileSync(stepStatusPath, JSON.stringify({ ...status, generatedAt: new Date().toISOString() }, null, 2), 'utf8');
  }

  // Whole-run outcome/token file: <logDir>/<runId>.status.json, written
  // once at the very end of the run (every exit path: complete/incomplete/
  // cancelled/stalled/step-failed/budget-exhausted). Distinct from the
  // generic summary.json name so multiple runs' terminal outcomes can be
  // told apart by filename alone even if their log directories were ever
  // consolidated into one place (e.g. archived under
  // .docs/long-term-planning/ per steps/README.md's guidance).
  writeRunStatus(summary) {
    const runStatusPath = join(this.logDir, `${this.runId}.status.json`);
    writeFileSync(runStatusPath, JSON.stringify({ ...summary, runId: this.runId, generatedAt: new Date().toISOString() }, null, 2), 'utf8');
    console.log(`Run status written to ${runStatusPath}`);
  }
}
