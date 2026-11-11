import { join } from 'node:path';
import { AgenticTaskAdapter } from '../agentic_task_adapter.js';
import { RunConfigResolver } from '../../config.js';

// camelCase task-config key -> step_iterator.js CLI flag. Array-valued keys
// (skills, closingGates) are repeated; boolean keys are flags with no
// value; everything else is `--flag <value>`.
const SCALAR_FLAGS = {
  stepsDir: '--steps-dir', stepsGlob: '--steps-glob', todo: '--todo', idPattern: '--id-pattern',
  checkboxPattern: '--checkbox-pattern', runLabel: '--run-label', runId: '--run-id', logDir: '--log-dir',
  model: '--model', planModel: '--plan-model', actModel: '--act-model', provider: '--provider',
  thinking: '--thinking', planTimeout: '--plan-timeout', actTimeout: '--act-timeout',
  maxAttemptsPerStep: '--max-attempts-per-step', maxIterations: '--max-iterations', stallLimit: '--stall-limit',
  only: '--only', startAt: '--start-at',
};
const ARRAY_FLAGS = { skills: '--skill', closingGates: '--closing-gate', modelChain: '--model-chain' };
const BOOLEAN_FLAGS = {
  continueOnFailure: '--continue-on-failure', force: '--force', skipMemoryDump: '--skip-memory-dump',
  verboseEvents: '--verbose-events',
};

function fail(message) {
  throw new Error(message);
}

/**
 * `StepIteratorTaskAdapter` -- the first (and, as of this writing, only)
 * registered `AgenticTaskAdapter`. Translates the config object's
 * "step_iterator" property directly into `automation/step_iterator.js`'s
 * real CLI flags, and reuses `automation/lib/config.js`'s own
 * `RunConfigResolver` for `resolveLogDir()` so the orchestrator's guess at
 * the child's log directory is derived by the EXACT SAME logic the child
 * itself will use -- not a re-implementation that could silently drift.
 */
export class StepIteratorTaskAdapter extends AgenticTaskAdapter {
  static taskName() {
    return 'step_iterator';
  }

  scriptPath() {
    return join(this.root, 'automation', 'step_iterator.js');
  }

  buildArgv() {
    const cfg = this.taskConfig;
    const argv = [];
    for (const [key, flag] of Object.entries(SCALAR_FLAGS)) {
      if (cfg[key] !== undefined && cfg[key] !== null) argv.push(flag, String(cfg[key]));
    }
    for (const [key, flag] of Object.entries(ARRAY_FLAGS)) {
      for (const value of cfg[key] ?? []) argv.push(flag, String(value));
    }
    for (const [key, flag] of Object.entries(BOOLEAN_FLAGS)) {
      if (cfg[key]) argv.push(flag);
    }
    return argv;
  }

  /** Parses this adapter's own buildArgv() output back through step_iterator.js's own ArgParser-equivalent resolution, guaranteeing identical LOG_DIR derivation. */
  resolveLogDir() {
    const cfg = this.taskConfig;
    const resolver = new RunConfigResolver(this.root, fail);
    const resolved = resolver.resolve({
      stepsDir: cfg.stepsDir ?? null,
      stepsGlob: cfg.stepsGlob ?? null,
      todo: cfg.todo ?? null,
      idPattern: cfg.idPattern ?? null,
      checkboxPattern: cfg.checkboxPattern ?? null,
      runLabel: cfg.runLabel ?? null,
      runId: cfg.runId ?? null,
      skills: cfg.skills ?? [],
      closingGates: cfg.closingGates ?? [],
      logDir: cfg.logDir ?? null,
    });
    return resolved.LOG_DIR;
  }

  statusFilePath(logDir) {
    return join(logDir, 'status.json');
  }

  summaryFilePath(logDir) {
    return join(logDir, 'summary.json');
  }

  runLogPath(logDir) {
    return join(logDir, 'run.log');
  }

  describeForPrompt() {
    const cfg = this.taskConfig;
    return `step_iterator.js run over ${cfg.stepsDir ?? cfg.stepsGlob} (model=${cfg.model ?? '(provider default)'})`;
  }
}
