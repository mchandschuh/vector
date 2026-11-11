import { existsSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

/** Default closing-gate commands run at the end of every act turn (additive: --closing-gate appends more, never replaces these). */
export const DEFAULT_CLOSING_GATES = [
  'npm run typecheck',
  'npm run lint',
  'git diff --check',
  'npm run check:audit-manifest',
  'npm run check:audit-matrix-coverage',
];

/** Default required-reading skill docs cited in every plan-turn prompt (repeat --skill to add more). */
export const DEFAULT_SKILLS = ['.cline/skills/process/SKILL.md'];

/** Default step-id capture pattern: one leading alnum "prefix", a dash, then digits, e.g. P4-06, W-3, RESEARCH-12. */
export const DEFAULT_ID_PATTERN_SOURCE = '^([A-Za-z][A-Za-z0-9]*-\\d+)-';

/** Default checkbox-detection template; `{id}` is replaced with the exact (regex-escaped) step id. */
export const DEFAULT_CHECKBOX_PATTERN_TEMPLATE = '^- \\[x\\] \\*\\*{id}\\b';

/** The tag used in the machine-readable closing trailer the act turn must emit, e.g. "STEP_RESULT: P4-06 closed". */
export const RESULT_TRAILER_TAG = 'STEP_RESULT';

/** Default --run-id: an ISO-8601 timestamp with all punctuation stripped, e.g. "20260911T181905Z". */
export function defaultRunId() {
  return new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
}

/** Best-effort human label from a phase-style directory name, e.g. ".../phases/04" -> "Phase 04". */
export function deriveRunLabel(dirPath) {
  const parts = dirPath.split(/[\\/]+/).filter(Boolean);
  const last = parts[parts.length - 1];
  const parentLast = parts[parts.length - 2];
  if (parentLast && /^phases?$/i.test(parentLast) && /^\d+$/.test(last)) {
    return `Phase ${last}`;
  }
  return last ? `Step set "${last}"` : 'Step iterator run';
}

export function requireValue(argv, index, flag, fail) {
  const value = argv[index];
  if (value === undefined) fail(`${flag} requires a value`);
  return value;
}

export function requirePositiveInt(value, flag, fail) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isInteger(parsed) || parsed <= 0) fail(`${flag} requires a positive integer, got: ${value}`);
  return parsed;
}

export function requireNonNegativeInt(value, flag, fail) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isInteger(parsed) || parsed < 0) fail(`${flag} requires a non-negative integer, got: ${value}`);
  return parsed;
}

/**
 * `ArgParser` -- parses `step_iterator.js`'s CLI argv into a plain options
 * object. Extracted from `step_iterator.js`'s former module-level
 * `parseArgs` function as part of the OOP prefactor described in
 * `.docs/long-term-planning/automation_orchestrator_design_notes.md`. Flag
 * set, defaults, and every error message are unchanged.
 */
export class ArgParser {
  /** @param {(message: string, code?: number) => never} fail */
  constructor(fail) {
    this.fail = fail;
  }

  parse(argv) {
    const fail = this.fail;
    const result = {
      stepsDir: null, stepsGlob: null, todo: null, idPattern: null, checkboxPattern: null,
      runLabel: null, runId: null, skills: [], closingGates: [], model: null, modelChain: [], planModel: null,
      actModel: null, provider: null, thinking: null, planTimeout: 0, actTimeout: 0,
      maxAttemptsPerStep: 3, maxIterations: 40, stallLimit: 2, continueOnFailure: false,
      only: null, startAt: null, force: false, skipMemoryDump: false, verboseEvents: false,
      dryRun: false, help: false, logDir: null,
    };
    for (let i = 0; i < argv.length; i++) {
      const arg = argv[i];
      switch (arg) {
        case '--steps-dir': result.stepsDir = requireValue(argv, ++i, '--steps-dir', fail); break;
        case '--steps-glob': result.stepsGlob = requireValue(argv, ++i, '--steps-glob', fail); break;
        case '--todo': result.todo = requireValue(argv, ++i, '--todo', fail); break;
        case '--id-pattern': result.idPattern = requireValue(argv, ++i, '--id-pattern', fail); break;
        case '--checkbox-pattern': result.checkboxPattern = requireValue(argv, ++i, '--checkbox-pattern', fail); break;
        case '--run-label': result.runLabel = requireValue(argv, ++i, '--run-label', fail); break;
        case '--run-id': result.runId = requireValue(argv, ++i, '--run-id', fail); break;
        case '--skill': result.skills.push(requireValue(argv, ++i, '--skill', fail)); break;
        case '--closing-gate': result.closingGates.push(requireValue(argv, ++i, '--closing-gate', fail)); break;
        case '--log-dir': result.logDir = requireValue(argv, ++i, '--log-dir', fail); break;
        case '--model': result.model = requireValue(argv, ++i, '--model', fail); break;
        case '--model-chain': result.modelChain.push(requireValue(argv, ++i, '--model-chain', fail)); break;
        case '--plan-model': result.planModel = requireValue(argv, ++i, '--plan-model', fail); break;
        case '--act-model': result.actModel = requireValue(argv, ++i, '--act-model', fail); break;
        case '--provider': result.provider = requireValue(argv, ++i, '--provider', fail); break;
        case '--thinking': result.thinking = requireValue(argv, ++i, '--thinking', fail); break;
        case '--plan-timeout': result.planTimeout = requireNonNegativeInt(argv[++i], '--plan-timeout', fail); break;
        case '--act-timeout': result.actTimeout = requireNonNegativeInt(argv[++i], '--act-timeout', fail); break;
        case '--max-attempts-per-step': result.maxAttemptsPerStep = requirePositiveInt(argv[++i], '--max-attempts-per-step', fail); break;
        case '--stall-limit': result.stallLimit = requirePositiveInt(argv[++i], '--stall-limit', fail); break;
        case '--max-iterations': result.maxIterations = requirePositiveInt(argv[++i], '--max-iterations', fail); break;
        case '--continue-on-failure': result.continueOnFailure = true; break;
        case '--only': result.only = requireValue(argv, ++i, '--only', fail); break;
        case '--start-at': result.startAt = requireValue(argv, ++i, '--start-at', fail); break;
        case '--force': result.force = true; break;
        case '--skip-memory-dump': result.skipMemoryDump = true; break;
        case '--verbose-events': result.verboseEvents = true; break;
        case '--dry-run': result.dryRun = true; break;
        case '-h':
        case '--help': result.help = true; break;
        default: fail(`Unknown argument: ${arg}`);
      }
    }
    return result;
  }
}

/**
 * `RunConfigResolver` -- resolves every path/pattern/label config value
 * from parsed args, applying defaults derived from --steps-dir when the
 * more specific flags are omitted. Extracted from `step_iterator.js`'s
 * former module-level `resolveConfig`/`resolveFromCwdOrRoot` functions
 * (which closed over the module-level `ROOT` constant) as part of the OOP
 * prefactor described in
 * `.docs/long-term-planning/automation_orchestrator_design_notes.md`.
 */
export class RunConfigResolver {
  /**
   * @param {string} root absolute repository root.
   * @param {(message: string, code?: number) => never} fail
   */
  constructor(root, fail) {
    this.root = root;
    this.fail = fail;
  }

  resolveFromCwdOrRoot(p) {
    if (p.startsWith('/')) return p;
    const fromCwd = join(process.cwd(), p);
    if (existsSync(fromCwd)) return fromCwd;
    return join(this.root, p);
  }

  resolve(a) {
    const fail = this.fail;
    if (!a.stepsDir && !a.stepsGlob) {
      fail('One of --steps-dir or --steps-glob is required. See --help or automation/README.md.');
    }
    const STEPS_GLOB = a.stepsGlob ?? null;
    const STEPS_DIR = a.stepsDir ? this.resolveFromCwdOrRoot(a.stepsDir) : null;
    let TODO_PATH;
    if (a.todo) {
      TODO_PATH = this.resolveFromCwdOrRoot(a.todo);
    } else if (STEPS_DIR) {
      TODO_PATH = join(dirname(STEPS_DIR), 'todo.md');
    } else {
      fail('--todo is required when using --steps-glob (there is no single implied parent directory).');
    }

    const idPatternSource = a.idPattern ?? DEFAULT_ID_PATTERN_SOURCE;
    let ID_PATTERN;
    try {
      ID_PATTERN = new RegExp(idPatternSource);
    } catch (error) {
      fail(`--id-pattern "${idPatternSource}" is not a valid regular expression: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (!/\((?!\?)/.test(idPatternSource)) {
      fail(`--id-pattern "${idPatternSource}" has no capturing group; it must capture the step id, e.g. "^(P5-\\d+)-".`);
    }

    const CHECKBOX_TEMPLATE = a.checkboxPattern ?? DEFAULT_CHECKBOX_PATTERN_TEMPLATE;
    const RUN_ID = a.runId ?? defaultRunId();

    const slugSource = STEPS_DIR ? dirname(STEPS_DIR) : dirname(TODO_PATH);
    const slug = relative(this.root, slugSource).split(/[\\/]+/).filter(Boolean).map((seg) => seg.replace(/^\.+/, '')).filter(Boolean).join('-') || 'default';
    const LOG_DIR = a.logDir ? this.resolveFromCwdOrRoot(a.logDir) : join(this.root, 'automation', '.step-logs', `${RUN_ID}-${slug}`);

    const RUN_LABEL = a.runLabel ?? deriveRunLabel(slugSource);
    const SKILLS = [...DEFAULT_SKILLS, ...a.skills];
    const CLOSING_GATES = [...DEFAULT_CLOSING_GATES, ...a.closingGates];

    return { STEPS_DIR, STEPS_GLOB, TODO_PATH, LOG_DIR, ID_PATTERN, CHECKBOX_TEMPLATE, RUN_LABEL, RUN_ID, SKILLS, CLOSING_GATES };
  }
}
