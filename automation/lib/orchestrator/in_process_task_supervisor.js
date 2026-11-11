/**
 * `InProcessTaskSupervisor` -- runs one AgenticTaskAdapter directly in the
 * orchestrator process while exposing the small lifecycle surface Monitor
 * already needs (`start`, `isAlive`, `signal`, `waitForExit`). This is the
 * direct-role replacement for ChildProcessSupervisor: no shell, Node child
 * process, or IPC boundary is involved.
 *
 * The supervisor owns the AbortController rather than the task so a monitor
 * or top-level SIGINT can stop the active role consistently. It normalizes
 * completion, failures, and aborts into an exit-like result but deliberately
 * preserves the role's own result object for later manifest validation.
 */
export class InProcessTaskSupervisor {
  /**
   * @param {import('./agentic_task_adapter.js').AgenticTaskAdapter} task
   * @param {object} [context] immutable/direct-role input excluding signal.
   */
  constructor(task, context = {}) {
    this.task = task;
    this.context = context;
    this.controller = new AbortController();
    this.started = false;
    this.exitInfo = null;
    this.runPromise = null;
    this.cancelSignal = null;
  }

  /** Starts exactly one direct task invocation. */
  start() {
    if (this.started) throw new Error('InProcessTaskSupervisor.start() may only be called once.');
    this.started = true;
    const taskContext = { ...this.context, signal: this.controller.signal };
    const taskName = typeof this.task.constructor?.taskName === 'function' ? this.task.constructor.taskName() : 'direct-role';
    this.runPromise = Promise.resolve()
      .then(() => {
        this.task.reportBoundary?.(taskContext, { boundary: `${taskName}-input-validation`, state: 'entered' });
        this.task.validateInput(taskContext);
        this.task.reportBoundary?.(taskContext, { boundary: `${taskName}-input-validation`, state: 'passed' });
        return this.task.run(taskContext);
      })
      .then((result) => {
        this.task.validateOutput(result);
        this.exitInfo = {
          code: this.controller.signal.aborted ? 130 : 0,
          signal: this.controller.signal.aborted ? this.cancelSignal ?? 'SIGINT' : null,
          result,
        };
        return this.exitInfo;
      })
      .catch((error) => {
        if (!this.task.failureReported) this.task.reportFailure?.(taskContext, error);
        this.exitInfo = {
          code: this.controller.signal.aborted ? 130 : 1,
          signal: this.controller.signal.aborted ? this.cancelSignal ?? 'SIGINT' : null,
          error: error instanceof Error ? error.message : String(error),
        };
        return this.exitInfo;
      });
    return this.runPromise;
  }

  isAlive() {
    return this.started && this.exitInfo === null;
  }

  /**
   * Requests graceful task cancellation. The signal name is retained for
   * parity with ChildProcessSupervisor and monitoring logs; there is no OS
   * signal delivery in the direct execution model.
   */
  signal(sig = 'SIGINT', reason = `In-process task cancelled by ${sig}`) {
    if (!this.isAlive()) return;
    this.cancelSignal = sig;
    this.controller.abort(reason);
    Promise.resolve(this.task.cancel(reason)).catch(() => {});
  }

  /** Resolves once the direct task settles, or reports a bounded wait timeout. */
  async waitForExit(timeoutMs = 120_000) {
    if (this.exitInfo) return this.exitInfo;
    if (!this.runPromise) return { code: null, signal: null, notStarted: true };
    let timer;
    const timeout = new Promise((resolve) => {
      timer = setTimeout(() => resolve({ code: null, signal: null, timedOut: true }), timeoutMs);
    });
    const result = await Promise.race([this.runPromise, timeout]);
    clearTimeout(timer);
    return result;
  }
}