/**
 * `AgenticTaskAdapter` -- the extension point for `automation/orchestrator.js`.
 * Registering a NEW agentic task (beyond `step_iterator`, e.g. a planner,
 * problem decomposer, implementor, test writer, or code-reviewer task) means
 * writing one subclass of this abstract base and adding it to
 * `AgenticTaskRegistry`. Direct in-process roles implement `run()` and use
 * `InProcessTaskSupervisor`; the legacy child-process methods remain during
 * the staged migration away from step_iterator.js's combined process. See
 * `.docs/long-term-planning/automation_orchestrator_design_notes.md` for
 * the rationale and how this shape is intended to generalize to a future
 * Phase 06 role-runner.
 *
 * A `Monitor` is paired 1:1 with exactly one running adapter instance (no
 * further abstraction needed there yet, per the current scope) but reads
 * everything it needs to observe that task ONLY through this adapter's
 * interface -- it never assumes step_iterator.js-specific file names or
 * shapes directly.
 *
 * Every direct in-process adapter MUST call reportBoundary() immediately before
 * and after each meaningful lifecycle boundary (input validation, SDK load /
 * creation, subscription, turn start, durable artifact write, and cleanup as
 * applicable). On a failure, the supervisor reports the adapter's current
 * boundary as failed. The runner supplies context.reportBoundary in production
 * and projects it to orchestrator-status.json; the no-op fallback exists only
 * for focused injected-SDK tests.
 */
export class AgenticTaskAdapter {
  /** Stable registry key, e.g. "step_iterator". */
  static taskName() {
    throw new Error('AgenticTaskAdapter.taskName() must be implemented by a subclass.');
  }

  /**
   * @param {object} taskConfig the config object's task-specific key contents
   *   (e.g. the "step_iterator" property), already schema-validated.
   * @param {string} root absolute repository root.
   */
  constructor(taskConfig, root) {
    this.taskConfig = taskConfig;
    this.root = root;
    this.currentBoundary = null;
    this.failureReported = false;
  }

  /**
   * Reports a safe direct-role lifecycle event. Concrete adapters must use this
   * rather than writing status artifacts themselves, so the orchestrator owns
   * one current-run status projection. Event diagnostics are normalized before
   * delivery and never retain raw exception stacks or credential-like text.
   *
   * @param {object} context role input supplied by SequentialPipelineRunner.
   * @param {{ boundary: string, state: 'entered'|'passed'|'failed', error?: unknown, details?: object }} event
   */
  reportBoundary(context, event) {
    const normalized = { ...event, role: this.constructor.taskName?.() ?? 'unknown' };
    this.currentBoundary = normalized.boundary;
    context?.reportBoundary?.(normalized);
  }

  /** Called by the supervisor when validation or role execution throws. */
  reportFailure(context, error) {
    if (this.failureReported) return;
    this.failureReported = true;
    this.reportBoundary(context, {
      boundary: this.currentBoundary ?? `${this.constructor.taskName?.() ?? 'unknown'}-unknown`,
      state: 'failed',
      error,
    });
  }

  /**
   * Runs this task directly in the orchestrator process.
   *
   * `context.signal` is an AbortSignal owned by the supervisor. A role must
   * observe it at safe boundaries and return a truthful terminal result; it
   * must never start another process merely to satisfy this interface.
   *
   * @param {object} context role input, including `signal`.
   * @returns {Promise<object>} normalized role-specific terminal result.
   */
  async run(_context) {
    throw new Error('AgenticTaskAdapter.run() must be implemented by a direct in-process task subclass.');
  }

  /**
   * Gives a direct task a chance to release SDK/session resources after its
   * supervisor aborts. Roles that only observe context.signal may leave this
   * as the no-op default.
   *
   * @param {string} _reason cancellation reason for diagnostics.
   * @returns {Promise<void>}
   */
  async cancel(_reason) {}

  /**
   * Validates a direct role's input before the supervisor starts it. Concrete
   * role adapters override this to fail closed on malformed handoff artifacts.
   *
   * @param {object} _context role input.
   */
  validateInput(_context) {}

  /**
   * Validates a direct role's terminal output before a pipeline may hand it to
   * a later role. Concrete role adapters override this for typed manifests.
   *
   * @param {object} _result role terminal result.
   */
  validateOutput(_result) {}

  /** Absolute path to the child script this adapter runs, e.g. automation/step_iterator.js. */
  scriptPath() {
    throw new Error('scriptPath() must be implemented by a subclass.');
  }

  /** Builds the exact argv (excluding the script path itself) the child process should be spawned with. */
  buildArgv() {
    throw new Error('buildArgv() must be implemented by a subclass.');
  }

  /** Resolves the absolute log directory this task instance will write to, so the Monitor knows where to look BEFORE the child has started (must mirror the child's own default-log-dir derivation). */
  resolveLogDir() {
    throw new Error('resolveLogDir() must be implemented by a subclass.');
  }

  /** Absolute path to the task's live heartbeat file (step_iterator.js's status.json equivalent). */
  statusFilePath(logDir) {
    throw new Error('statusFilePath() must be implemented by a subclass.');
  }

  /** Absolute path to the task's terminal outcome file (step_iterator.js's summary.json equivalent). */
  summaryFilePath(logDir) {
    throw new Error('summaryFilePath() must be implemented by a subclass.');
  }

  /** Absolute path to the task's line-numbered console-mirror log file (step_iterator.js's run.log equivalent). */
  runLogPath(logDir) {
    throw new Error('runLogPath() must be implemented by a subclass.');
  }

  /** Short human-readable description of this task instance, used in the reviewer prompt and monitor logs. */
  describeForPrompt() {
    throw new Error('describeForPrompt() must be implemented by a subclass.');
  }
}
