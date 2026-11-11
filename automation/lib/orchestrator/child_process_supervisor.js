import { spawn } from 'node:child_process';

/**
 * `ChildProcessSupervisor` -- spawns and manages exactly one child process
 * on behalf of a `Monitor`. Task-agnostic: knows nothing about
 * step_iterator.js specifically, only about a script path + argv. Mirrors
 * the cancellation posture `automation/step_iterator.js` itself uses and
 * `automation/README.md` documents for a human supervisor: signal first
 * (SIGINT, not SIGKILL), then poll for real exit rather than trusting a
 * signal handler running to mean the process has finished.
 */
export class ChildProcessSupervisor {
  /**
   * @param {string} command e.g. process.execPath ('node').
   * @param {string[]} argv full argv including the script path.
   * @param {object} [options] forwarded to child_process.spawn (cwd, env, stdio).
   */
  constructor(command, argv, options = {}) {
    this.command = command;
    this.argv = argv;
    this.options = options;
    this.child = null;
    this.exitInfo = null; // { code, signal } once the child has exited
  }

  start() {
    this.child = spawn(this.command, this.argv, { stdio: 'ignore', ...this.options });
    this.child.on('exit', (code, signal) => {
      this.exitInfo = { code, signal };
    });
    return this.child.pid;
  }

  isAlive() {
    return this.child !== null && this.exitInfo === null;
  }

  /** Sends SIGINT (graceful) unless a stronger signal is explicitly requested. */
  signal(sig = 'SIGINT') {
    if (this.child && this.isAlive()) {
      this.child.kill(sig);
    }
  }

  /**
   * Resolves once the child has actually exited (verified via the 'exit'
   * event, not merely "a signal was sent"), or after `timeoutMs` elapses
   * (whichever comes first) -- mirrors the "always poll ps -p <PID> to
   * confirm the process actually exited" guidance in automation/README.md.
   */
  async waitForExit(timeoutMs = 30000) {
    if (this.exitInfo) return this.exitInfo;
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve(this.exitInfo ?? { code: null, signal: null, timedOut: true }), timeoutMs);
      this.child.once('exit', (code, signal) => {
        clearTimeout(timer);
        resolve({ code, signal });
      });
    });
  }
}
