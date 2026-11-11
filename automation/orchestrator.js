#!/usr/bin/env node
/**
 * `automation/orchestrator.js` runs direct planner, problem-decomposer, and
 * implementor task classes in a sequential pipeline. No role is spawned as a
 * child process: the pipeline owns one active direct role at a time so agents
 * cannot race over a shared checkout or integration-test resources.
 *
 * Config is a JSON object with a `monitoring` key (optional, defaults
 * apply) plus one direct `pipeline` key. Accepted via `--config <path-to-json-file>` or piped
 * to stdin when `--config` is omitted. See
 * `automation/schemas/orchestrator-config.schema.json` for the full
 * schema and `automation/README.md` for the config reference, action
 * table, and the "Keeping the orchestrator config schema up to date"
 * procedure.
 *
 * Extending to a NEW direct role: write one
 * `AgenticTaskAdapter` subclass (see
 * `automation/lib/orchestrator/agentic_task_adapter.js`'s header comment),
 * register it in `TASK_REGISTRY` below, and add its `$defs` entry to the
 * config schema and wire it into the pipeline. This is the
 * intended reusable shape for a future Phase 06 role-runner; see
 * `.docs/long-term-planning/automation_orchestrator_design_notes.md`.
 */
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { OrchestratorConfigValidator } from './lib/orchestrator/config_schema.js';
import { AgenticTaskRegistry } from './lib/orchestrator/agentic_task_registry.js';
import { PlannerTask } from './lib/orchestrator/tasks/planner_task.js';
import { ProblemDecomposerTask } from './lib/orchestrator/tasks/problem_decomposer_task.js';
import { ImplementorTask } from './lib/orchestrator/tasks/implementor_task.js';
import { OrchestratorRunLogger } from './lib/orchestrator/orchestrator_run_logger.js';
import { SummarizerService } from './lib/orchestrator/summarizer_service.js';
import { sanitizeRoleError } from './lib/orchestrator/role_telemetry.js';
import { SequentialPipelineRunner } from './lib/orchestrator/sequential_pipeline_runner.js';
import { GlobResolver, StepDiscovery } from './lib/step_discovery.js';
import { Ledger } from './lib/ledger.js';
import { defaultRunId, RunConfigResolver } from './lib/config.js';
import { readDefaultProviderSettings } from './lib/sdk_loader.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const TASK_REGISTRY = new AgenticTaskRegistry().register(PlannerTask).register(ProblemDecomposerTask).register(ImplementorTask);
let activeRun = null;

/**
 * Projects an unhandled error into durable telemetry without persisting raw
 * SDK/provider/tool text, which can contain credentials or prompt content.
 */
export function classifyUnhandledError(error) {
  const telemetry = error?.roleTelemetry;
  if (telemetry?.state === 'failed') return { ...telemetry.error, role: telemetry.role, boundary: telemetry.boundary, ...(telemetry.details && !telemetry.error?.details ? { details: telemetry.details } : {}) };
  return sanitizeRoleError(error, { root: ROOT });
}

function fail(message, code = 1) {
  console.error(message);
  process.exit(code);
}

function printHelp() {
  console.log(`Usage: node automation/orchestrator.js --config <path-to-json-file>
       cat config.json | node automation/orchestrator.js

Runs the direct sequential planner → problem_decomposer → implementor pipeline.
Registered direct roles: ${TASK_REGISTRY.names().join(', ') || '(none)'}. One role is active
at a time; no role is launched as a child process.

See automation/schemas/orchestrator-config.schema.json for the full config
schema and automation/README.md for the config reference and action table.

Options:
  --config <path>   Path to a JSON config file (else read from stdin)
  --quiet           Suppress progress output; terminal failures and artifact paths remain visible
  -h, --help        Show this help
`);
}

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

/** Runs eligible steps in order and stops permanently at the first non-closed result. */
export async function runEligibleSteps({ eligibleSteps, ledger, runner, ledgerPath, runId, logDir, runLogger = null }) {
  const results = [];
  for (const step of eligibleSteps) {
    const description = ledger.describeRow(step.id);
    runLogger?.log(`Current step: ${step.id}${description ? ` — ${description}` : ''}`);
    results.push(await runner.runStep({ step, ledgerPath, runId, logDir }));
    if (results.at(-1).status !== 'closed') break;
  }
  return results;
}

/** Derives the only truthful terminal status from the completed step result set. */
export function pipelineTerminalStatus(results) {
  if (results.length === 0) return 'already-complete';
  return results.every((result) => result.status === 'closed') ? 'complete' : 'blocked';
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv.includes('-h') || argv.includes('--help')) {
    printHelp();
    process.exit(0);
  }
  const configFlagIndex = argv.indexOf('--config');
  const configPath = configFlagIndex !== -1 ? argv[configFlagIndex + 1] : null;
  const quiet = argv.includes('--quiet');
  if (configFlagIndex !== -1 && !configPath) fail('--config requires a value');

  let rawConfig;
  if (configPath) {
    if (!existsSync(configPath)) fail(`--config path not found: ${configPath}`);
    rawConfig = readFileSync(configPath, 'utf8');
  } else {
    rawConfig = await readStdin();
    if (!rawConfig.trim()) fail('No --config path given and stdin was empty. See --help.');
  }

  let parsedConfig;
  try {
    parsedConfig = JSON.parse(rawConfig);
  } catch (error) {
    fail(`Config is not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
  }

  const validator = new OrchestratorConfigValidator(TASK_REGISTRY);
  const { valid, errors, taskName } = validator.validate(parsedConfig);
  if (!valid) {
    fail(`Config failed validation:\n${errors.map((e) => `  - ${e}`).join('\n')}`);
  }

  if (taskName !== 'pipeline') fail('Legacy "step_iterator" orchestration is no longer supported. Migrate to the direct "pipeline" configuration documented in automation/README.md.');
  const pipeline = parsedConfig.pipeline;
  const runId = defaultRunId();
  const resolver = new RunConfigResolver(ROOT, (message) => { throw new Error(message); });
  const plannerConfig = pipeline.planner;
  const resolved = resolver.resolve({ stepsDir: plannerConfig.stepsDir, stepsGlob: null, todo: plannerConfig.todo ?? null, idPattern: plannerConfig.idPattern ?? null, checkboxPattern: null, runLabel: plannerConfig.runLabel ?? null, runId, skills: plannerConfig.skills ?? [], closingGates: [], logDir: join(ROOT, 'automation', '.pipeline-logs', runId) });
  const logDir = resolved.LOG_DIR;
  mkdirSync(logDir, { recursive: true });
  const orchestratorLogDir = join(ROOT, 'automation', '.orchestrator-logs', `${runId}-pipeline`);
  const runLogger = new OrchestratorRunLogger(orchestratorLogDir, { quiet });
  const summarizer = new SummarizerService({ root: ROOT, config: parsedConfig.summarizer ?? {}, defaultProviderSettings: readDefaultProviderSettings(), runLogger });
  activeRun = { runId, runLogger };
  runLogger.writeStatus({ task: 'pipeline', runId, phase: 'initializing', activeRole: null, activeBoundary: 'pipeline-initialization', activeBoundaryState: 'entered', lastPassedBoundary: null });
  runLogger.log(`Orchestrator starting: runId=${runId} logDir=${logDir}`);
  const discovery = new StepDiscovery({ stepsDir: resolved.STEPS_DIR, stepsGlob: null, idPattern: resolved.ID_PATTERN, globResolver: new GlobResolver(ROOT), fail: (message) => { throw new Error(message); } });
  const ledger = new Ledger(resolved.TODO_PATH, resolved.CHECKBOX_TEMPLATE);
  const discoveredSteps = discovery.discover();
  const eligibleSteps = discoveredSteps.filter((step) => !ledger.isRowChecked(step.id));
  runLogger.log(`Pipeline ready: discovered=${discoveredSteps.length} eligible=${eligibleSteps.length}`);
  const runner = new SequentialPipelineRunner({ registry: TASK_REGISTRY, root: ROOT, agent: pipeline.agent ?? {}, planner: pipeline.planner, problemDecomposer: pipeline.problemDecomposer, implementor: pipeline.implementor, roleContext: { runLabel: resolved.RUN_LABEL }, defaultProviderSettings: readDefaultProviderSettings(), runLogger, summarizer });
  const cancelHandler = (signal) => { runLogger.logWarn(`Received ${signal}: cancelling active direct role.`); runner.cancel(`${signal} received by orchestrator`); };
  process.on('SIGINT', cancelHandler);
  process.on('SIGTERM', cancelHandler);

  const results = await runEligibleSteps({ eligibleSteps, ledger, runner, ledgerPath: resolved.TODO_PATH, runId, logDir, runLogger });

  process.removeListener('SIGINT', cancelHandler);
  process.removeListener('SIGTERM', cancelHandler);

  const status = pipelineTerminalStatus(results);
  const complete = status !== 'blocked';
  runLogger.writeStatus({ phase: status, activeRole: null, activeBoundary: 'pipeline-complete', activeBoundaryState: 'passed' });
  runLogger.stopHeartbeat();
  runLogger.writeSummary({ task: 'pipeline', runId, status, results });
  runLogger.terminal(`Pipeline finished: ${status}`, { force: true });
  runLogger.terminal(`Artifacts: summary=${runLogger.summaryPath} status=${runLogger.statusPath} log=${runLogger.logPath}`, { force: true });
  process.exit(complete ? 0 : 1);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((error) => {
    // A direct pipeline has no child-process supervisor to leave a terminal
    // artifact behind on its behalf. Record an initialized run's unexpected
    // failure before exiting, but avoid persisting arbitrary exception content
    // because it can include sensitive values from a provider or tool error.
    activeRun?.runLogger.logError('Direct pipeline failed with an unhandled error.');
    const terminalError = classifyUnhandledError(error);
    const failedRoleTelemetry = error?.roleTelemetry?.state === 'failed' ? error.roleTelemetry : null;
    activeRun?.runLogger.writeSummary({
      task: 'pipeline',
      runId: activeRun.runId,
      status: 'failed',
      error: terminalError,
    });
    activeRun?.runLogger.writeStatus({
      phase: 'failed',
      activeBoundary: failedRoleTelemetry?.boundary ?? terminalError.boundary ?? activeRun.runLogger.status.activeBoundary ?? 'pipeline-failure',
      activeBoundaryState: 'failed',
      ...(failedRoleTelemetry ? { roleTelemetry: failedRoleTelemetry } : { terminalError }),
    });
    activeRun?.runLogger.stopHeartbeat();
    activeRun?.runLogger.logError(`Pipeline failed: boundary=${terminalError.boundary ?? 'unknown'} category=${terminalError.category ?? 'unknown'}`);
    activeRun?.runLogger.logError(`Artifacts: summary=${activeRun.runLogger.summaryPath} status=${activeRun.runLogger.statusPath} log=${activeRun.runLogger.logPath}`);
    process.exit(3);
  });
}
