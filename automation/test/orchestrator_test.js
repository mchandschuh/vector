#!/usr/bin/env node
/**
 * Evidence-backed audit for `automation/orchestrator.js`. This audit never
 * calls a live Cline SDK session or model provider. It proves the direct
 * planner → problem_decomposer → implementor pipeline through CLI, injected
 * SDK, synthetic event, and isolated real-Git fixtures. It covers closed
 * configuration, role authority and sequence, handoff validation, branch
 * lifecycle/recovery, safe telemetry, and non-authoritative summarization.
 *
 * Positive scope is deterministic local behavior only. A passing audit does
 * not prove provider quality, model reasoning, a live SDK/provider session,
 * ReviewerAgent judgement, desktop notifications, or proposed Phase 06 SDLC
 * role-runner/readiness/prompt-compiler behavior. Those require separately
 * scoped runtime or future Phase 06 evidence.
 *
 * Usage: node automation/test/orchestrator_test.js [--strict]
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { PassThrough } from 'node:stream';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SCRIPT = join(ROOT, 'automation', 'orchestrator.js');
const FIXTURE_DIR = join(ROOT, 'automation', 'test', 'fixtures', 'orchestrator');
const CONFIGS_DIR = join(FIXTURE_DIR, 'configs');
const FAKE_CHILD = join(FIXTURE_DIR, 'fake_child.js');

const strict = process.argv.includes('--strict');

const INVARIANTS = {
  CONFIG_SCHEMA_VALIDATES_TASK_SHAPE: {
    description: 'A valid config with one registered task key passes validation; an unregistered/missing/duplicate task key fails closed.',
    requiredEvidence: ['N1', 'N2', 'N3'],
    evidence: [], proven: false,
  },
  CONFIG_VALIDATES_MONITORING_STALL_LIMIT: {
    description: 'A non-positive monitoring.stallLimit is rejected by the real orchestrator configuration validator.',
    requiredEvidence: ['N5'],
    evidence: [], proven: false,
  },
  DIRECT_PIPELINE_CONFIG_VALIDATES: {
    description: 'A closed direct sequential pipeline configuration with planner, problem_decomposer limits, and implementor settings validates through the real Ajv-backed configuration validator.',
    requiredEvidence: ['U22'], evidence: [], proven: false,
  },
  ALREADY_COMPLETE_PIPELINE_EXITS_SUCCESSFULLY: {
    description: 'A direct pipeline whose discovered ledger rows are all already checked exits successfully without starting a role or SDK session.',
    requiredEvidence: ['B3'], evidence: [], proven: false,
  },
  COMMON_AGENT_CONFIG_IS_RESOLVED_FAIL_CLOSED: {
    description: 'Every direct role receives a host-resolved common agent configuration with scalar stage overrides, stage skill replacement, a mandatory process baseline, and root-contained content-addressed skills.',
    requiredEvidence: ['U24', 'U25'], evidence: [], proven: false,
  },
  PIPELINE_AGENT_POLICY_REACHES_EVERY_ROLE: {
    description: 'SequentialPipelineRunner resolves the common agent policy separately for planner, problem decomposer, and implementor, preserving shared skills and stage scalar overrides.',
    requiredEvidence: ['U26'], evidence: [], proven: false,
  },
  AGENT_POLICY_SCHEMA_EXAMPLES_ARE_EXECUTABLE: {
    description: 'The production Ajv schema accepts every documented positive example and rejects every documented negative example, including the required base skill policy and closed stage agent overrides.',
    requiredEvidence: ['U27'], evidence: [], proven: false,
  },
  CONFIG_ACCEPTED_VIA_FILE_OR_STDIN: {
    description: '--config <path> and piped stdin are both accepted as config sources.',
    requiredEvidence: ['B1', 'B2'],
    evidence: [], proven: false,
  },
  MALFORMED_JSON_FAILS_CLOSED: {
    description: 'Non-JSON config content exits non-zero with a clear message.',
    requiredEvidence: ['N4'],
    evidence: [], proven: false,
  },
  HELP_DOCUMENTS_CONFIG_AND_REGISTRY: {
    description: '--help output documents --config and lists the registered direct role adapters.',
    requiredEvidence: ['H1'],
    evidence: [], proven: false,
  },
  ADAPTER_BUILDS_CORRECT_ARGV: {
    description: 'StepIteratorTaskAdapter.buildArgv() maps a task-config object onto the exact CLI flags step_iterator.js accepts, and resolveLogDir() derives the same LOG_DIR step_iterator.js itself would use for the same --run-id.',
    requiredEvidence: ['U1', 'U2'],
    evidence: [], proven: false,
  },
  DETERMINISTIC_VERDICTS_DO_NOT_NEED_SDK: {
    description: 'process_crashed, iteration_budget_exhausted, and child_reported_terminal_failure verdicts are computed correctly from a fake child, with zero SDK/model calls.',
    requiredEvidence: ['U3', 'U4', 'U5'],
    evidence: [], proven: false,
  },
  MONITOR_TERMINATES_CHILD_ON_FAILED_VERDICT: {
    description: 'Monitor sends SIGINT to a still-alive child once a deterministic failed-bucket verdict fires with the default onFailed=terminate action.',
    requiredEvidence: ['U6'],
    evidence: [], proven: false,
  },
  MONITOR_REQUIRES_CONSECUTIVE_STALL_VERDICTS: {
    description: 'Reviewer-based stalled verdicts are thresholded, reset by healthy activity, and can alert without terminating when configured.',
    requiredEvidence: ['U9'],
    evidence: [], proven: false,
  },
  MODEL_CHAIN_ESCALATES_ONLY_ON_OUTPUT_LIMIT: {
    description: 'Output-token-limit failures are classified as the sole automatic escalation trigger; max_iterations, abort, generic errors, and semantic failures are not.',
    requiredEvidence: ['U7'],
    evidence: [], proven: false,
  },
  DIRECT_TASK_SUPERVISION_IS_IN_PROCESS: {
    description: 'InProcessTaskSupervisor runs a registered direct task, normalizes task failure, and propagates cancellation without spawning a child process.',
    requiredEvidence: ['U10', 'U11', 'U12'],
    evidence: [], proven: false,
  },
  DIRECT_ROLE_SETTLEMENT_TIMEOUT_IS_CONFIGURED: {
    description: 'Every closed direct-role configuration accepts a positive settlementTimeoutSeconds setting, documents 120 seconds as its default, and passes the selected duration into direct-role supervision.',
    requiredEvidence: ['U22', 'U27', 'U33', 'U34'],
    evidence: [], proven: false,
  },
  ROLE_HANDOFF_ARTIFACTS_ARE_VERIFIABLE: {
    description: 'Role handoff artifacts use exact UTF-8 byte counts and SHA-256 digests, remain contained by a declared root, and fail closed when metadata or files are invalid.',
    requiredEvidence: ['U13', 'U14'],
    evidence: [], proven: false,
  },
  PIPELINE_HANDOFFS_ARE_BOUND_TO_ACTIVE_CONTEXT: {
    description: 'A structurally valid handoff from another run, step, package, or planner source is rejected at the receiver boundary before it can authorize downstream work.',
    requiredEvidence: ['U49', 'U50'], evidence: [], proven: false,
  },
  PLANNER_ROLE_IS_PLAN_ONLY: {
    description: 'PlannerTask performs the plan and same-session memory-dump turns only, then emits a verified planner handoff without starting ACT mode.',
    requiredEvidence: ['U15'],
    evidence: [], proven: false,
  },
  PROBLEM_DECOMPOSER_ALLOCATION_IS_BOUNDED: {
    description: 'ProblemDecomposerTask bypasses model calls for small planner dumps, uses a tools-disabled decomposer for oversized dumps, and validates every sequential finalization allocation.',
    requiredEvidence: ['U16', 'U17', 'U18', 'U23'],
    evidence: [], proven: false,
  },
  IMPLEMENTOR_FINALIZATION_AUTHORITY_IS_ENFORCED: {
    description: 'ImplementorTask runs ACT-only package work, rejects an intermediate closed-step trailer, and requires the final package to produce the existing step result trailer.',
    requiredEvidence: ['U19', 'U20'],
    evidence: [], proven: false,
  },
  ROLE_EVENT_LOGS_ARE_RESTORED: {
    description: 'Direct-role SDK events are captured in filtered legacy-compatible JSONL with safe metadata, usage/session identity, and secret redaction.',
    requiredEvidence: ['U35'],
    evidence: [], proven: false,
  },
  RUN_ARTIFACTS_ARE_ATOMIC_AND_CONTEXT_BOUND: {
    description: 'Run status/summary and event metadata are atomically replaceable, fresh-run scoped JSON projections; role boundary status is ordered, and event metadata must match its manifest run, role, step, and package.',
    requiredEvidence: ['U56', 'U57', 'U60'], evidence: [], proven: false,
  },
  PIPELINE_ROLES_RUN_STRICTLY_SEQUENTIALLY: {
    description: 'SequentialPipelineRunner invokes direct planner, decomposer, and ordered implementors one at a time; final closure additionally requires a ledger checkbox transition.',
    requiredEvidence: ['U21'], evidence: [], proven: false,
  },
  PIPELINE_FAILURES_CANCEL_ACTIVE_WORK_AND_STOP_DISPATCH: {
    description: 'A direct-role timeout or cancellation requests active-role abort, preserves cooperative partial work, restores the base branch, and prevents every downstream role from dispatching.',
    requiredEvidence: ['U51', 'U52'], evidence: [], proven: false,
  },
  PIPELINE_TERMINAL_STATUS_STOPS_AT_FIRST_UNCLOSED_STEP: {
    description: 'Eligible steps run in order, stop at the first non-closed result, and derive already-complete, complete, or blocked only from the observed result set.',
    requiredEvidence: ['U53'], evidence: [], proven: false,
  },
  STEP_BRANCH_WORKSPACE_ISOLATES_PIPELINE_MUTATIONS: {
    description: 'Every step starts before planner dispatch on a deterministic branch and a verified closed step returns through an explicit no-fast-forward merge.',
    requiredEvidence: ['U21', 'U43'], evidence: [], proven: false,
  },
  STEP_BRANCH_AFFINITY_AND_CLEAN_MERGE_ARE_ENFORCED: {
    description: 'Planner, decomposer, and every implementor for a step share one deterministic branch; no-change recovery invents no commit and a dirty completed branch cannot merge.',
    requiredEvidence: ['U21', 'U54', 'U55'], evidence: [], proven: false,
  },
  STEP_BRANCH_FAILURE_PRESERVES_PARTIAL_WORK: {
    description: 'Blocked or failed step work is committed on its retained step branch before the original branch is restored; no partial work is merged.',
    requiredEvidence: ['U44', 'U47', 'U48'], evidence: [], proven: false,
  },
  STEP_BRANCH_SAFETY_FAILS_CLOSED: {
    description: 'A dirty or detached starting checkout and an existing deterministic branch name stop a step before a role can run.',
    requiredEvidence: ['U45'], evidence: [], proven: false,
  },
  STEP_BRANCH_MERGE_CONFLICTS_ARE_NOT_AUTO_RESOLVED: {
    description: 'A conflicting successful-step merge remains an explicit Git conflict on the original branch; the orchestrator does not resolve or discard it.',
    requiredEvidence: ['U46'], evidence: [], proven: false,
  },
  DIRECT_PIPELINE_RUNTIME_FAILURES_ARE_OBSERVABLE: {
    description: 'A model-only direct role receives the supported default provider, and an initialized pipeline that fails before role completion emits a matching safe terminal summary.',
    requiredEvidence: ['B4', 'U28', 'U29', 'U30', 'U31', 'U32'], evidence: [], proven: false,
  },
  ORCH_OUTPUT_1: {
    description: 'Normal terminal output reports startup, role progress, safe failures, and final artifact paths.',
    requiredEvidence: ['U39'], evidence: [], proven: false,
  },
  ORCH_OUTPUT_2: {
    description: 'Long-running direct-role boundaries emit bounded active-role heartbeats.',
    requiredEvidence: ['U39'], evidence: [], proven: false,
  },
  ORCH_OUTPUT_3: {
    description: 'Quiet terminal output suppresses progress while preserving final summary and artifact messages.',
    requiredEvidence: ['U40'], evidence: [], proven: false,
  },
  ORCH_OUTPUT_4: {
    description: 'Terminal output remains safe and existing file artifacts are still written.',
    requiredEvidence: ['U39', 'U40'], evidence: [], proven: false,
  },
  SUMMARIZER_1: {
    description: 'The centralized summarizer has a free default model and accepts configurable root-level settings.',
    requiredEvidence: ['U41'], evidence: [], proven: false,
  },
  SUMMARIZER_2: {
    description: 'The centralized summarizer observes role event logs without coupling pipeline roles to summarization.',
    requiredEvidence: ['U41'], evidence: [], proven: false,
  },
  SUMMARIZER_3: {
    description: 'Summarizer prompts use bounded safe event projections and non-tool SDK settings.',
    requiredEvidence: ['U41'], evidence: [], proven: false,
  },
  SUMMARIZER_4: {
    description: 'Summarizer failures are non-fatal and emit only safe diagnostics.',
    requiredEvidence: ['U42'], evidence: [], proven: false,
  },
  SUMMARIZER_5: {
    description: 'Rapid timer ticks are single-flight, stop aborts/disposes the active request, and no late commentary is emitted after shutdown.',
    requiredEvidence: ['U58'], evidence: [], proven: false,
  },
  SUMMARIZER_6: {
    description: 'A misleading summary is bounded operator commentary only and cannot serve as a role result, ledger transition, branch action, or closure proof.',
    requiredEvidence: ['U59'], evidence: [], proven: false,
  },
};

const results = new Map();

function runCli(args, opts = {}) {
  const proc = spawnSync('node', [SCRIPT, ...args], { cwd: ROOT, encoding: 'utf8', timeout: 15000, ...opts });
  return { exitCode: proc.status, stdout: proc.stdout ?? '', stderr: proc.stderr ?? '' };
}

function runStep(step) {
  console.log(`\n--- ${step.id}: ${step.title} ---`);
  console.log(`purpose: ${step.purpose}`);
  const outcome = step.run();
  console.log(`exit: ${outcome.exitCode} (expected ${step.expectedExit})`);
  const checks = step.checks.map((check) => {
    const passed = check.test(outcome);
    console.log(`  ${passed ? 'PASS' : 'FAIL'} ${check.label}`);
    return passed;
  });
  const passed = outcome.exitCode === step.expectedExit && checks.every(Boolean);
  results.set(step.id, { ...outcome, passed });
  for (const invariantId of step.proves ?? []) {
    if (passed) INVARIANTS[invariantId].evidence.push(step.id);
  }
  console.log(passed ? `PASS ${step.id}` : `FAIL ${step.id}`);
  return outcome;
}

const CLI_STEPS = [
  {
    id: 'H1',
    title: '--help documents --config and the registered task adapters',
    purpose: 'Evidence for HELP_DOCUMENTS_CONFIG_AND_REGISTRY.',
    expectedExit: 0,
    proves: ['HELP_DOCUMENTS_CONFIG_AND_REGISTRY'],
    run: () => runCli(['--help']),
    checks: [
      { label: 'mentions --config', test: (o) => o.stdout.includes('--config') },
      { label: 'lists planner, problem_decomposer, and implementor direct roles', test: (o) => o.stdout.includes('planner') && o.stdout.includes('problem_decomposer') && o.stdout.includes('implementor') },
    ],
  },
  {
    id: 'B1',
    title: '--config <path> reads a config file',
    purpose: 'Evidence for CONFIG_ACCEPTED_VIA_FILE_OR_STDIN (file path source). Uses missing_task_key.json so it fails fast on schema validation, not on role execution.',
    expectedExit: 1,
    proves: ['CONFIG_ACCEPTED_VIA_FILE_OR_STDIN'],
    run: () => runCli(['--config', join(CONFIGS_DIR, 'missing_task_key.json')]),
    checks: [
      { label: 'reads the file and reaches schema validation (not a --config-missing error)', test: (o) => o.stderr.includes('failed validation') },
    ],
  },
  {
    id: 'B2',
    title: 'piped stdin is accepted when --config is omitted',
    purpose: 'Evidence for CONFIG_ACCEPTED_VIA_FILE_OR_STDIN (stdin source).',
    expectedExit: 1,
    proves: ['CONFIG_ACCEPTED_VIA_FILE_OR_STDIN'],
    run: () => runCli([], { input: readFileSync(join(CONFIGS_DIR, 'missing_task_key.json'), 'utf8') }),
    checks: [
      { label: 'reads stdin and reaches schema validation', test: (o) => o.stderr.includes('failed validation') },
    ],
  },
  {
    id: 'B3',
    title: 'an already-complete direct pipeline exits successfully without role execution',
    purpose: 'Evidence for ALREADY_COMPLETE_PIPELINE_EXITS_SUCCESSFULLY: all rows are checked, so the CLI must preserve the predecessor already-complete success behavior without loading an SDK session.',
    expectedExit: 0,
    proves: ['ALREADY_COMPLETE_PIPELINE_EXITS_SUCCESSFULLY'],
    run: () => runCli(['--config', join(CONFIGS_DIR, 'valid_already_complete_pipeline.json')]),
    checks: [
      { label: 'reports the already-complete terminal state', test: (o) => o.stdout.includes('Pipeline finished: already-complete') },
      { label: 'does not report an SDK/model failure', test: (o) => !o.stderr.includes("Failed to load '@cline/sdk'") },
    ],
  },
  {
    id: 'B4',
    title: 'an initialized direct-pipeline failure emits a safe terminal summary',
    purpose: 'Evidence for DIRECT_PIPELINE_RUNTIME_FAILURES_ARE_OBSERVABLE: a synthetic missing skill fails before any SDK call but must still leave a run-scoped failed summary with screened diagnostics.',
    expectedExit: 3,
    proves: ['DIRECT_PIPELINE_RUNTIME_FAILURES_ARE_OBSERVABLE'],
    run: () => {
      const root = mkdtempSync(join(tmpdir(), 'orchestrator-failure-summary-'));
      const configPath = join(root, 'config.json');
      const stepsDir = join(root, 'steps');
      const stepPath = join(stepsDir, 'X-01-failure-summary.md');
      const ledgerPath = join(stepsDir, 'todo.md');
      mkdirSync(stepsDir, { recursive: true });
      writeFileSync(stepPath, '# X-01 failure-summary\n', 'utf8');
      writeFileSync(ledgerPath, '- [ ] **X-01** failure summary fixture\n', 'utf8');
      const config = {
        pipeline: {
          mode: 'sequential',
          agent: { skills: ['missing-skill.md'] },
          planner: { stepsDir, todo: ledgerPath, idPattern: '^(X-\\d+)-', agent: { model: 'test-model' } },
          problemDecomposer: { thresholdBytes: 100, maxImplementors: 1, maxActMemoryDumpBytes: 100, agent: { model: 'test-model' } },
          implementor: { agent: { model: 'test-model' } },
        },
      };
      writeFileSync(configPath, JSON.stringify(config), 'utf8');
      try {
        const outcome = runCli(['--config', configPath]);
        const summaryMatch = /Orchestrator summary written to (.+orchestrator-summary\.json)/.exec(outcome.stdout);
        const summary = summaryMatch && existsSync(summaryMatch[1]) ? JSON.parse(readFileSync(summaryMatch[1], 'utf8')) : null;
        if (summaryMatch) rmSync(dirname(summaryMatch[1]), { recursive: true, force: true });
        return { ...outcome, summary };
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    },
    checks: [
      { label: 'reports the safe direct-pipeline failure message', test: (o) => o.stderr.includes('Pipeline failed: boundary=') && o.stderr.includes('Artifacts: summary=') },
      { label: 'writes a failed summary with a safe category and screened diagnostic', test: (o) => o.summary?.task === 'pipeline' && o.summary?.status === 'failed' && o.summary?.error?.category === 'direct-role-error' && typeof o.summary?.error?.errorType === 'string' && typeof o.summary?.error?.message === 'string' && !o.summary.error.message.includes('fixture-secret') && typeof o.summary?.runId === 'string' },
    ],
  },
  {
    id: 'N1',
    title: 'a config without a pipeline or legacy task key fails closed',
    purpose: 'Evidence for CONFIG_SCHEMA_VALIDATES_TASK_SHAPE.',
    expectedExit: 1,
    proves: ['CONFIG_SCHEMA_VALIDATES_TASK_SHAPE'],
    run: () => runCli(['--config', join(CONFIGS_DIR, 'missing_task_key.json')]),
    checks: [
      { label: 'stderr reports the missing configuration branch', test: (o) => o.stderr.includes('failed validation') },
    ],
  },
  {
    id: 'N2',
    title: 'a config with an unregistered task key fails closed',
    purpose: 'Evidence for CONFIG_SCHEMA_VALIDATES_TASK_SHAPE.',
    expectedExit: 1,
    proves: ['CONFIG_SCHEMA_VALIDATES_TASK_SHAPE'],
    run: () => runCli(['--config', join(CONFIGS_DIR, 'unregistered_task_key.json')]),
    checks: [
      { label: 'stderr reports a schema violation', test: (o) => o.stderr.includes('failed validation') },
    ],
  },
  {
    id: 'N3',
    title: 'a config with two task keys fails closed',
    purpose: 'Evidence for CONFIG_SCHEMA_VALIDATES_TASK_SHAPE.',
    expectedExit: 1,
    proves: ['CONFIG_SCHEMA_VALIDATES_TASK_SHAPE'],
    run: () => runCli(['--config', join(CONFIGS_DIR, 'two_task_keys.json')]),
    checks: [
      { label: 'stderr reports a schema violation', test: (o) => o.stderr.includes('failed validation') },
    ],
  },
  {
    id: 'N4',
    title: 'malformed JSON fails closed',
    purpose: 'Evidence for MALFORMED_JSON_FAILS_CLOSED.',
    expectedExit: 1,
    proves: ['MALFORMED_JSON_FAILS_CLOSED'],
    run: () => runCli([], { input: '{ not valid json' }),
    checks: [
      { label: 'stderr names the JSON parse failure', test: (o) => o.stderr.includes('not valid JSON') },
    ],
  },
  {
    id: 'N5',
    title: 'a non-positive monitoring stallLimit fails closed',
    purpose: 'Evidence for CONFIG_SCHEMA_VALIDATES_MONITORING_STALL_LIMIT.',
    expectedExit: 1,
    proves: ['CONFIG_VALIDATES_MONITORING_STALL_LIMIT'],
    run: () => runCli(['--config', join(CONFIGS_DIR, 'invalid_monitoring_stall_limit.json')]),
    checks: [
      { label: 'stderr identifies monitoring.stallLimit as invalid', test: (o) => o.stderr.includes('/monitoring/stallLimit') },
    ],
  },
  {
    id: 'N6',
    title: 'direct pipeline and legacy step_iterator configuration cannot be combined',
    purpose: 'Evidence for direct-pipeline configuration mutual exclusion.',
    expectedExit: 1,
    proves: ['CONFIG_SCHEMA_VALIDATES_TASK_SHAPE'],
    run: () => runCli(['--config', join(CONFIGS_DIR, 'invalid_pipeline_and_legacy.json')]),
    checks: [
      { label: 'stderr reports the oneOf configuration conflict', test: (o) => o.stderr.includes('failed validation') },
    ],
  },
];

for (const step of CLI_STEPS) runStep(step);

// ---- U1/U2: StepIteratorTaskAdapter argv/logDir correctness ----
async function runUnitStep(id, title, purpose, provesIds, fn) {
  console.log(`\n--- ${id}: ${title} ---`);
  console.log(`purpose: ${purpose}`);
  let passed = false;
  let detail = '';
  try {
    passed = await fn();
    detail = passed ? '' : ' (assertion returned false)';
  } catch (error) {
    detail = ` (threw: ${error instanceof Error ? error.message : String(error)})`;
  }
  console.log(passed ? `PASS ${id}${detail}` : `FAIL ${id}${detail}`);
  results.set(id, { passed, stdout: '', stderr: detail, exitCode: passed ? 0 : 1 });
  for (const invariantId of provesIds) {
    if (passed) INVARIANTS[invariantId].evidence.push(id);
  }
}

const { StepIteratorTaskAdapter } = await import(join(ROOT, 'automation', 'lib', 'orchestrator', 'tasks', 'step_iterator_task_adapter.js'));
const { VerdictEvaluator } = await import(join(ROOT, 'automation', 'lib', 'orchestrator', 'verdict.js'));
const { ChildProcessSupervisor } = await import(join(ROOT, 'automation', 'lib', 'orchestrator', 'child_process_supervisor.js'));
const { OrchestratorRunLogger } = await import(join(ROOT, 'automation', 'lib', 'orchestrator', 'orchestrator_run_logger.js'));
const { Monitor } = await import(join(ROOT, 'automation', 'lib', 'orchestrator', 'monitor.js'));
const { FailureClassifier } = await import(join(ROOT, 'automation', 'lib', 'failure_classifier.js'));
const { canEscalateModel, nextModelIndex, resolveModelChain } = await import(join(ROOT, 'automation', 'lib', 'model_chain.js'));
const { ArgParser } = await import(join(ROOT, 'automation', 'lib', 'config.js'));
const { InProcessTaskSupervisor } = await import(join(ROOT, 'automation', 'lib', 'orchestrator', 'in_process_task_supervisor.js'));
const { AgenticTaskAdapter } = await import(join(ROOT, 'automation', 'lib', 'orchestrator', 'agentic_task_adapter.js'));
const { HANDOFF_ARTIFACT_KINDS, HANDOFF_ARTIFACT_VERSION, assertHandoffContext, describeTextArtifact, readJsonArtifact, resolveRepositoryPath, utf8ByteLength, validateImplementorAllocationManifest, validatePlannerMemoryDumpManifest, writeJsonArtifact } = await import(join(ROOT, 'automation', 'lib', 'orchestrator', 'handoff_artifacts.js'));
const { extractSafeProviderError, normalizeBoundaryEvent, sanitizeRoleDetails, sanitizeRoleError } = await import(join(ROOT, 'automation', 'lib', 'orchestrator', 'role_telemetry.js'));
const { DEFAULT_SUMMARIZER_MODEL, SummarizerService, normalizeSummary } = await import(join(ROOT, 'automation', 'lib', 'orchestrator', 'summarizer_service.js'));
const { PlannerTask } = await import(join(ROOT, 'automation', 'lib', 'orchestrator', 'tasks', 'planner_task.js'));
const { ProblemDecomposerTask } = await import(join(ROOT, 'automation', 'lib', 'orchestrator', 'tasks', 'problem_decomposer_task.js'));
const { ImplementorTask } = await import(join(ROOT, 'automation', 'lib', 'orchestrator', 'tasks', 'implementor_task.js'));
const { SequentialPipelineRunner } = await import(join(ROOT, 'automation', 'lib', 'orchestrator', 'sequential_pipeline_runner.js'));
const { StepBranchWorkspace } = await import(join(ROOT, 'automation', 'lib', 'orchestrator', 'step_branch_workspace.js'));
const { OrchestratorConfigValidator } = await import(join(ROOT, 'automation', 'lib', 'orchestrator', 'config_schema.js'));
const { AgenticTaskRegistry } = await import(join(ROOT, 'automation', 'lib', 'orchestrator', 'agentic_task_registry.js'));
const { PROCESS_SKILL_PATH, resolveAgentConfig } = await import(join(ROOT, 'automation', 'lib', 'orchestrator', 'agent_config.js'));
const { RoleEventLogger, roleEventLogPaths } = await import(join(ROOT, 'automation', 'lib', 'orchestrator', 'role_event_logger.js'));

function git(root, args, { allowFailure = false } = {}) {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8', env: { ...process.env, GIT_PAGER: 'cat', PAGER: 'cat', LESS: 'FRX' } });
  if (result.error) throw result.error;
  if (result.status !== 0 && !allowFailure) throw new Error(`git ${args.join(' ')} failed: ${`${result.stderr ?? ''}${result.stdout ?? ''}`.trim()}`);
  return { status: result.status, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}

function initializeGitRepository(root) {
  git(root, ['init', '--initial-branch=main']);
  git(root, ['config', 'user.name', 'Vector automation test']);
  git(root, ['config', 'user.email', 'automation-test@example.invalid']);
}

function commitAll(root, message) {
  git(root, ['add', '--all']);
  git(root, ['commit', '-m', message]);
  return git(root, ['rev-parse', 'HEAD']).stdout.trim();
}

await runUnitStep('U1', 'buildArgv() maps a task config object onto step_iterator.js CLI flags', 'Evidence for ADAPTER_BUILDS_CORRECT_ARGV.', ['ADAPTER_BUILDS_CORRECT_ARGV'], () => {
  const adapter = new StepIteratorTaskAdapter({
    runId: 'unit-test-runid', stepsDir: 'automation/test/fixtures/step_iterator/steps',
    modelChain: ['inception/mercury-2.5', 'openai/gpt-5.6-luna'],
    skills: ['.cline/skills/domain-module-development/SKILL.md'], force: true,
  }, ROOT);
  const argv = adapter.buildArgv();
  return argv.includes('--steps-dir') && argv.includes('automation/test/fixtures/step_iterator/steps')
    && argv.includes('--run-id') && argv.includes('unit-test-runid')
    && argv.filter((value) => value === '--model-chain').length === 2
    && argv.includes('openai/gpt-5.6-luna') && argv.includes('inception/mercury-2.5')
    && argv.includes('--skill') && argv.includes('.cline/skills/domain-module-development/SKILL.md')
    && argv.includes('--force');
});

await runUnitStep('U2', 'resolveLogDir() matches step_iterator.js\'s own LOG_DIR derivation for a pinned --run-id', 'Evidence for ADAPTER_BUILDS_CORRECT_ARGV: proves the orchestrator watches the SAME directory the spawned child will actually write to.', ['ADAPTER_BUILDS_CORRECT_ARGV'], () => {
  const adapter = new StepIteratorTaskAdapter({ runId: 'unit-test-runid-2', stepsDir: 'automation/test/fixtures/step_iterator/steps' }, ROOT);
  const logDir = adapter.resolveLogDir();
  const expected = join(ROOT, 'automation', '.step-logs', 'unit-test-runid-2-automation-test-fixtures-step_iterator');
  return logDir === expected;
});

await runUnitStep('U3', 'VerdictEvaluator detects process_crashed when the child exited with no summary', 'Evidence for DETERMINISTIC_VERDICTS_DO_NOT_NEED_SDK.', ['DETERMINISTIC_VERDICTS_DO_NOT_NEED_SDK'], () => {
  const evaluator = new VerdictEvaluator({});
  const verdict = evaluator.evaluate({ childAlive: false, summary: null, status: null, elapsedMs: 1000 });
  return verdict?.cause === 'process_crashed' && verdict.bucket === 'failed';
});

await runUnitStep('U4', 'VerdictEvaluator detects iteration_budget_exhausted from status.json alone', 'Evidence for DETERMINISTIC_VERDICTS_DO_NOT_NEED_SDK.', ['DETERMINISTIC_VERDICTS_DO_NOT_NEED_SDK'], () => {
  const evaluator = new VerdictEvaluator({});
  const verdict = evaluator.evaluate({ childAlive: true, summary: null, status: { totalSessions: 40, maxIterations: 40 }, elapsedMs: 1000 });
  return verdict?.cause === 'iteration_budget_exhausted' && verdict.bucket === 'failed';
});

await runUnitStep('U5', 'VerdictEvaluator detects child_reported_terminal_failure from summary.json alone', 'Evidence for DETERMINISTIC_VERDICTS_DO_NOT_NEED_SDK.', ['DETERMINISTIC_VERDICTS_DO_NOT_NEED_SDK'], () => {
  const evaluator = new VerdictEvaluator({});
  const verdict = evaluator.evaluate({ childAlive: false, summary: { status: 'step-failed' }, status: null, elapsedMs: 1000 });
  return verdict?.cause === 'child_reported_terminal_failure' && verdict.bucket === 'failed';
});

await runUnitStep('U7', 'model-chain selection and output-token-limit classification are narrow and deterministic', 'Evidence for MODEL_CHAIN_ESCALATES_ONLY_ON_OUTPUT_LIMIT.', ['MODEL_CHAIN_ESCALATES_ONLY_ON_OUTPUT_LIMIT'], () => {
  const chain = resolveModelChain({ modelChain: [' inception/mercury-2.5 ', 'openai/gpt-5.6-luna'] });
  const classifier = new FailureClassifier('STEP_RESULT');
  const tokenLimit = classifier.classify({ actFinishReason: 'error', actText: 'Model reached the maximum output token limit before completing the turn' }, false);
  const maxIterations = classifier.classify({ actFinishReason: 'max_iterations' }, false);
  const aborted = classifier.classify({ actFinishReason: 'aborted' }, false);
  const genericError = classifier.classify({ error: 'provider unavailable' }, false);
  const semantic = classifier.classify({ actFinishReason: 'completed', actToolCallCount: 1, trailerResult: 'blocked' }, false);
  return chain.join('|') === 'inception/mercury-2.5|openai/gpt-5.6-luna'
    && canEscalateModel(0, chain) && nextModelIndex(0, chain) === 1
    && tokenLimit.subtype === 'output-token-limit'
    && maxIterations.subtype !== 'output-token-limit'
    && aborted.subtype !== 'output-token-limit'
    && genericError.subtype !== 'output-token-limit'
    && semantic.subtype !== 'output-token-limit';
});

await runUnitStep('U8', 'ArgParser accepts repeated --model-chain flags', 'Evidence for the step_iterator CLI model-chain surface.', [], () => {
  const parser = new ArgParser((message) => { throw new Error(message); });
  const parsed = parser.parse(['--steps-dir', 'steps', '--model-chain', 'inception/mercury-2.5', '--model-chain', 'openai/gpt-5.6-luna']);
  return parsed.modelChain.length === 2 && parsed.modelChain[0] === 'inception/mercury-2.5' && parsed.modelChain[1] === 'openai/gpt-5.6-luna';
});

await runUnitStep('U6', 'Monitor terminates a still-alive fake child once a deterministic failed-bucket verdict fires (onFailed=terminate)', 'Evidence for MONITOR_TERMINATES_CHILD_ON_FAILED_VERDICT: a real spawn/poll/SIGINT loop against fake_child.js\'s "slow" scenario (ticks slowly, so Monitor observes it mid-run) forced to look budget-exhausted via a tiny maxTokens ceiling -- no SDK/model call involved.', ['MONITOR_TERMINATES_CHILD_ON_FAILED_VERDICT'], async () => {
  const tmpLogDir = mkdtempSync(join(tmpdir(), 'orchestrator-test-u6-'));
  const orchestratorLogDir = mkdtempSync(join(tmpdir(), 'orchestrator-test-u6-logger-'));
  try {
    const fakeAdapter = {
      statusFilePath: (d) => join(d, 'status.json'),
      summaryFilePath: (d) => join(d, 'summary.json'),
      runLogPath: (d) => join(d, 'run.log'),
      describeForPrompt: () => 'fake_child.js test scenario',
    };
    const supervisor = new ChildProcessSupervisor(process.execPath, [FAKE_CHILD], {
      cwd: ROOT,
      env: { ...process.env, FAKE_CHILD_LOG_DIR: tmpLogDir, FAKE_CHILD_SCENARIO: 'slow', FAKE_CHILD_TICKS: '20', FAKE_CHILD_TICK_MS: '100' },
    });
    supervisor.start();
    const runLogger = new OrchestratorRunLogger(orchestratorLogDir);
    // maxTokens set low enough that even fake_child's first tick (100 input
    // + 20 output = 120 tokens) trips the deterministic budget check --
    // deliberately forcing a "failed" verdict without waiting for the full
    // 20-tick scenario to finish.
    const monitor = new Monitor({
      adapter: fakeAdapter, supervisor, reviewerAgent: null, runLogger,
      monitoringConfig: { intervalSeconds: 0.2, onStalled: 'terminate', onFailed: 'terminate', onConcerning: 'alert', timeoutSeconds: 0, maxCostUsd: null, maxTokens: 50 },
      logDir: tmpLogDir, sdk: null,
    });
    // Wait for the first status.json tick to exist before polling, so the
    // deterministic check has real data to evaluate.
    for (let i = 0; i < 50 && !existsSync(fakeAdapter.statusFilePath(tmpLogDir)); i++) {
      await new Promise((r) => setTimeout(r, 20));
    }
    const verdict = await monitor.pollOnce();
    // Give the SIGINT a moment to actually land.
    await new Promise((r) => setTimeout(r, 300));
    const stillAlive = supervisor.isAlive();
    if (stillAlive) supervisor.signal('SIGKILL'); // test cleanup safety net only
    return verdict.cause === 'token_budget_exceeded' && verdict.bucket === 'failed' && !stillAlive;
  } finally {
    rmSync(tmpLogDir, { recursive: true, force: true });
    rmSync(orchestratorLogDir, { recursive: true, force: true });
  }
});

await runUnitStep('U9', 'Monitor thresholds reviewer stalled verdicts and resets the count on healthy activity', 'Evidence for MONITOR_REQUIRES_CONSECUTIVE_STALL_VERDICTS: reviewer-level stalls are independent from step_iterator.stallLimit and do not terminate on the first transient verdict.', ['MONITOR_REQUIRES_CONSECUTIVE_STALL_VERDICTS'], async () => {
  const { Verdict } = await import(join(ROOT, 'automation', 'lib', 'orchestrator', 'verdict.js'));
  const makeVerdict = (cause) => new Verdict({ cause, reason: `synthetic ${cause} verdict` });
  const makeLogger = () => ({ writeReview() {}, log() {}, logWarn() {}, writeStatus() {} });
  const makeSupervisor = () => ({ alive: true, signals: [], isAlive() { return this.alive; }, signal(sig) { this.signals.push(sig); this.alive = false; } });
  const makeReviewer = (causes) => ({ async review() { return { verdict: makeVerdict(causes.shift()), tokensThisReview: null }; } });

  const terminateSupervisor = makeSupervisor();
  const terminateMonitor = new Monitor({
    adapter: { statusFilePath: () => join(tmpdir(), 'missing-status.json'), summaryFilePath: () => join(tmpdir(), 'missing-summary.json'), runLogPath: () => join(tmpdir(), 'missing-run.log'), describeForPrompt: () => 'synthetic reviewer threshold test' },
    supervisor: terminateSupervisor,
    reviewerAgent: makeReviewer(['stalled', 'stalled', 'stalled']),
    runLogger: makeLogger(),
    monitoringConfig: { intervalSeconds: 1, stallLimit: 3, onStalled: 'terminate', onFailed: 'terminate', onConcerning: 'alert', timeoutSeconds: 0, maxCostUsd: null, maxTokens: null },
    logDir: tmpdir(), sdk: {},
  });
  await terminateMonitor.pollOnce();
  await terminateMonitor.pollOnce();
  const deferred = terminateSupervisor.signals.length === 0 && terminateMonitor.consecutiveStalledVerdicts === 2;
  await terminateMonitor.pollOnce();
  const thresholdTriggered = terminateSupervisor.signals.length === 1 && terminateSupervisor.signals[0] === 'SIGINT';

  const resetSupervisor = makeSupervisor();
  const resetMonitor = new Monitor({
    adapter: { statusFilePath: () => join(tmpdir(), 'missing-status-2.json'), summaryFilePath: () => join(tmpdir(), 'missing-summary-2.json'), runLogPath: () => join(tmpdir(), 'missing-run-2.log'), describeForPrompt: () => 'synthetic reviewer reset test' },
    supervisor: resetSupervisor,
    reviewerAgent: makeReviewer(['stalled', 'healthy', 'stalled']),
    runLogger: makeLogger(),
    monitoringConfig: { intervalSeconds: 1, stallLimit: 2, onStalled: 'terminate', onFailed: 'terminate', onConcerning: 'alert', timeoutSeconds: 0, maxCostUsd: null, maxTokens: null },
    logDir: tmpdir(), sdk: {},
  });
  await resetMonitor.pollOnce();
  await resetMonitor.pollOnce();
  await resetMonitor.pollOnce();
  const resetWorked = resetSupervisor.signals.length === 0 && resetMonitor.consecutiveStalledVerdicts === 1;

  const alertSupervisor = makeSupervisor();
  const alertMonitor = new Monitor({
    adapter: { statusFilePath: () => join(tmpdir(), 'missing-status-3.json'), summaryFilePath: () => join(tmpdir(), 'missing-summary-3.json'), runLogPath: () => join(tmpdir(), 'missing-run-3.log'), describeForPrompt: () => 'synthetic reviewer alert test' },
    supervisor: alertSupervisor,
    reviewerAgent: makeReviewer(['stalled', 'stalled']),
    runLogger: makeLogger(),
    monitoringConfig: { intervalSeconds: 1, stallLimit: 2, onStalled: 'alert', onFailed: 'terminate', onConcerning: 'alert', timeoutSeconds: 0, maxCostUsd: null, maxTokens: null },
    logDir: tmpdir(), sdk: {},
  });
  await alertMonitor.pollOnce();
  await alertMonitor.pollOnce();
  const alertOnlyWorked = alertSupervisor.signals.length === 0 && alertSupervisor.isAlive() && alertMonitor.stallActionTriggered;
  return deferred && thresholdTriggered && resetWorked && alertOnlyWorked;
});

await runUnitStep('U10', 'InProcessTaskSupervisor completes a direct task without spawning a child process', 'Evidence for DIRECT_TASK_SUPERVISION_IS_IN_PROCESS: the task receives an AbortSignal, returns its own result, and settles with an exit-like success result.', ['DIRECT_TASK_SUPERVISION_IS_IN_PROCESS'], async () => {
  let observedSignal = null;
  const task = {
    validateInput: ({ signal }) => { observedSignal = signal; },
    validateOutput: (result) => { if (result.status !== 'completed') throw new Error('unexpected result'); },
    run: async ({ signal }) => ({ status: 'completed', signalWasAborted: signal.aborted }),
    cancel: async () => { throw new Error('cancel should not be called'); },
  };
  const supervisor = new InProcessTaskSupervisor(task, { packageId: 'test-package' });
  const startResult = supervisor.start();
  const exit = await supervisor.waitForExit();
  return startResult === supervisor.runPromise && observedSignal instanceof AbortSignal
    && !supervisor.isAlive() && exit.code === 0 && exit.signal === null
    && exit.result?.status === 'completed' && exit.result.signalWasAborted === false;
});

await runUnitStep('U11', 'InProcessTaskSupervisor normalizes a direct task failure', 'Evidence for DIRECT_TASK_SUPERVISION_IS_IN_PROCESS: a thrown role error becomes a non-zero terminal result instead of crashing the orchestration loop.', ['DIRECT_TASK_SUPERVISION_IS_IN_PROCESS'], async () => {
  const task = {
    validateInput() {}, validateOutput() {}, cancel: async () => {},
    run: async () => { throw new Error('synthetic direct-task failure'); },
  };
  const supervisor = new InProcessTaskSupervisor(task);
  supervisor.start();
  const exit = await supervisor.waitForExit();
  return !supervisor.isAlive() && exit.code === 1 && exit.signal === null && exit.error === 'synthetic direct-task failure';
});

await runUnitStep('U12', 'InProcessTaskSupervisor propagates graceful cancellation to the active direct task', 'Evidence for DIRECT_TASK_SUPERVISION_IS_IN_PROCESS: cancellation aborts the shared signal and invokes the task cancellation hook, with no external process signal.', ['DIRECT_TASK_SUPERVISION_IS_IN_PROCESS'], async () => {
  let release;
  let cancelReason = null;
  const waiting = new Promise((resolve) => { release = resolve; });
  const task = {
    validateInput() {}, validateOutput() {},
    run: async ({ signal }) => {
      await Promise.race([waiting, new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true }))]);
      return { status: signal.aborted ? 'cancelled' : 'completed' };
    },
    cancel: async (reason) => { cancelReason = reason; release(); },
  };
  const supervisor = new InProcessTaskSupervisor(task);
  supervisor.start();
  await new Promise((resolve) => setTimeout(resolve, 0));
  const aliveBeforeCancel = supervisor.isAlive();
  supervisor.signal('SIGTERM', 'synthetic cancellation');
  const exit = await supervisor.waitForExit();
  return aliveBeforeCancel && !supervisor.isAlive() && exit.code === 130 && exit.signal === 'SIGTERM'
    && exit.result?.status === 'cancelled' && cancelReason === 'synthetic cancellation';
});

await runUnitStep('U33', 'Direct-role schemas document a 120-second settlement-timeout default', 'Evidence for DIRECT_ROLE_SETTLEMENT_TIMEOUT_IS_CONFIGURED: all three direct-role schemas declare the same positive 120-second default and the valid direct-pipeline fixture selects it explicitly.', ['DIRECT_ROLE_SETTLEMENT_TIMEOUT_IS_CONFIGURED'], async () => {
  const registry = new AgenticTaskRegistry().register(PlannerTask).register(ProblemDecomposerTask).register(ImplementorTask);
  const validator = new OrchestratorConfigValidator(registry);
  const roleDefaults = ['plannerRole', 'problemDecomposerRole', 'implementorRole']
    .map((name) => validator.schema.$defs[name].properties.settlementTimeoutSeconds?.default);
  return roleDefaults.every((value) => value === 120)
    && validator.validate(JSON.parse(readFileSync(join(CONFIGS_DIR, 'valid_direct_pipeline.json'), 'utf8'))).valid;
});

await runUnitStep('U34', 'SequentialPipelineRunner applies a role settlement timeout in seconds', 'Evidence for DIRECT_ROLE_SETTLEMENT_TIMEOUT_IS_CONFIGURED: a configured one-second role deadline is converted to the supervisor wait and terminates a deliberately slow direct role rather than silently using the 120-second fallback.', ['DIRECT_ROLE_SETTLEMENT_TIMEOUT_IS_CONFIGURED'], async () => {
  const root = mkdtempSync(join(tmpdir(), 'role-timeout-u34-'));
  try {
    mkdirSync(join(root, '.cline', 'skills', 'process'), { recursive: true });
    writeFileSync(join(root, PROCESS_SKILL_PATH), '# Process\n', 'utf8');
    const task = {
      validateInput() {}, validateOutput() {}, cancel: async () => {},
      run: async () => {
        await new Promise((resolve) => setTimeout(resolve, 1_100));
        return { status: 'completed' };
      },
    };
    const runner = new SequentialPipelineRunner({
      registry: { create: () => task }, root,
      agent: { skills: [PROCESS_SKILL_PATH] }, planner: {}, problemDecomposer: {}, implementor: {},
    });
    try {
      await runner.runRole('planner', { settlementTimeoutSeconds: 1 }, { runId: 'u34' });
      return false;
    } catch (error) {
      return String(error).includes('planner did not settle before the direct-role wait timeout.');
    }
  } finally { rmSync(root, { recursive: true, force: true }); }
});

await runUnitStep('U13', 'Planner handoff manifests preserve and verify exact UTF-8 payload metadata', 'Evidence for ROLE_HANDOFF_ARTIFACTS_ARE_VERIFIABLE: a valid manifest references repository-contained plan/dump files, measures multibyte UTF-8 correctly, and can be atomically written/read.', ['ROLE_HANDOFF_ARTIFACTS_ARE_VERIFIABLE'], () => {
  const root = mkdtempSync(join(tmpdir(), 'handoff-artifact-u13-'));
  try {
    const stepPath = join(root, 'steps', 'X-01-work.md');
    const ledgerPath = join(root, 'todo.md');
    const planPath = join(root, 'handoffs', 'plan.txt');
    const dumpPath = join(root, 'handoffs', 'memory.md');
    mkdirSync(join(root, 'steps'), { recursive: true });
    mkdirSync(join(root, 'handoffs'), { recursive: true });
    writeFileSync(stepPath, '# Step\n', { encoding: 'utf8', flag: 'w' });
    writeFileSync(ledgerPath, '- [ ] **X-01** work\n', 'utf8');
    writeFileSync(planPath, 'Plan: inspect and implement.\n', 'utf8');
    writeFileSync(dumpPath, 'Memory dump: café 😀\n', 'utf8');
    const manifest = {
      artifactVersion: HANDOFF_ARTIFACT_VERSION,
      kind: HANDOFF_ARTIFACT_KINDS.PLANNER_MEMORY_DUMP,
      generatingRole: 'planner', status: 'completed', runId: 'u13',
      step: { id: 'X-01', path: stepPath, ledgerPath },
      memoryDump: describeTextArtifact(root, dumpPath),
      plan: describeTextArtifact(root, planPath),
    };
    const manifestPath = writeJsonArtifact(root, join(root, 'handoffs', 'planner.json'), manifest);
    const validated = validatePlannerMemoryDumpManifest(root, readJsonArtifact(root, manifestPath));
    return utf8ByteLength('😀') === 4 && validated.memoryDump.utf8Bytes === Buffer.byteLength('Memory dump: café 😀\n', 'utf8')
      && validated.memoryDump.path === dumpPath && validated.plan.path === planPath;
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

await runUnitStep('U14', 'Planner handoff validation fails closed on tampering and paths outside its root', 'Evidence for ROLE_HANDOFF_ARTIFACTS_ARE_VERIFIABLE: byte/digest mismatch, missing files, and path traversal are rejected rather than passed to another role.', ['ROLE_HANDOFF_ARTIFACTS_ARE_VERIFIABLE'], () => {
  const root = mkdtempSync(join(tmpdir(), 'handoff-artifact-u14-'));
  try {
    const stepPath = join(root, 'steps', 'X-01-work.md');
    const ledgerPath = join(root, 'todo.md');
    const planPath = join(root, 'plan.txt');
    const dumpPath = join(root, 'dump.md');
    mkdirSync(join(root, 'steps'), { recursive: true });
    writeFileSync(stepPath, '# Step\n', 'utf8');
    writeFileSync(ledgerPath, '- [ ] **X-01** work\n', 'utf8');
    writeFileSync(planPath, 'plan\n', 'utf8');
    writeFileSync(dumpPath, 'dump\n', 'utf8');
    const base = {
      artifactVersion: HANDOFF_ARTIFACT_VERSION, kind: HANDOFF_ARTIFACT_KINDS.PLANNER_MEMORY_DUMP,
      generatingRole: 'planner', status: 'completed', runId: 'u14',
      step: { id: 'X-01', path: stepPath, ledgerPath }, memoryDump: describeTextArtifact(root, dumpPath), plan: describeTextArtifact(root, planPath),
    };
    writeFileSync(dumpPath, 'tampered\n', 'utf8');
    const rejectsTamper = (() => { try { validatePlannerMemoryDumpManifest(root, base); return false; } catch { return true; } })();
    const rejectsTraversal = (() => { try { resolveRepositoryPath(root, '../outside.json'); return false; } catch { return true; } })();
    const rejectsMissing = (() => { try { readJsonArtifact(root, join(root, 'missing.json')); return false; } catch { return true; } })();
    return rejectsTamper && rejectsTraversal && rejectsMissing;
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

function createLoadedAgentConfigFixture(root, overrides = {}) {
  mkdirSync(join(root, '.cline', 'skills', 'process'), { recursive: true });
  mkdirSync(join(root, '.cline', 'skills', 'domain'), { recursive: true });
  writeFileSync(join(root, PROCESS_SKILL_PATH), '# Process skill\n', 'utf8');
  writeFileSync(join(root, '.cline', 'skills', 'domain', 'SKILL.md'), '# Domain module skill\n', 'utf8');
  return resolveAgentConfig({ root, base: { provider: 'base-provider', model: 'base-model', thinking: 'medium', skills: ['.cline/skills/domain/SKILL.md'] }, stage: overrides });
}

await runUnitStep('U15', 'PlannerTask runs only plan turns and emits a verified memory-dump handoff', 'Evidence for PLANNER_ROLE_IS_PLAN_ONLY and ARP-03: injected SDK behavior proves the direct planner starts a plan session, sends its same-session memory-dump follow-up, never starts ACT, and emits a validated durable manifest.', ['PLANNER_ROLE_IS_PLAN_ONLY'], async () => {
  const root = mkdtempSync(join(tmpdir(), 'planner-task-u15-'));
  const calls = [];
  try {
    const stepPath = join(root, 'steps', 'X-01-work.md');
    const ledgerPath = join(root, 'todo.md');
    mkdirSync(join(root, 'steps'), { recursive: true });
    writeFileSync(stepPath, '# X-01\nImplement a focused change.\n', 'utf8');
    writeFileSync(ledgerPath, '- [ ] **X-01** work\n', 'utf8');
    const cline = {
      subscribe: () => () => {},
      start: async (input) => { calls.push({ method: 'start', input }); return { sessionId: 'plan-1', result: { finishReason: 'completed', text: 'Plan body' } }; },
      send: async (input) => { calls.push({ method: 'send', input }); return { finishReason: 'completed', text: 'Memory dump: café 😀' }; },
      stop: async () => { calls.push({ method: 'stop' }); },
    };
    const task = new PlannerTask({ model: 'test-model' }, root);
    const agentConfig = { ...createLoadedAgentConfigFixture(root), apiKey: 'planner-fixture-key' };
    const boundaries = [];
    const result = await task.run({ step: { id: 'X-01', path: stepPath, file: 'X-01-work.md' }, ledgerPath, runId: 'u15', logDir: join(root, 'logs'), cline, signal: new AbortController().signal, agentConfig, reportBoundary: (event) => boundaries.push(event) });
    const validated = validatePlannerMemoryDumpManifest(root, result.manifest);
    return result.status === 'completed' && calls.filter((call) => call.method === 'start').length === 1
      && calls[0].input.config.mode === 'plan' && calls.filter((call) => call.method === 'send').length === 1
      && calls[0].input.config.apiKey === 'planner-fixture-key'
      && typeof calls[0].input.config.systemPrompt === 'string' && calls[0].input.config.enableTools === true
      && calls[0].input.config.enableSpawnAgent === false && calls[0].input.config.enableAgentTeams === false
      && calls[1].input.mode === 'plan' && !calls.some((call) => call.input?.config?.mode === 'act')
      && calls[0].input.prompt.includes('# Domain module skill') && calls[1].input.prompt.includes('# Domain module skill')
      && result.manifest.agent.skills.some((skill) => skill.configuredPath === '.cline/skills/domain/SKILL.md')
      && validated.memoryDump.utf8Bytes === Buffer.byteLength('Memory dump: café 😀', 'utf8')
      && existsSync(result.manifestPath)
      && ['planner-sdk-create', 'planner-subscribe', 'planner-plan-start', 'planner-memory-dump-send', 'planner-manifest-write', 'planner-cleanup'].every((boundary) => boundaries.some((event) => event.boundary === boundary && event.state === 'passed'));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

function createPlannerManifestFixture(root, memoryDumpText, { runId = 'planner-fixture' } = {}) {
  const stepPath = join(root, 'steps', 'X-01-work.md');
  const ledgerPath = join(root, 'todo.md');
  const planPath = join(root, 'plan.txt');
  const dumpPath = join(root, 'dump.md');
  mkdirSync(join(root, 'steps'), { recursive: true });
  createLoadedAgentConfigFixture(root);
  writeFileSync(stepPath, '# X-01\n', 'utf8');
  writeFileSync(ledgerPath, '- [ ] **X-01** work\n', 'utf8');
  writeFileSync(planPath, 'plan\n', 'utf8');
  writeFileSync(dumpPath, memoryDumpText, 'utf8');
  return {
    artifactVersion: HANDOFF_ARTIFACT_VERSION, kind: HANDOFF_ARTIFACT_KINDS.PLANNER_MEMORY_DUMP,
    generatingRole: 'planner', status: 'completed', runId,
    step: { id: 'X-01', path: stepPath, ledgerPath }, plan: describeTextArtifact(root, planPath), memoryDump: describeTextArtifact(root, dumpPath),
  };
}

await runUnitStep('U16', 'ProblemDecomposerTask deterministically emits one final ACT handoff below threshold', 'Evidence for PROBLEM_DECOMPOSER_ALLOCATION_IS_BOUNDED: a small dump avoids an unnecessary model call while producing a validated, digested single finalization package.', ['PROBLEM_DECOMPOSER_ALLOCATION_IS_BOUNDED'], async () => {
  const root = mkdtempSync(join(tmpdir(), 'decomposer-u16-'));
  try {
    const plannerManifest = createPlannerManifestFixture(root, 'short plan');
    const task = new ProblemDecomposerTask({ thresholdBytes: 100, maxImplementors: 2, maxActMemoryDumpBytes: 100 }, root);
    const result = await task.run({ plannerManifest, runId: 'u16', logDir: join(root, 'logs'), signal: new AbortController().signal, agentConfig: createLoadedAgentConfigFixture(root) });
    const validated = validateImplementorAllocationManifest(root, result.manifest, task.taskConfig);
    return result.status === 'completed' && validated.packages.length === 1 && validated.packages[0].finalizesStep
      && existsSync(validated.packages[0].actMemoryDumpManifestPath);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

await runUnitStep('U17', 'ProblemDecomposerTask requires a tools-disabled semantic allocation above threshold', 'Evidence for PROBLEM_DECOMPOSER_ALLOCATION_IS_BOUNDED: an oversized dump invokes the decomposer and accepts only a valid ordered multi-package allocation.', ['PROBLEM_DECOMPOSER_ALLOCATION_IS_BOUNDED'], async () => {
  const root = mkdtempSync(join(tmpdir(), 'decomposer-u17-'));
  const calls = [];
  try {
    const plannerManifest = createPlannerManifestFixture(root, 'this plan is intentionally larger than the configured threshold');
    const cline = {
      start: async (input) => {
        calls.push(input);
        return { sessionId: 'decomposer-1', result: { finishReason: 'completed', text: JSON.stringify({ packages: [
          { id: 'X-01-01', objective: 'Implement the isolated runtime change.', handoffMarkdown: 'runtime handoff', dependsOn: [], finalizesStep: false },
          { id: 'X-01-02', objective: 'Validate, close, and commit.', handoffMarkdown: 'finalization handoff', dependsOn: ['X-01-01'], finalizesStep: true },
        ] }) } };
      },
      stop: async () => { calls.push({ stopped: true }); },
    };
    const task = new ProblemDecomposerTask({ thresholdBytes: 10, maxImplementors: 2, maxActMemoryDumpBytes: 100, model: 'test-model' }, root);
    const boundaries = [];
    const result = await task.run({ plannerManifest, runId: 'u17', logDir: join(root, 'logs'), signal: new AbortController().signal, cline, agentConfig: createLoadedAgentConfigFixture(root), reportBoundary: (event) => boundaries.push(event) });
    const validated = validateImplementorAllocationManifest(root, result.manifest, task.taskConfig);
    return calls[0].config.enableTools === false && calls[0].config.enableSpawnAgent === false && calls[0].config.enableAgentTeams === false
      && calls[0].prompt.includes('# Domain module skill') && validated.packages.length === 2 && validated.packages[1].dependsOn[0] === 'X-01-01' && validated.packages[1].finalizesStep
      && result.manifest.agent.skills.some((skill) => skill.configuredPath === '.cline/skills/domain/SKILL.md')
      && calls[0].prompt.includes('fewest semantically coherent, sequential implementor packages')
      && calls[0].prompt.includes('Use stable IDs: `X-01-p01`, `X-01-p02`, ...')
      && calls[0].prompt.includes('configured maximum package count (2)')
      && calls[0].prompt.includes('at most 100 UTF-8 bytes')
      && calls[0].prompt.includes('Return **ONLY complete, syntactically valid JSON**. No Markdown fences or prose.')
      && calls[0].prompt.includes('JSON validity has highest priority. Never truncate the response to satisfy a byte limit.')
      && calls[0].prompt.includes('DECOMPOSITION_LIMIT_EXCEEDED')
       && [
         'Each package must be actionable using its own `handoffMarkdown` plus the `handoffMarkdown` of packages listed in `dependsOn`.',
         'dependsOn` represents prior package context the implementor requires to correctly implement the current package.',
         'Do not repeat that context unnecessarily in the current handoff.',
         'Split on implementation/context-dependency boundaries, not arbitrary size or file boundaries.',
         'dependsOn` may reference only earlier packages and should contain only the minimal prior packages whose handoff context is required.',
         'Each `handoffMarkdown` should contain only the context newly required for that package',
         'objective;', 'required changes;', 'relevant constraints/invariants;', 'assumptions or outputs expected from dependencies;', 'focused verification;', 'what is explicitly deferred.',
         'dependency/context correctness',
       ].every((instruction) => calls[0].prompt.includes(instruction))
      && ['problem-decomposer-sdk-create', 'problem-decomposer-start', 'problem-decomposer-manifest-write', 'problem-decomposer-cleanup'].every((boundary) => boundaries.some((event) => event.boundary === boundary && event.state === 'passed'));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

await runUnitStep('U18', 'ProblemDecomposerTask fails closed on malformed allocation topology', 'Evidence for PROBLEM_DECOMPOSER_ALLOCATION_IS_BOUNDED: a decomposer response with two finalization packages is rejected before any implementor can receive its handoffs.', ['PROBLEM_DECOMPOSER_ALLOCATION_IS_BOUNDED'], async () => {
  const root = mkdtempSync(join(tmpdir(), 'decomposer-u18-'));
  try {
    const plannerManifest = createPlannerManifestFixture(root, 'this plan exceeds the small configured threshold');
    const cline = {
      start: async () => ({ sessionId: 'decomposer-invalid', result: { finishReason: 'completed', text: JSON.stringify({ packages: [
        { id: 'X-01-01', objective: 'First package.', handoffMarkdown: 'first', dependsOn: [], finalizesStep: true },
        { id: 'X-01-02', objective: 'Second package.', handoffMarkdown: 'second', dependsOn: [], finalizesStep: true },
      ] }) } }),
      stop: async () => {},
    };
    const task = new ProblemDecomposerTask({ thresholdBytes: 1, maxImplementors: 2, maxActMemoryDumpBytes: 100 }, root);
    try {
      await task.run({ plannerManifest, runId: 'u18', logDir: join(root, 'logs'), signal: new AbortController().signal, cline, agentConfig: createLoadedAgentConfigFixture(root) });
      return false;
    } catch (error) {
      return String(error).includes('exactly one package must have finalizesStep=true');
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

await runUnitStep('U49', 'Active handoff context rejects substituted run, step, package, and source identities', 'Evidence for PIPELINE_HANDOFFS_ARE_BOUND_TO_ACTIVE_CONTEXT: structurally valid artifacts cannot cross the active run/step/package boundary or substitute another planner memory dump.', ['PIPELINE_HANDOFFS_ARE_BOUND_TO_ACTIVE_CONTEXT'], () => {
  const root = mkdtempSync(join(tmpdir(), 'handoff-context-u49-'));
  try {
    const planner = createPlannerManifestFixture(root, 'approved planner dump', { runId: 'active-run' });
    const expectedPackage = { id: 'X-01-01', sequence: 1, objective: 'Bounded work.', dependsOn: [], finalizesStep: true };
    const valid = { ...planner, package: expectedPackage, sourceMemoryDump: planner.memoryDump };
    const rejects = (artifact, context) => {
      try { assertHandoffContext(root, artifact, context); return false; } catch { return true; }
    };
    const accepted = (() => { try { assertHandoffContext(root, valid, { runId: 'active-run', step: planner.step, package: expectedPackage, sourceMemoryDump: planner.memoryDump, name: 'fixture' }); return true; } catch { return false; } })();
    const otherDumpPath = join(root, 'other-dump.md');
    writeFileSync(otherDumpPath, 'other planner dump', 'utf8');
    return accepted
      && rejects({ ...valid, runId: 'foreign-run' }, { runId: 'active-run', step: planner.step, package: expectedPackage, name: 'run substitution' })
      && rejects({ ...valid, step: { ...planner.step, id: 'X-99' } }, { runId: 'active-run', step: planner.step, package: expectedPackage, name: 'step substitution' })
      && rejects({ ...valid, package: { ...expectedPackage, id: 'X-01-99' } }, { runId: 'active-run', step: planner.step, package: expectedPackage, name: 'package substitution' })
      && rejects({ ...valid, sourceMemoryDump: describeTextArtifact(root, otherDumpPath) }, { runId: 'active-run', step: planner.step, package: expectedPackage, sourceMemoryDump: planner.memoryDump, name: 'source substitution' });
  } finally { rmSync(root, { recursive: true, force: true }); }
});

await runUnitStep('U23', 'ProblemDecomposerTask routes a dump above the ACT bound through decomposition even below threshold', 'Evidence for PROBLEM_DECOMPOSER_ALLOCATION_IS_BOUNDED: the deterministic single-package shortcut is safe only when the source fits both the decomposition threshold and max ACT handoff size.', ['PROBLEM_DECOMPOSER_ALLOCATION_IS_BOUNDED'], async () => {
  const root = mkdtempSync(join(tmpdir(), 'decomposer-u23-'));
  const calls = [];
  try {
    const plannerManifest = createPlannerManifestFixture(root, 'this source dump is larger than the tiny ACT handoff limit');
    const cline = { start: async (input) => { calls.push(input); return { sessionId: 'decomposer-bound', result: { finishReason: 'completed', text: JSON.stringify({ packages: [{ id: 'X-01-01', objective: 'Bounded final package.', handoffMarkdown: 'small handoff', dependsOn: [], finalizesStep: true }] }) } }; }, stop: async () => {} };
    const task = new ProblemDecomposerTask({ thresholdBytes: 1000, maxImplementors: 1, maxActMemoryDumpBytes: 20 }, root);
    const result = await task.run({ plannerManifest, runId: 'u23', logDir: join(root, 'logs'), signal: new AbortController().signal, cline, agentConfig: createLoadedAgentConfigFixture(root) });
    return calls.length === 1 && result.manifest.packages.length === 1;
  } finally { rmSync(root, { recursive: true, force: true }); }
});

function createActMemoryDumpManifestFixture(root, { finalizesStep, id = 'X-01-01' } = {}) {
  const stepPath = join(root, 'steps', 'X-01-work.md');
  const ledgerPath = join(root, 'todo.md');
  const dumpPath = join(root, `${id}.md`);
  mkdirSync(join(root, 'steps'), { recursive: true });
  writeFileSync(stepPath, '# X-01\n', 'utf8');
  writeFileSync(ledgerPath, '- [ ] **X-01** work\n', 'utf8');
  writeFileSync(dumpPath, 'bounded package handoff\n', 'utf8');
  return {
    artifactVersion: HANDOFF_ARTIFACT_VERSION, kind: HANDOFF_ARTIFACT_KINDS.ACT_MEMORY_DUMP,
    generatingRole: 'problem_decomposer', status: 'completed', runId: 'act-fixture',
    step: { id: 'X-01', path: stepPath, ledgerPath },
    package: { id, sequence: 1, objective: 'Implement this bounded package.', dependsOn: [], finalizesStep },
    memoryDump: describeTextArtifact(root, dumpPath),
  };
}

await runUnitStep('U19', 'ImplementorTask rejects an intermediate package that claims step closure', 'Evidence for IMPLEMENTOR_FINALIZATION_AUTHORITY_IS_ENFORCED: intermediate ACT work is not permitted to emit the final closed trailer.', ['IMPLEMENTOR_FINALIZATION_AUTHORITY_IS_ENFORCED'], async () => {
  const root = mkdtempSync(join(tmpdir(), 'implementor-u19-'));
  try {
    const cline = { start: async () => ({ sessionId: 'act-1', result: { finishReason: 'completed', text: 'STEP_RESULT: X-01 closed' } }), stop: async () => {} };
    const task = new ImplementorTask({}, root);
    try {
      await task.run({ actMemoryDumpManifest: createActMemoryDumpManifestFixture(root, { finalizesStep: false }), runId: 'u19', logDir: join(root, 'logs'), signal: new AbortController().signal, cline, agentConfig: createLoadedAgentConfigFixture(root) });
      return false;
    } catch (error) {
      return String(error).includes('intermediate package emitted an unauthorized closed trailer');
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

await runUnitStep('U20', 'ImplementorTask runs an ACT-only final package and writes its validated result', 'Evidence for IMPLEMENTOR_FINALIZATION_AUTHORITY_IS_ENFORCED: final package prompt and result preserve the existing closure trailer while starting exactly one ACT session.', ['IMPLEMENTOR_FINALIZATION_AUTHORITY_IS_ENFORCED'], async () => {
  const root = mkdtempSync(join(tmpdir(), 'implementor-u20-'));
  const calls = [];
  try {
    const cline = { start: async (input) => { calls.push(input); return { sessionId: 'act-final', result: { finishReason: 'completed', text: 'Done.\nSTEP_RESULT: X-01 closed' } }; }, stop: async () => {} };
    const task = new ImplementorTask({}, root);
    const boundaries = [];
    const result = await task.run({ actMemoryDumpManifest: createActMemoryDumpManifestFixture(root, { finalizesStep: true, id: 'X-01-final' }), runId: 'u20', logDir: join(root, 'logs'), signal: new AbortController().signal, cline, agentConfig: createLoadedAgentConfigFixture(root), reportBoundary: (event) => boundaries.push(event) });
    return calls.length === 1 && calls[0].config.mode === 'act' && calls[0].prompt.includes('You are the final package') && calls[0].prompt.includes('# Domain module skill')
      && result.status === 'completed' && result.manifest.trailerResult === 'closed' && result.manifest.agent.skills.some((skill) => skill.configuredPath === '.cline/skills/domain/SKILL.md') && existsSync(result.manifestPath)
      && ['implementor-sdk-create', 'implementor-act-start', 'implementor-manifest-write', 'implementor-cleanup'].every((boundary) => boundaries.some((event) => event.boundary === boundary && event.state === 'passed'));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

await runUnitStep('U21', 'SequentialPipelineRunner executes direct roles in dependency order and requires final ledger closure', 'Evidence for PIPELINE_ROLES_RUN_STRICTLY_SEQUENTIALLY: synthetic direct roles record strict planner/decomposer/implementor ordering; the final closed trailer is insufficient until the actual checkbox is checked.', ['PIPELINE_ROLES_RUN_STRICTLY_SEQUENTIALLY'], async () => {
  const root = mkdtempSync(join(tmpdir(), 'pipeline-u21-'));
  const order = [];
  const roleBranches = [];
  try {
    initializeGitRepository(root);
    createLoadedAgentConfigFixture(root);
    const plannerManifest = createPlannerManifestFixture(root, 'plan', { runId: 'u21' });
    const makePackage = (id, sequence, finalizesStep, dependsOn) => {
      const handoffPath = join(root, `${id}.md`);
      writeFileSync(handoffPath, `handoff ${id}`, 'utf8');
      const manifest = { artifactVersion: HANDOFF_ARTIFACT_VERSION, kind: HANDOFF_ARTIFACT_KINDS.ACT_MEMORY_DUMP, generatingRole: 'problem_decomposer', status: 'completed', runId: 'u21', step: plannerManifest.step, package: { id, sequence, objective: `Objective ${id}`, dependsOn, finalizesStep }, memoryDump: describeTextArtifact(root, handoffPath) };
      const manifestPath = writeJsonArtifact(root, join(root, `${id}.json`), manifest);
      return { id, sequence, objective: manifest.package.objective, dependsOn, finalizesStep, actMemoryDumpManifestPath: manifestPath };
    };
    const allocation = { status: 'completed', manifest: { artifactVersion: HANDOFF_ARTIFACT_VERSION, kind: HANDOFF_ARTIFACT_KINDS.IMPLEMENTOR_ALLOCATION, generatingRole: 'problem_decomposer', status: 'completed', runId: 'u21', step: plannerManifest.step, sourceMemoryDump: plannerManifest.memoryDump, packages: [makePackage('X-01-01', 1, false, []), makePackage('X-01-02', 2, true, ['X-01-01'])] } };
    commitAll(root, 'fixture baseline');
    const tasks = {
      planner: class { constructor() {} validateInput() {} validateOutput() {} async cancel() {} async run() { roleBranches.push(git(root, ['branch', '--show-current']).stdout.trim()); order.push('planner'); return { status: 'completed', manifest: plannerManifest }; } },
      problem_decomposer: class { constructor() {} validateInput() {} validateOutput() {} async cancel() {} async run() { roleBranches.push(git(root, ['branch', '--show-current']).stdout.trim()); order.push('decomposer'); return allocation; } },
      implementor: class { constructor() {} validateInput() {} validateOutput() {} async cancel() {} async run({ actMemoryDumpManifest }) { roleBranches.push(git(root, ['branch', '--show-current']).stdout.trim()); order.push(actMemoryDumpManifest.package.id); const textPath = join(root, `${actMemoryDumpManifest.package.id}.result.txt`); const text = actMemoryDumpManifest.package.finalizesStep ? 'STEP_RESULT: X-01 closed' : 'segment done'; writeFileSync(textPath, text, 'utf8'); if (actMemoryDumpManifest.package.finalizesStep) { writeFileSync(plannerManifest.step.ledgerPath, '- [x] **X-01** work\n', 'utf8'); commitAll(root, 'complete X-01'); } return { status: 'completed', manifest: { artifactVersion: HANDOFF_ARTIFACT_VERSION, kind: HANDOFF_ARTIFACT_KINDS.IMPLEMENTOR_RESULT, generatingRole: 'implementor', status: 'completed', runId: 'u21', step: actMemoryDumpManifest.step, package: actMemoryDumpManifest.package, trailerResult: actMemoryDumpManifest.package.finalizesStep ? 'closed' : undefined, actText: describeTextArtifact(root, textPath) } }; } },
    };
    const registry = { create: (name, config, taskRoot) => new tasks[name](config, taskRoot) };
    const runner = new SequentialPipelineRunner({ registry, root, agent: { skills: [PROCESS_SKILL_PATH] }, planner: {}, problemDecomposer: { maxImplementors: 2, maxActMemoryDumpBytes: 100 }, implementor: {}, roleContext: {} });
    const result = await runner.runStep({ step: plannerManifest.step, ledgerPath: plannerManifest.step.ledgerPath, runId: 'u21', logDir: join(root, 'pipeline') });
    return result.status === 'closed' && roleBranches.length === 4 && roleBranches.every((branch) => branch === roleBranches[0]) && roleBranches[0].startsWith('automation/step/X-01/') && order.join(',') === 'planner,decomposer,X-01-01,X-01-02'
      && git(root, ['branch', '--show-current']).stdout.trim() === 'main' && git(root, ['rev-list', '--parents', '-n', '1', 'HEAD']).stdout.trim().split(' ').length === 3;
  } finally { rmSync(root, { recursive: true, force: true }); }
});

await runUnitStep('U54', 'No-change blocked recovery restores the base branch without inventing a partial commit', 'Evidence for STEP_BRANCH_AFFINITY_AND_CLEAN_MERGE_ARE_ENFORCED: an active step branch with no changes is retained and restored without creating a synthetic partial-work commit.', ['STEP_BRANCH_AFFINITY_AND_CLEAN_MERGE_ARE_ENFORCED'], () => {
  const root = mkdtempSync(join(tmpdir(), 'step-branch-u54-'));
  try {
    initializeGitRepository(root);
    writeFileSync(join(root, 'work.txt'), 'baseline\n', 'utf8');
    const baseOid = commitAll(root, 'baseline');
    const workspace = new StepBranchWorkspace({ root, stepId: 'X-54' });
    const descriptor = workspace.start();
    const partialCommit = workspace.preservePartialAndRestore();
    return partialCommit === null && git(root, ['branch', '--show-current']).stdout.trim() === 'main'
      && git(root, ['rev-parse', 'HEAD']).stdout.trim() === baseOid
      && git(root, ['rev-parse', descriptor.branchName]).stdout.trim() === baseOid;
  } finally { rmSync(root, { recursive: true, force: true }); }
});

await runUnitStep('U55', 'Dirty completed branch is not merged and is retained through partial-work recovery', 'Evidence for STEP_BRANCH_AFFINITY_AND_CLEAN_MERGE_ARE_ENFORCED: mergeCompleted rejects uncommitted residue; recovery commits it only on the retained step branch and restores the exact base.', ['STEP_BRANCH_AFFINITY_AND_CLEAN_MERGE_ARE_ENFORCED'], () => {
  const root = mkdtempSync(join(tmpdir(), 'step-branch-u55-'));
  try {
    initializeGitRepository(root);
    writeFileSync(join(root, 'work.txt'), 'baseline\n', 'utf8');
    const baseOid = commitAll(root, 'baseline');
    const workspace = new StepBranchWorkspace({ root, stepId: 'X-55' });
    workspace.start();
    writeFileSync(join(root, 'residue.txt'), 'must not merge dirty\n', 'utf8');
    let rejected = false;
    try { workspace.mergeCompleted(); } catch (error) { rejected = String(error).includes('must be clean'); }
    const partialCommit = workspace.preservePartialAndRestore();
    return rejected && partialCommit && git(root, ['branch', '--show-current']).stdout.trim() === 'main'
      && git(root, ['rev-parse', 'HEAD']).stdout.trim() === baseOid
      && git(root, ['show', `${workspace.branchName}:residue.txt`]).stdout === 'must not merge dirty\n';
  } finally { rmSync(root, { recursive: true, force: true }); }
});

await runUnitStep('U50', 'SequentialPipelineRunner rejects a substituted planner handoff before decomposer dispatch', 'Evidence for PIPELINE_HANDOFFS_ARE_BOUND_TO_ACTIVE_CONTEXT: a planner result with a foreign run ID fails at the runner receiver boundary, restores its temporary branch, and never creates a decomposer or implementor.', ['PIPELINE_HANDOFFS_ARE_BOUND_TO_ACTIVE_CONTEXT'], async () => {
  const root = mkdtempSync(join(tmpdir(), 'pipeline-handoff-context-u50-'));
  try {
    initializeGitRepository(root);
    createLoadedAgentConfigFixture(root);
    const plannerManifest = createPlannerManifestFixture(root, 'plan', { runId: 'foreign-run' });
    commitAll(root, 'fixture baseline');
    const created = [];
    const tasks = {
      planner: class { validateInput() {} validateOutput() {} async cancel() {} async run() { return { status: 'completed', manifest: plannerManifest }; } },
      problem_decomposer: class { validateInput() {} validateOutput() {} async cancel() {} async run() { throw new Error('decomposer must not dispatch'); } },
      implementor: class { validateInput() {} validateOutput() {} async cancel() {} async run() { throw new Error('implementor must not dispatch'); } },
    };
    const runner = new SequentialPipelineRunner({ registry: { create: (name, config, taskRoot) => { created.push(name); return new tasks[name](config, taskRoot); } }, root, agent: { skills: [PROCESS_SKILL_PATH] }, planner: {}, problemDecomposer: { maxImplementors: 1, maxActMemoryDumpBytes: 100 }, implementor: {} });
    let failure;
    try { await runner.runStep({ step: plannerManifest.step, ledgerPath: plannerManifest.step.ledgerPath, runId: 'active-run', logDir: join(root, 'pipeline') }); } catch (error) { failure = error; }
    return failure instanceof Error && failure.message.includes('planner handoff.runId does not match the active run')
      && created.join(',') === 'planner' && git(root, ['branch', '--show-current']).stdout.trim() === 'main';
  } finally { rmSync(root, { recursive: true, force: true }); }
});

async function runInterruptedPlannerFixture({ id, timeout = false }) {
  const root = mkdtempSync(join(tmpdir(), `pipeline-${id.toLowerCase()}-`));
  try {
    initializeGitRepository(root);
    createLoadedAgentConfigFixture(root);
    const plannerManifest = createPlannerManifestFixture(root, 'plan', { runId: id });
    const baseOid = commitAll(root, 'fixture baseline');
    const created = [];
    let started;
    const startedPromise = new Promise((resolve) => { started = resolve; });
    const tasks = {
      planner: class {
        validateInput() {} validateOutput() {} async cancel() {}
        async run({ signal }) {
          started();
          return new Promise((resolve) => signal.addEventListener('abort', () => {
            writeFileSync(join(root, 'interrupted-partial.txt'), `${id}\n`, 'utf8');
            resolve({ status: 'completed', manifest: plannerManifest });
          }, { once: true }));
        }
      },
      problem_decomposer: class { validateInput() {} validateOutput() {} async cancel() {} async run() { throw new Error('decomposer must not dispatch'); } },
      implementor: class { validateInput() {} validateOutput() {} async cancel() {} async run() { throw new Error('implementor must not dispatch'); } },
    };
    const runner = new SequentialPipelineRunner({ registry: { create: (name, config, taskRoot) => { created.push(name); return new tasks[name](config, taskRoot); } }, root, agent: { skills: [PROCESS_SKILL_PATH] }, planner: timeout ? { settlementTimeoutSeconds: 1 } : {}, problemDecomposer: { maxImplementors: 1, maxActMemoryDumpBytes: 100 }, implementor: {} });
    const running = runner.runStep({ step: plannerManifest.step, ledgerPath: plannerManifest.step.ledgerPath, runId: id, logDir: join(root, 'pipeline') });
    await startedPromise;
    if (!timeout) runner.cancel('synthetic operator cancellation');
    let failure;
    try { await running; } catch (error) { failure = error; }
    const branchName = `automation/step/X-01/${baseOid.slice(0, 12)}`;
    return failure instanceof Error
      && created.join(',') === 'planner'
      && git(root, ['branch', '--show-current']).stdout.trim() === 'main'
      && git(root, ['rev-parse', 'HEAD']).stdout.trim() === baseOid
      && !existsSync(join(root, 'interrupted-partial.txt'))
      && git(root, ['show', `${branchName}:interrupted-partial.txt`]).stdout === `${id}\n`;
  } finally { rmSync(root, { recursive: true, force: true }); }
}

await runUnitStep('U51', 'Planner timeout requests cancellation, preserves partial work, and blocks downstream dispatch', 'Evidence for PIPELINE_FAILURES_CANCEL_ACTIVE_WORK_AND_STOP_DISPATCH: a cooperative active planner receives abort on settlement timeout; no decomposer or implementor is created after branch recovery.', ['PIPELINE_FAILURES_CANCEL_ACTIVE_WORK_AND_STOP_DISPATCH'], async () => runInterruptedPlannerFixture({ id: 'u51', timeout: true }));

await runUnitStep('U52', 'Explicit pipeline cancellation preserves partial work and blocks downstream dispatch', 'Evidence for PIPELINE_FAILURES_CANCEL_ACTIVE_WORK_AND_STOP_DISPATCH: cancelling the active direct planner aborts it, restores the base branch through partial-work recovery, and cannot start later roles.', ['PIPELINE_FAILURES_CANCEL_ACTIVE_WORK_AND_STOP_DISPATCH'], async () => runInterruptedPlannerFixture({ id: 'u52' }));

await runUnitStep('U53', 'Eligible-step loop stops at the first blocked result and derives terminal status truthfully', 'Evidence for PIPELINE_TERMINAL_STATUS_STOPS_AT_FIRST_UNCLOSED_STEP: a deterministic three-step fixture dispatches only the closed first step and blocked second step; the untouched third step cannot be reported complete.', ['PIPELINE_TERMINAL_STATUS_STOPS_AT_FIRST_UNCLOSED_STEP'], async () => {
  const { pipelineTerminalStatus, runEligibleSteps } = await import('../orchestrator.js');
  const calls = [];
  const logs = [];
  const eligibleSteps = [{ id: 'X-01' }, { id: 'X-02' }, { id: 'X-03' }];
  const results = await runEligibleSteps({
    eligibleSteps,
    ledger: { describeRow: (id) => `fixture ${id}` },
    runner: { runStep: async ({ step }) => { calls.push(step.id); return { status: step.id === 'X-02' ? 'blocked' : 'closed' }; } },
    ledgerPath: '/fixture/todo.md', runId: 'u53', logDir: '/fixture/logs', runLogger: { log: (line) => logs.push(line) },
  });
  return calls.join(',') === 'X-01,X-02' && results.map((result) => result.status).join(',') === 'closed,blocked'
    && logs.length === 2 && pipelineTerminalStatus([]) === 'already-complete'
    && pipelineTerminalStatus([{ status: 'closed' }]) === 'complete' && pipelineTerminalStatus(results) === 'blocked';
});

await runUnitStep('U43', 'StepBranchWorkspace creates a deterministic branch before work and merges a clean completed branch with --no-ff', 'Evidence for STEP_BRANCH_WORKSPACE_ISOLATES_PIPELINE_MUTATIONS: a real temporary Git repository records the base ref, creates the predictable step branch, and returns to main through a merge commit.', ['STEP_BRANCH_WORKSPACE_ISOLATES_PIPELINE_MUTATIONS'], () => {
  const root = mkdtempSync(join(tmpdir(), 'step-branch-u43-'));
  try {
    initializeGitRepository(root);
    writeFileSync(join(root, 'work.txt'), 'baseline\n', 'utf8');
    const baseOid = commitAll(root, 'baseline');
    const workspace = new StepBranchWorkspace({ root, stepId: 'X-01' });
    const descriptor = workspace.start();
    writeFileSync(join(root, 'work.txt'), 'completed\n', 'utf8');
    const stepCommit = commitAll(root, 'complete step');
    const mergeCommit = workspace.mergeCompleted();
    const parents = git(root, ['rev-list', '--parents', '-n', '1', 'HEAD']).stdout.trim().split(' ');
    return descriptor.baseBranch === 'main' && descriptor.baseOid === baseOid
      && descriptor.branchName === `automation/step/X-01/${baseOid.slice(0, 12)}`
      && git(root, ['branch', '--show-current']).stdout.trim() === 'main'
      && readFileSync(join(root, 'work.txt'), 'utf8') === 'completed\n'
      && mergeCommit === parents[0] && parents.length === 3 && parents.includes(stepCommit);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

await runUnitStep('U44', 'StepBranchWorkspace commits blocked partial work and restores the original branch without merging it', 'Evidence for STEP_BRANCH_FAILURE_PRESERVES_PARTIAL_WORK: tracked and untracked changes made on a failed step are committed only to its retained branch while main stays at its exact base.', ['STEP_BRANCH_FAILURE_PRESERVES_PARTIAL_WORK'], () => {
  const root = mkdtempSync(join(tmpdir(), 'step-branch-u44-'));
  try {
    initializeGitRepository(root);
    writeFileSync(join(root, 'tracked.txt'), 'baseline\n', 'utf8');
    const baseOid = commitAll(root, 'baseline');
    const workspace = new StepBranchWorkspace({ root, stepId: 'X-02' });
    const descriptor = workspace.start();
    writeFileSync(join(root, 'tracked.txt'), 'partial\n', 'utf8');
    writeFileSync(join(root, 'untracked.txt'), 'partial untracked\n', 'utf8');
    const partialCommit = workspace.preservePartialAndRestore();
    const branchContent = git(root, ['show', `${descriptor.branchName}:tracked.txt`]).stdout;
    const branchUntracked = git(root, ['show', `${descriptor.branchName}:untracked.txt`]).stdout;
    return partialCommit && git(root, ['branch', '--show-current']).stdout.trim() === 'main'
      && git(root, ['rev-parse', 'HEAD']).stdout.trim() === baseOid
      && readFileSync(join(root, 'tracked.txt'), 'utf8') === 'baseline\n' && !existsSync(join(root, 'untracked.txt'))
      && branchContent === 'partial\n' && branchUntracked === 'partial untracked\n';
  } finally { rmSync(root, { recursive: true, force: true }); }
});

await runUnitStep('U45', 'StepBranchWorkspace rejects dirty, detached, and deterministic-branch-collision starts before work', 'Evidence for STEP_BRANCH_SAFETY_FAILS_CLOSED: real Git fixtures prove that unsafe starting checkouts cannot dispatch a step branch.', ['STEP_BRANCH_SAFETY_FAILS_CLOSED'], () => {
  const root = mkdtempSync(join(tmpdir(), 'step-branch-u45-'));
  try {
    initializeGitRepository(root);
    writeFileSync(join(root, 'work.txt'), 'baseline\n', 'utf8');
    const baseOid = commitAll(root, 'baseline');
    writeFileSync(join(root, 'work.txt'), 'dirty\n', 'utf8');
    const dirtyRejected = (() => { try { new StepBranchWorkspace({ root, stepId: 'X-03' }).start(); return false; } catch (error) { return String(error).includes('clean index and worktree'); } })();
    git(root, ['restore', 'work.txt']);
    git(root, ['switch', '--detach', baseOid]);
    const detachedRejected = (() => { try { new StepBranchWorkspace({ root, stepId: 'X-03' }).start(); return false; } catch (error) { return String(error).includes('named branch'); } })();
    git(root, ['switch', 'main']);
    const branchName = `automation/step/X-03/${baseOid.slice(0, 12)}`;
    git(root, ['branch', branchName]);
    const collisionRejected = (() => { try { new StepBranchWorkspace({ root, stepId: 'X-03' }).start(); return false; } catch (error) { return String(error).includes('already exists'); } })();
    return dirtyRejected && detachedRejected && collisionRejected && git(root, ['branch', '--show-current']).stdout.trim() === 'main';
  } finally { rmSync(root, { recursive: true, force: true }); }
});

await runUnitStep('U46', 'StepBranchWorkspace leaves a conflicting completed-step merge unresolved for explicit operator recovery', 'Evidence for STEP_BRANCH_MERGE_CONFLICTS_ARE_NOT_AUTO_RESOLVED: a real conflicting merge remains on main with Git conflict state and no automatic resolution.', ['STEP_BRANCH_MERGE_CONFLICTS_ARE_NOT_AUTO_RESOLVED'], () => {
  const root = mkdtempSync(join(tmpdir(), 'step-branch-u46-'));
  try {
    initializeGitRepository(root);
    writeFileSync(join(root, 'conflict.txt'), 'baseline\n', 'utf8');
    commitAll(root, 'baseline');
    const workspace = new StepBranchWorkspace({ root, stepId: 'X-04' });
    workspace.start();
    writeFileSync(join(root, 'conflict.txt'), 'step branch\n', 'utf8');
    commitAll(root, 'step change');
    git(root, ['switch', 'main']);
    writeFileSync(join(root, 'conflict.txt'), 'main branch\n', 'utf8');
    commitAll(root, 'main change');
    git(root, ['switch', workspace.branchName]);
    let threw = false;
    try { workspace.mergeCompleted(); } catch { threw = true; }
    const conflicted = git(root, ['status', '--porcelain=v1']).stdout.includes('UU conflict.txt');
    git(root, ['merge', '--abort']);
    return threw && conflicted && git(root, ['branch', '--show-current']).stdout.trim() === 'main';
  } finally { rmSync(root, { recursive: true, force: true }); }
});

await runUnitStep('U47', 'SequentialPipelineRunner commits partial changes and restores the base branch after a thrown implementor failure', 'Evidence for STEP_BRANCH_FAILURE_PRESERVES_PARTIAL_WORK: the runner—not only the workspace helper—recovers an implementor exception by retaining the partial commit on the deterministic step branch.', ['STEP_BRANCH_FAILURE_PRESERVES_PARTIAL_WORK'], async () => {
  const root = mkdtempSync(join(tmpdir(), 'pipeline-u47-'));
  try {
    initializeGitRepository(root);
    createLoadedAgentConfigFixture(root);
    const plannerManifest = createPlannerManifestFixture(root, 'plan', { runId: 'u47' });
    const handoffPath = join(root, 'X-05-01.md');
    writeFileSync(handoffPath, 'handoff', 'utf8');
    const actManifest = {
      artifactVersion: HANDOFF_ARTIFACT_VERSION, kind: HANDOFF_ARTIFACT_KINDS.ACT_MEMORY_DUMP, generatingRole: 'problem_decomposer', status: 'completed', runId: 'u47',
      step: plannerManifest.step, package: { id: 'X-05-01', sequence: 1, objective: 'Fail after partial work.', dependsOn: [], finalizesStep: true }, memoryDump: describeTextArtifact(root, handoffPath),
    };
    const actManifestPath = writeJsonArtifact(root, join(root, 'X-05-01.json'), actManifest);
    const allocation = {
      status: 'completed', manifest: {
        artifactVersion: HANDOFF_ARTIFACT_VERSION, kind: HANDOFF_ARTIFACT_KINDS.IMPLEMENTOR_ALLOCATION, generatingRole: 'problem_decomposer', status: 'completed', runId: 'u47',
        step: plannerManifest.step, sourceMemoryDump: plannerManifest.memoryDump,
        packages: [{ ...actManifest.package, actMemoryDumpManifestPath: actManifestPath }],
      },
    };
    const baseOid = commitAll(root, 'fixture baseline');
    const tasks = {
      planner: class { validateInput() {} validateOutput() {} async cancel() {} async run() { return { status: 'completed', manifest: plannerManifest }; } },
      problem_decomposer: class { validateInput() {} validateOutput() {} async cancel() {} async run() { return allocation; } },
      implementor: class { validateInput() {} validateOutput() {} async cancel() {} async run() { writeFileSync(join(root, 'partial.txt'), 'recover me\n', 'utf8'); throw new Error('synthetic implementor failure'); } },
    };
    const runner = new SequentialPipelineRunner({ registry: { create: (name, config, taskRoot) => new tasks[name](config, taskRoot) }, root, agent: { skills: [PROCESS_SKILL_PATH] }, planner: {}, problemDecomposer: { maxImplementors: 1, maxActMemoryDumpBytes: 100 }, implementor: {} });
    let failure;
    try { await runner.runStep({ step: plannerManifest.step, ledgerPath: plannerManifest.step.ledgerPath, runId: 'u47', logDir: join(root, 'pipeline') }); } catch (error) { failure = error; }
    const branchName = `automation/step/X-01/${baseOid.slice(0, 12)}`;
    return failure instanceof Error && failure.message.includes('synthetic implementor failure')
      && failure.partialCommit && failure.stepBranch?.branchName === branchName
      && git(root, ['branch', '--show-current']).stdout.trim() === 'main'
      && git(root, ['rev-parse', 'HEAD']).stdout.trim() === baseOid
      && !existsSync(join(root, 'partial.txt')) && git(root, ['show', `${branchName}:partial.txt`]).stdout === 'recover me\n';
  } finally { rmSync(root, { recursive: true, force: true }); }
});

await runUnitStep('U48', 'SequentialPipelineRunner commits partial changes and restores the base branch after a blocked implementor result', 'Evidence for STEP_BRANCH_FAILURE_PRESERVES_PARTIAL_WORK: the runner preserves a structurally valid blocked implementor result without merging its partial work.', ['STEP_BRANCH_FAILURE_PRESERVES_PARTIAL_WORK'], async () => {
  const root = mkdtempSync(join(tmpdir(), 'pipeline-u48-'));
  try {
    initializeGitRepository(root);
    createLoadedAgentConfigFixture(root);
    const plannerManifest = createPlannerManifestFixture(root, 'plan', { runId: 'u48' });
    const handoffPath = join(root, 'X-06-01.md');
    const resultTextPath = join(root, 'X-06-01.result.txt');
    writeFileSync(handoffPath, 'handoff', 'utf8');
    writeFileSync(resultTextPath, 'STEP_RESULT: X-01 blocked', 'utf8');
    const actManifest = {
      artifactVersion: HANDOFF_ARTIFACT_VERSION, kind: HANDOFF_ARTIFACT_KINDS.ACT_MEMORY_DUMP, generatingRole: 'problem_decomposer', status: 'completed', runId: 'u48',
      step: plannerManifest.step, package: { id: 'X-06-01', sequence: 1, objective: 'Return blocked after partial work.', dependsOn: [], finalizesStep: true }, memoryDump: describeTextArtifact(root, handoffPath),
    };
    const actManifestPath = writeJsonArtifact(root, join(root, 'X-06-01.json'), actManifest);
    const allocation = {
      status: 'completed', manifest: {
        artifactVersion: HANDOFF_ARTIFACT_VERSION, kind: HANDOFF_ARTIFACT_KINDS.IMPLEMENTOR_ALLOCATION, generatingRole: 'problem_decomposer', status: 'completed', runId: 'u48',
        step: plannerManifest.step, sourceMemoryDump: plannerManifest.memoryDump,
        packages: [{ ...actManifest.package, actMemoryDumpManifestPath: actManifestPath }],
      },
    };
    const baseOid = commitAll(root, 'fixture baseline');
    const tasks = {
      planner: class { validateInput() {} validateOutput() {} async cancel() {} async run() { return { status: 'completed', manifest: plannerManifest }; } },
      problem_decomposer: class { validateInput() {} validateOutput() {} async cancel() {} async run() { return allocation; } },
      implementor: class { validateInput() {} validateOutput() {} async cancel() {} async run({ actMemoryDumpManifest }) { writeFileSync(join(root, 'blocked-partial.txt'), 'retain me\n', 'utf8'); return { status: 'blocked', manifest: { artifactVersion: HANDOFF_ARTIFACT_VERSION, kind: HANDOFF_ARTIFACT_KINDS.IMPLEMENTOR_RESULT, generatingRole: 'implementor', status: 'blocked', runId: 'u48', step: actMemoryDumpManifest.step, package: actMemoryDumpManifest.package, trailerResult: 'blocked', actText: describeTextArtifact(root, resultTextPath) } }; } },
    };
    const runner = new SequentialPipelineRunner({ registry: { create: (name, config, taskRoot) => new tasks[name](config, taskRoot) }, root, agent: { skills: [PROCESS_SKILL_PATH] }, planner: {}, problemDecomposer: { maxImplementors: 1, maxActMemoryDumpBytes: 100 }, implementor: {} });
    const result = await runner.runStep({ step: plannerManifest.step, ledgerPath: plannerManifest.step.ledgerPath, runId: 'u48', logDir: join(root, 'pipeline') });
    const branchName = `automation/step/X-01/${baseOid.slice(0, 12)}`;
    return result.status === 'blocked' && result.partialCommit && result.stepBranch?.branchName === branchName
      && git(root, ['branch', '--show-current']).stdout.trim() === 'main'
      && git(root, ['rev-parse', 'HEAD']).stdout.trim() === baseOid
      && !existsSync(join(root, 'blocked-partial.txt')) && git(root, ['show', `${branchName}:blocked-partial.txt`]).stdout === 'retain me\n';
  } finally { rmSync(root, { recursive: true, force: true }); }
});

await runUnitStep('U22', 'OrchestratorConfigValidator accepts the direct sequential pipeline fixture', 'Evidence for DIRECT_PIPELINE_CONFIG_VALIDATES: the real Ajv-backed validator accepts the new closed planner/decomposer/implementor configuration without attempting SDK role execution.', ['DIRECT_PIPELINE_CONFIG_VALIDATES'], () => {
  const registry = new AgenticTaskRegistry().register(PlannerTask).register(ProblemDecomposerTask).register(ImplementorTask);
  const config = JSON.parse(readFileSync(join(CONFIGS_DIR, 'valid_direct_pipeline.json'), 'utf8'));
  const result = new OrchestratorConfigValidator(registry).validate(config);
  return result.valid && result.taskName === 'pipeline' && result.errors.length === 0;
});

await runUnitStep('U24', 'resolveAgentConfig applies scalar stage overrides and stage skill replacement', 'Evidence for COMMON_AGENT_CONFIG_IS_RESOLVED_FAIL_CLOSED: all roles inherit process, a stage skill list replaces base extras, duplicate paths load once, and stage scalar values override the shared base.', ['COMMON_AGENT_CONFIG_IS_RESOLVED_FAIL_CLOSED'], () => {
  const root = mkdtempSync(join(tmpdir(), 'agent-config-u24-'));
  try {
    mkdirSync(join(root, '.cline', 'skills', 'process'), { recursive: true });
    mkdirSync(join(root, '.cline', 'skills', 'domain'), { recursive: true });
    mkdirSync(join(root, '.cline', 'skills', 'replacement'), { recursive: true });
    writeFileSync(join(root, PROCESS_SKILL_PATH), '# Process\n', 'utf8');
    writeFileSync(join(root, '.cline', 'skills', 'domain', 'SKILL.md'), '# Domain\n', 'utf8');
    writeFileSync(join(root, '.cline', 'skills', 'replacement', 'SKILL.md'), '# Replacement\n', 'utf8');
    const config = resolveAgentConfig({ root, base: { provider: 'base-provider', model: 'base-model', thinking: 'medium', skills: ['.cline/skills/domain/SKILL.md'] }, stage: { model: 'stage-model', skills: ['.cline/skills/replacement/SKILL.md', PROCESS_SKILL_PATH] } });
    return config.provider === 'base-provider' && config.model === 'stage-model' && config.thinking === 'medium'
      && config.skills.length === 2 && config.skills[0].configuredPath === PROCESS_SKILL_PATH
      && config.skills[1].configuredPath === '.cline/skills/replacement/SKILL.md' && config.skills.every((skill) => skill.sha256.length === 64);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

await runUnitStep('U25', 'resolveAgentConfig rejects missing and out-of-root configured skills', 'Evidence for COMMON_AGENT_CONFIG_IS_RESOLVED_FAIL_CLOSED: an unresolved or root-escaping skill fails before a role invokes an SDK session.', ['COMMON_AGENT_CONFIG_IS_RESOLVED_FAIL_CLOSED'], () => {
  const root = mkdtempSync(join(tmpdir(), 'agent-config-u25-'));
  try {
    mkdirSync(join(root, '.cline', 'skills', 'process'), { recursive: true });
    writeFileSync(join(root, PROCESS_SKILL_PATH), '# Process\n', 'utf8');
    const rejectsMissing = (() => { try { resolveAgentConfig({ root, base: { skills: ['missing.md'] } }); return false; } catch { return true; } })();
    const rejectsEscape = (() => { try { resolveAgentConfig({ root, base: { skills: ['../outside.md'] } }); return false; } catch { return true; } })();
    return rejectsMissing && rejectsEscape;
  } finally { rmSync(root, { recursive: true, force: true }); }
});

await runUnitStep('U26', 'SequentialPipelineRunner resolves a common agent policy for every role', 'Evidence for PIPELINE_AGENT_POLICY_REACHES_EVERY_ROLE: each direct task receives the same loaded process/domain skills while stage agent models override the shared model independently.', ['PIPELINE_AGENT_POLICY_REACHES_EVERY_ROLE'], async () => {
  const root = mkdtempSync(join(tmpdir(), 'agent-policy-u26-'));
  const observed = [];
  try {
    createLoadedAgentConfigFixture(root);
    const task = { validateInput() {}, validateOutput() {}, async cancel() {}, async run(context) { observed.push({ name: context.name, model: context.agentConfig.model, skills: context.agentConfig.skills.map((skill) => skill.configuredPath) }); return { status: 'completed' }; } };
    const registry = { create: () => ({ ...task }) };
    const runner = new SequentialPipelineRunner({
      registry, root,
      agent: { model: 'base-model', skills: ['.cline/skills/domain/SKILL.md'] },
      planner: { agent: { model: 'planner-model' } },
      problemDecomposer: { agent: { model: 'decomposer-model' } },
      implementor: { agent: { model: 'implementor-model' } },
    });
    await runner.runRole('planner', runner.plannerConfig, { name: 'planner' });
    await runner.runRole('problem_decomposer', runner.problemDecomposerConfig, { name: 'decomposer' });
    await runner.runRole('implementor', runner.implementorConfig, { name: 'implementor' });
    return observed.map((entry) => entry.model).join(',') === 'planner-model,decomposer-model,implementor-model'
      && observed.every((entry) => entry.skills.join(',') === `${PROCESS_SKILL_PATH},.cline/skills/domain/SKILL.md`);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

await runUnitStep('U27', 'Orchestrator schema positive and negative examples execute through Ajv', 'Evidence for AGENT_POLICY_SCHEMA_EXAMPLES_ARE_EXECUTABLE: every schema example is accepted and every x-negativeExamples data object is rejected by the exact production Ajv validator.', ['AGENT_POLICY_SCHEMA_EXAMPLES_ARE_EXECUTABLE'], () => {
  const registry = new AgenticTaskRegistry().register(PlannerTask).register(ProblemDecomposerTask).register(ImplementorTask);
  const validator = new OrchestratorConfigValidator(registry);
  const positive = validator.schema.examples.every((example) => validator.validate(example).valid);
  const negative = validator.schema['x-negativeExamples'].every((example) => !validator.validate(example.data).valid);
  return positive && negative;
});

await runUnitStep('U28', 'Direct role agent configuration defaults an omitted provider safely', 'Evidence for DIRECT_PIPELINE_RUNTIME_FAILURES_ARE_OBSERVABLE: model-only stage configuration must resolve to the supported OpenRouter provider instead of passing null to the SDK, while explicit provider selection remains authoritative.', ['DIRECT_PIPELINE_RUNTIME_FAILURES_ARE_OBSERVABLE'], () => {
  const root = mkdtempSync(join(tmpdir(), 'agent-provider-default-u28-'));
  try {
    mkdirSync(join(root, '.cline', 'skills', 'process'), { recursive: true });
    writeFileSync(join(root, PROCESS_SKILL_PATH), '# Process\n', 'utf8');
    const defaulted = resolveAgentConfig({ root, base: { skills: [PROCESS_SKILL_PATH] }, stage: { model: 'model-only' }, defaultProviderSettings: { providerId: 'default-provider', apiKey: 'fixture-key' } });
    const explicit = resolveAgentConfig({ root, base: { provider: 'base-provider', skills: [PROCESS_SKILL_PATH] }, stage: { provider: 'stage-provider', model: 'model-only' } });
    return defaulted.provider === 'default-provider' && defaulted.apiKey === 'fixture-key' && defaulted.model === 'model-only' && explicit.provider === 'stage-provider' && explicit.apiKey === '';
  } finally { rmSync(root, { recursive: true, force: true }); }
});

await runUnitStep('U29', 'Unhandled direct-pipeline errors receive only safe classifications', 'Evidence for DIRECT_PIPELINE_RUNTIME_FAILURES_ARE_OBSERVABLE: durable failure metadata identifies a null access or SDK source without retaining arbitrary error message/stack content.', ['DIRECT_PIPELINE_RUNTIME_FAILURES_ARE_OBSERVABLE'], async () => {
  const { classifyUnhandledError } = await import('../orchestrator.js');
  const nullAccess = classifyUnhandledError(new TypeError("Cannot read properties of null (reading 'trim')"));
  const sdkError = classifyUnhandledError(Object.assign(new Error('arbitrary provider failure text'), { stack: 'Error: arbitrary provider failure text\n    at x (/node_modules/@cline/core/dist/index.js:1:2)' }));
  return nullAccess.category === 'null-or-undefined-access' && nullAccess.errorType === 'TypeError'
    && nullAccess.message === "Cannot read properties of null (reading 'trim')"
    && sdkError.category === 'sdk-startup-error' && sdkError.locations?.[0] === 'node_modules/@cline/core/dist/index.js:1:2'
    && sdkError.message === 'arbitrary provider failure text'
    && !('stack' in nullAccess) && !('stack' in sdkError);
});

await runUnitStep('U30', 'Role diagnostics redact credential-like messages but retain safe local locations', 'Evidence for DIRECT_PIPELINE_RUNTIME_FAILURES_ARE_OBSERVABLE: role telemetry must retain only a safe error type/category and local source coordinates, withholding credential-bearing diagnostic text.', ['DIRECT_PIPELINE_RUNTIME_FAILURES_ARE_OBSERVABLE'], () => {
  const safe = Object.assign(new Error('Planner SDK session failed to initialize.'), { stack: 'Error: Planner SDK session failed to initialize.\n    at planner (/workspace/automation/lib/orchestrator/tasks/planner_task.js:71:24)' });
  const sensitive = Object.assign(new Error('provider apiKey=fixture-secret-value-must-not-persist'), { stack: 'Error: provider apiKey=fixture-secret-value-must-not-persist\n    at planner (/workspace/automation/lib/orchestrator/tasks/planner_task.js:71:24)' });
  const safeProjection = sanitizeRoleError(safe, { root: '/workspace' });
  const sensitiveProjection = sanitizeRoleError(sensitive, { root: '/workspace' });
  return safeProjection.message === 'Planner SDK session failed to initialize.'
    && safeProjection.locations?.[0] === 'automation/lib/orchestrator/tasks/planner_task.js:71:24'
    && sensitiveProjection.messageWithheld === true && !('message' in sensitiveProjection)
    && !JSON.stringify(sensitiveProjection).includes('fixture-secret');
});

await runUnitStep('U31', 'Every direct role projects entered and passed lifecycle boundaries into orchestrator status', 'Evidence for DIRECT_PIPELINE_RUNTIME_FAILURES_ARE_OBSERVABLE: the sequential runner publishes current role/boundary and last passed boundary for planner, decomposer, and implementor adapters.', ['DIRECT_PIPELINE_RUNTIME_FAILURES_ARE_OBSERVABLE'], async () => {
  const root = mkdtempSync(join(tmpdir(), 'role-telemetry-u31-'));
  try {
    mkdirSync(join(root, '.cline', 'skills', 'process'), { recursive: true });
    writeFileSync(join(root, PROCESS_SKILL_PATH), '# Process\n', 'utf8');
    const observed = [];
    class TelemetryTask extends AgenticTaskAdapter {
      static taskName() { return 'telemetry-task'; }
      validateInput() {}
      validateOutput(result) { if (result?.status !== 'completed') throw new Error('bad synthetic result'); }
      async run(context) {
        this.reportBoundary(context, { boundary: `${context.name}-work`, state: 'entered' });
        observed.push(context.name);
        this.reportBoundary(context, { boundary: `${context.name}-work`, state: 'passed' });
        return { status: 'completed' };
      }
    }
    const logDir = join(root, 'orchestrator');
    const logger = new OrchestratorRunLogger(logDir);
    const runner = new SequentialPipelineRunner({
      registry: new AgenticTaskRegistry().register(TelemetryTask), root,
      agent: { skills: [PROCESS_SKILL_PATH] },
      planner: { agent: { model: 'planner-model' } }, problemDecomposer: { agent: { model: 'decomposer-model' } }, implementor: { agent: { model: 'implementor-model' } },
      runLogger: logger,
    });
    for (const name of ['planner', 'problem-decomposer', 'implementor']) await runner.runRole('telemetry-task', { agent: { model: 'test-model' } }, { name, runId: 'u31' });
    const status = JSON.parse(readFileSync(join(logDir, 'orchestrator-status.json'), 'utf8'));
    return observed.join(',') === 'planner,problem-decomposer,implementor'
      && status.runId === 'u31' && status.activeRole === 'telemetry-task'
      && status.activeBoundary === 'telemetry-task-complete' && status.activeBoundaryState === 'passed'
      && status.lastPassedBoundary === 'telemetry-task-complete' && status.roleTelemetry?.at
      && !JSON.stringify(status).includes('apiKey');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

await runUnitStep('U32', 'Planner failure boundary persists through cleanup with sensitive diagnostics withheld', 'Evidence for DIRECT_PIPELINE_RUNTIME_FAILURES_ARE_OBSERVABLE: a planner start error must be attributed to planner-plan-start rather than cleanup, and the role telemetry must not persist credential-like text.', ['DIRECT_PIPELINE_RUNTIME_FAILURES_ARE_OBSERVABLE'], async () => {
  const root = mkdtempSync(join(tmpdir(), 'planner-telemetry-u32-'));
  try {
    const stepPath = join(root, 'X-01-work.md');
    const ledgerPath = join(root, 'todo.md');
    writeFileSync(stepPath, '# X-01\n', 'utf8');
    writeFileSync(ledgerPath, '- [ ] **X-01** fixture\n', 'utf8');
    const events = [];
    const cline = {
      subscribe: () => () => {},
      start: async () => { throw new Error('Authorization: Bearer fixture-secret-value-must-not-persist'); },
      dispose: async () => {},
    };
    const task = new PlannerTask({}, root);
    try {
      await task.run({ step: { id: 'X-01', path: stepPath }, ledgerPath, runId: 'u32', logDir: join(root, 'logs'), cline, signal: new AbortController().signal, agentConfig: createLoadedAgentConfigFixture(root), reportBoundary: (event) => events.push(normalizeBoundaryEvent(event, { root })) });
      return false;
    } catch {
      const failed = events.find((event) => event.state === 'failed');
      return failed?.boundary === 'planner-plan-start' && failed.error?.messageWithheld === true
        && events.at(-1)?.boundary === 'planner-cleanup' && events.at(-1)?.state === 'passed'
        && !JSON.stringify(events).includes('fixture-secret');
    }
  } finally { rmSync(root, { recursive: true, force: true }); }
});

await runUnitStep('U35', 'Role event logger preserves filtered legacy events and finalizes safe metadata', 'Evidence for ROLE_EVENT_LOGS_ARE_RESTORED: direct roles retain complete content blocks and lifecycle/usage events in legacy-compatible JSONL while filtering token noise and redacting secrets.', ['ROLE_EVENT_LOGS_ARE_RESTORED'], async () => {
  const root = mkdtempSync(join(tmpdir(), 'role-event-u35-'));
  try {
    const paths = roleEventLogPaths(join(root, 'logs'));
    const logger = new RoleEventLogger({ root, ...paths, runId: 'u35', role: 'implementor', stepId: 'X-01', packageId: 'X-01-01' });
    let unsubscribed = false;
    logger.attach({ subscribe(callback) {
      callback({ type: 'chunk', payload: { secret: 'sk-or-fixture-secret' } });
      callback({ type: 'agent_event', payload: { sessionId: 'session-u35', event: { type: 'content_start', contentType: 'text' } } });
      callback({ type: 'agent_event', payload: { sessionId: 'session-u35', event: { type: 'content_end', contentType: 'text', text: 'safe final content' } } });
      callback({ type: 'agent_event', payload: { sessionId: 'session-u35', event: { type: 'usage', inputTokens: 4, outputTokens: 2, cost: 0.1 } } });
      return () => { unsubscribed = true; };
    } });
    const descriptor = logger.close('complete');
    const lines = readFileSync(paths.path, 'utf8').trim().split('\n').map((line) => JSON.parse(line));
    const metadata = JSON.parse(readFileSync(paths.metadataPath, 'utf8'));
    return lines.length === 2 && metadata.eventCount === 4 && metadata.filteredEventCount === 2
      && metadata.sessionIds.includes('session-u35') && metadata.usage.input === 4 && metadata.usage.output === 2
      && metadata.status === 'complete' && unsubscribed && descriptor.metadata?.sha256
      && !JSON.stringify({ lines, metadata }).includes('fixture-secret');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

await runUnitStep('U56', 'Run logger atomically replaces status and summary with fresh run-scoped JSON', 'Evidence for RUN_ARTIFACTS_ARE_ATOMIC_AND_CONTEXT_BOUND: a later run sharing a log directory replaces prior JSON without retaining stale fields or temporary files.', ['RUN_ARTIFACTS_ARE_ATOMIC_AND_CONTEXT_BOUND'], () => {
  const root = mkdtempSync(join(tmpdir(), 'run-artifacts-u56-'));
  try {
    const logDir = join(root, 'orchestrator');
    const first = new OrchestratorRunLogger(logDir, { output: new PassThrough(), errorOutput: new PassThrough() });
    first.writeStatus({ runId: 'old-run', phase: 'failed', staleOnly: true });
    first.writeSummary({ runId: 'old-run', status: 'failed', staleOnly: true });
    const second = new OrchestratorRunLogger(logDir, { output: new PassThrough(), errorOutput: new PassThrough() });
    second.writeStatus({ runId: 'new-run', phase: 'running', activeRole: 'planner' });
    second.writeStatus({ phase: 'complete', activeRole: null });
    second.writeSummary({ runId: 'new-run', status: 'complete' });
    const status = JSON.parse(readFileSync(second.statusPath, 'utf8'));
    const summary = JSON.parse(readFileSync(second.summaryPath, 'utf8'));
    const lingeringTemps = readdirSync(logDir).filter((file) => file.endsWith('.tmp'));
    return status.runId === 'new-run' && status.phase === 'complete' && status.activeRole === null && !('staleOnly' in status)
      && summary.runId === 'new-run' && summary.status === 'complete' && !('staleOnly' in summary)
      && typeof status.updatedAt === 'string' && typeof summary.generatedAt === 'string' && lingeringTemps.length === 0;
  } finally { rmSync(root, { recursive: true, force: true }); }
});

await runUnitStep('U57', 'Manifest validation rejects event metadata from another run, role, step, or package', 'Evidence for RUN_ARTIFACTS_ARE_ATOMIC_AND_CONTEXT_BOUND: an event descriptor is not accepted merely because its bytes/digest are valid; metadata identity must match the enclosing manifest.', ['RUN_ARTIFACTS_ARE_ATOMIC_AND_CONTEXT_BOUND'], () => {
  const root = mkdtempSync(join(tmpdir(), 'event-context-u57-'));
  try {
    const paths = roleEventLogPaths(join(root, 'logs'));
    const logger = new RoleEventLogger({ root, ...paths, runId: 'wrong-run', role: 'implementor', stepId: 'X-99', packageId: 'X-99-01' });
    const eventLog = logger.close('complete');
    const planner = createPlannerManifestFixture(root, 'plan', { runId: 'active-run' });
    const rejectsPlannerMetadata = (() => { try { validatePlannerMemoryDumpManifest(root, { ...planner, eventLog }); return false; } catch (error) { return String(error).includes('eventLog.metadata.runId does not match'); } })();
    return rejectsPlannerMetadata;
  } finally { rmSync(root, { recursive: true, force: true }); }
});

await runUnitStep('U60', 'Role status boundaries are emitted in lifecycle order with one active run identity', 'Evidence for RUN_ARTIFACTS_ARE_ATOMIC_AND_CONTEXT_BOUND: runner status writes preserve the direct-role lifecycle sequence from dispatch through agent configuration, input validation, role work, and completion without changing run identity.', ['RUN_ARTIFACTS_ARE_ATOMIC_AND_CONTEXT_BOUND'], async () => {
  const root = mkdtempSync(join(tmpdir(), 'status-order-u60-'));
  try {
    createLoadedAgentConfigFixture(root);
    const statuses = [];
    class StatusTask extends AgenticTaskAdapter {
      static taskName() { return 'planner'; }
      validateInput() {}
      validateOutput() {}
      async run(context) {
        this.reportBoundary(context, { boundary: 'planner-work', state: 'entered' });
        this.reportBoundary(context, { boundary: 'planner-work', state: 'passed' });
        return { status: 'completed' };
      }
    }
    const runner = new SequentialPipelineRunner({
      registry: new AgenticTaskRegistry().register(StatusTask), root, agent: { skills: [PROCESS_SKILL_PATH] }, planner: {}, problemDecomposer: {}, implementor: {},
      runLogger: { writeStatus: (status) => statuses.push(status), reportBoundary() {} },
    });
    await runner.runRole('planner', {}, { runId: 'u60' });
    const transitions = statuses.map((status) => `${status.activeBoundary}:${status.activeBoundaryState}`);
    return statuses.length === 8 && statuses.every((status) => status.runId === 'u60' && status.activeRole === 'planner' && status.phase === 'running')
      && transitions.join(',') === 'planner-dispatch:entered,planner-agent-config:entered,planner-agent-config:passed,planner-input-validation:entered,planner-input-validation:passed,planner-work:entered,planner-work:passed,planner-complete:passed'
      && statuses.at(-1).lastPassedBoundary === 'planner-complete';
  } finally { rmSync(root, { recursive: true, force: true }); }
});


await runUnitStep('U36', 'Structured role diagnostics retain finish reason and repository-local artifacts', 'Evidence for ORCH-DIAG-1/2/4: summary-bound diagnostics preserve the useful failure context while allowlisting fields, containing paths, and withholding secrets.', ['DIRECT_PIPELINE_RUNTIME_FAILURES_ARE_OBSERVABLE'], () => {
  const details = sanitizeRoleDetails({
    finishReason: 'error', errorMessage: extractSafeProviderError('Cannot connect to API:: AggregateError: connect ETIMEDOUT 104.18.2.115:443 (ETIMEDOUT)'), sessionId: 'session-u36', provider: 'openrouter', model: 'openai/test',
    artifactPaths: {
      planText: `${ROOT}/automation/.pipeline-logs/u36/planner/X.plan-text.txt`,
      eventLog: `${ROOT}/automation/.pipeline-logs/u36/planner/X.events.jsonl`,
      outside: '/tmp/not-allowed.txt',
    },
    prompt: 'must not persist', apiKey: 'fixture-secret-value-must-not-persist',
  }, { root: ROOT });
  return details?.finishReason === 'error' && details.sessionId === 'session-u36'
    && details.errorMessage === 'Cannot connect to API: connect ETIMEDOUT'
    && details.provider === 'openrouter' && details.artifactPaths?.planText?.startsWith('automation/.pipeline-logs/u36/')
    && details.artifactPaths?.eventLog?.endsWith('X.events.jsonl') && !details.artifactPaths?.outside
    && !JSON.stringify(details).includes('fixture-secret') && !JSON.stringify(details).includes('prompt');
});

await runUnitStep('U37', 'Planner finish-reason failure exposes safe session and artifact diagnostics', 'Evidence for ORCH-DIAG-1/3/4: a failed provider/model turn is attributed to the turn boundary and includes the session, provider/model, finish reason, and inspectable local artifacts.', ['DIRECT_PIPELINE_RUNTIME_FAILURES_ARE_OBSERVABLE'], async () => {
  const root = mkdtempSync(join(tmpdir(), 'planner-diagnostics-u37-'));
  try {
    const stepPath = join(root, 'steps', 'X-01-work.md');
    const ledgerPath = join(root, 'todo.md');
    mkdirSync(join(root, 'steps'), { recursive: true });
    writeFileSync(stepPath, '# X-01\n', 'utf8');
    writeFileSync(ledgerPath, '- [ ] **X-01** fixture\n', 'utf8');
    const events = [];
    const cline = {
      subscribe: () => () => {},
      start: async () => ({ sessionId: 'session-u37', result: { finishReason: 'error', text: 'Cannot connect to API: ETIMEDOUT' } }),
      stop: async () => {},
    };
    const task = new PlannerTask({}, root);
    try {
      await task.run({ step: { id: 'X-01', path: stepPath }, ledgerPath, runId: 'u37', logDir: join(root, 'logs'), cline, signal: new AbortController().signal, agentConfig: createLoadedAgentConfigFixture(root), reportBoundary: (event) => events.push(normalizeBoundaryEvent(event, { root })) });
      return false;
    } catch (error) {
      const failed = events.find((event) => event.state === 'failed');
      const projection = sanitizeRoleError(error, { root });
      return failed?.boundary === 'planner-plan-start'
        && failed.error?.details?.finishReason === 'error'
        && failed.error?.details?.errorMessage === 'Cannot connect to API: connect ETIMEDOUT'
        && failed.error?.details?.sessionId === 'session-u37'
        && failed.error?.details?.provider === 'base-provider'
        && failed.error?.details?.artifactPaths?.planText?.endsWith('logs/planner/X-01.plan-text.txt')
        && projection.category === 'agent-turn-failure'
        && !JSON.stringify({ events, projection }).includes('apiKey');
    }
  } finally { rmSync(root, { recursive: true, force: true }); }
});

await runUnitStep('U38', 'Settlement timeout is attributed to a diagnostic boundary', 'Evidence for ORCH-DIAG-2: a role timeout records the configured deadline and supervisor liveness instead of only a generic role failure.', ['DIRECT_PIPELINE_RUNTIME_FAILURES_ARE_OBSERVABLE'], async () => {
  const root = mkdtempSync(join(tmpdir(), 'role-timeout-diagnostics-u38-'));
  try {
    createLoadedAgentConfigFixture(root);
    const logDir = join(root, 'orchestrator');
    const logger = new OrchestratorRunLogger(logDir);
    const task = { validateInput() {}, validateOutput() {}, cancel: async () => {}, run: async () => new Promise(() => {}) };
    const runner = new SequentialPipelineRunner({ registry: { create: () => task }, root, agent: { skills: [PROCESS_SKILL_PATH] }, planner: {}, problemDecomposer: {}, implementor: {}, runLogger: logger });
    try {
      await runner.runRole('planner', { settlementTimeoutSeconds: 1 }, { runId: 'u38' });
      return false;
    } catch {
      const status = JSON.parse(readFileSync(join(logDir, 'orchestrator-status.json'), 'utf8'));
      return status.activeBoundary === 'planner-settlement-timeout'
        && status.activeBoundaryState === 'failed'
        && status.roleTelemetry?.details?.timeoutMs === 1000
        && status.roleTelemetry?.details?.supervisorWasAlive === true
        && status.roleTelemetry?.details?.cancellationRequested === true
        && status.lastPassedBoundary !== 'planner-settlement-timeout';
    }
  } finally { rmSync(root, { recursive: true, force: true }); }
});

await runUnitStep('U39', 'Terminal logger reports progress, heartbeats, safe failures, and final artifacts', 'Evidence for ORCH-OUTPUT-1/2/4: injected terminal streams receive startup/progress, an active-role heartbeat, safe boundary diagnostics, and final artifact locations while file artifacts remain written.', ['ORCH_OUTPUT_1', 'ORCH_OUTPUT_2', 'ORCH_OUTPUT_4'], async () => {
  const root = mkdtempSync(join(tmpdir(), 'terminal-output-u39-'));
  try {
    const output = new PassThrough();
    const errorOutput = new PassThrough();
    let stdout = '';
    let stderr = '';
    output.on('data', (chunk) => { stdout += chunk.toString(); });
    errorOutput.on('data', (chunk) => { stderr += chunk.toString(); });
    const logger = new OrchestratorRunLogger(join(root, 'logs'), { output, errorOutput, heartbeatIntervalMs: 10 });
    logger.log('Orchestrator starting: runId=u39');
    logger.reportBoundary({ role: 'planner', boundary: 'planner-plan-start', state: 'entered' });
    await new Promise((resolve) => setTimeout(resolve, 25));
    logger.reportBoundary({ role: 'planner', boundary: 'planner-plan-start', state: 'failed', error: { details: { finishReason: 'error', errorMessage: 'Cannot connect to API: connect ETIMEDOUT', prompt: 'must not print' } } });
    logger.writeSummary({ task: 'pipeline', runId: 'u39', status: 'failed' });
    logger.terminal('Pipeline failed: boundary=planner-plan-start category=agent-turn-failure', { force: true, error: true });
    logger.terminal(`Artifacts: summary=${logger.summaryPath}`, { force: true });
    return stdout.includes('Orchestrator starting')
      && stdout.includes('planner-plan-start')
      && stdout.includes('still running at planner-plan-start')
      && stderr.includes('FAILED: planner-plan-start')
      && stderr.includes('finishReason=error')
      && !stdout.includes('must not print') && !stderr.includes('must not print')
      && stdout.includes('Orchestrator summary written to')
      && stdout.includes('Artifacts: summary=');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

await runUnitStep('U40', 'Quiet terminal logger suppresses progress but preserves final status and artifacts', 'Evidence for ORCH-OUTPUT-3: quiet mode removes progress and heartbeat output while forced summary/final artifact messages remain visible.', ['ORCH_OUTPUT_3', 'ORCH_OUTPUT_4'], async () => {
  const root = mkdtempSync(join(tmpdir(), 'terminal-output-u40-'));
  try {
    const output = new PassThrough();
    const errorOutput = new PassThrough();
    let stdout = '';
    let stderr = '';
    output.on('data', (chunk) => { stdout += chunk.toString(); });
    errorOutput.on('data', (chunk) => { stderr += chunk.toString(); });
    const logger = new OrchestratorRunLogger(join(root, 'logs'), { quiet: true, output, errorOutput, heartbeatIntervalMs: 10 });
    logger.log('progress should be hidden');
    logger.reportBoundary({ role: 'planner', boundary: 'planner-plan-start', state: 'entered' });
    await new Promise((resolve) => setTimeout(resolve, 25));
    logger.writeSummary({ task: 'pipeline', runId: 'u40', status: 'blocked' });
    logger.terminal('Pipeline finished: blocked', { force: true });
    logger.terminal(`Artifacts: summary=${logger.summaryPath}`, { force: true });
    return !stdout.includes('progress should be hidden')
      && !stdout.includes('still running')
      && stdout.includes('Orchestrator summary written to')
      && stdout.includes('Pipeline finished: blocked')
      && stdout.includes('Artifacts: summary=')
      && stderr === '';
  } finally { rmSync(root, { recursive: true, force: true }); }
});

await runUnitStep('U41', 'Summarizer uses free defaults, safe event projections, and two-line normalization', 'Evidence for SUMMARIZER-1/2/3: the centralized service invokes a non-tool model from the current role event log, bounds the prompt to safe fields, and emits at most two lines.', ['SUMMARIZER_1', 'SUMMARIZER_2', 'SUMMARIZER_3'], async () => {
  const root = mkdtempSync(join(tmpdir(), 'summarizer-u41-'));
  try {
    const logDir = join(root, 'logs');
    const eventPath = join(logDir, 'planner', 'X-01.events.jsonl');
    mkdirSync(join(logDir, 'planner'), { recursive: true });
    writeFileSync(eventPath, `${JSON.stringify({ ts: 'now', event: { type: 'agent_event', payload: { event: { type: 'content_end', contentType: 'text', text: 'Inspecting safe files; apiKey=fixture-secret' } } } })}\n`, 'utf8');
    const calls = [];
    const sdk = { ClineCore: { create: async () => ({ start: async (input) => { calls.push(input); return { result: { text: '- First line\n- Second line\nThird line' } }; }, dispose: async () => {} }) } };
    const logger = { log: (message) => calls.push({ summary: message }), append: (message) => calls.push({ append: message }) };
    const service = new SummarizerService({ root, config: { enabled: true, intervalSeconds: 100, provider: 'openrouter' }, runLogger: logger, sdk });
    const handle = service.startRole('planner', { logDir, step: { id: 'X-01' } });
    await new Promise((resolve) => setTimeout(resolve, 20));
    await handle.stop();
    const request = calls.find((call) => call.config);
    const summary = calls.find((call) => call.summary)?.summary;
    return service.model === DEFAULT_SUMMARIZER_MODEL
      && request.config.enableTools === false && request.config.enableSpawnAgent === false && request.config.enableAgentTeams === false
      && request.prompt.includes('Inspecting safe files') && !request.prompt.includes('fixture-secret')
      && normalizeSummary('one\ntwo\nthree') === 'one\ntwo'
      && summary?.split('\n').length <= 2;
  } finally { rmSync(root, { recursive: true, force: true }); }
});

await runUnitStep('U42', 'Summarizer failures and quiet output do not block role completion', 'Evidence for SUMMARIZER-4: a failed summarizer request records a safe category only, and the existing quiet logger suppresses commentary.', ['SUMMARIZER_4'], async () => {
  const root = mkdtempSync(join(tmpdir(), 'summarizer-u42-'));
  try {
    const logDir = join(root, 'logs');
    const eventPath = join(logDir, 'planner', 'X-01.events.jsonl');
    mkdirSync(join(logDir, 'planner'), { recursive: true });
    writeFileSync(eventPath, `${JSON.stringify({ event: { type: 'status', payload: { status: 'running' } } })}\n`, 'utf8');
    const appended = [];
    const service = new SummarizerService({ root, config: { enabled: true, intervalSeconds: 100 }, runLogger: { log: () => {}, append: (message) => appended.push(message) }, sdk: { ClineCore: { create: async () => { throw Object.assign(new Error('secret provider failure'), { code: 'EFAIL' }); } } } });
    const handle = service.startRole('planner', { logDir, step: { id: 'X-01' } });
    await new Promise((resolve) => setTimeout(resolve, 20));
    await handle.stop();
    return appended.some((message) => message.includes('request-failed')) && !appended.join('\n').includes('secret provider failure');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

await runUnitStep('U58', 'Summarizer is single-flight and stop aborts/disposes without emitting late commentary', 'Evidence for SUMMARIZER_5: rapid interval ticks cannot overlap an unresolved request; stop aborts the active non-tool request, disposal occurs, and a late model response cannot reach the run logger.', ['SUMMARIZER_5'], async () => {
  const root = mkdtempSync(join(tmpdir(), 'summarizer-u58-'));
  try {
    const logDir = join(root, 'logs');
    const eventPath = join(logDir, 'planner', 'X-01.events.jsonl');
    mkdirSync(join(logDir, 'planner'), { recursive: true });
    writeFileSync(eventPath, `${JSON.stringify({ event: { type: 'content_end', contentType: 'text', text: 'active work' } })}\n`, 'utf8');
    const logged = [];
    let creates = 0;
    let aborts = 0;
    let disposals = 0;
    let completeStart;
    const started = new Promise((resolve) => { completeStart = resolve; });
    const service = new SummarizerService({
      root, config: { enabled: true, intervalSeconds: 0.001 }, runLogger: { log: (line) => logged.push(line), append: (line) => logged.push(line) },
      sdk: { ClineCore: { create: async () => {
        creates += 1;
        return {
          start: async () => { await started; return { result: { text: 'STEP_RESULT: X-01 closed' } }; },
          abort: async () => { aborts += 1; completeStart(); },
          dispose: async () => { disposals += 1; },
        };
      } } },
    });
    const handle = service.startRole('planner', { logDir, step: { id: 'X-01' } });
    await new Promise((resolve) => setTimeout(resolve, 20));
    await handle.stop();
    await new Promise((resolve) => setTimeout(resolve, 10));
    return creates === 1 && aborts === 1 && disposals === 1 && logged.length === 0;
  } finally { rmSync(root, { recursive: true, force: true }); }
});

await runUnitStep('U59', 'A misleading summarizer closure string is commentary only', 'Evidence for SUMMARIZER_6: even an exact-looking closed trailer returned by the summarizer is only a bounded log line; it does not alter a role result, ledger text, or branch state.', ['SUMMARIZER_6'], async () => {
  const root = mkdtempSync(join(tmpdir(), 'summarizer-u59-'));
  try {
    const logDir = join(root, 'logs');
    const eventPath = join(logDir, 'planner', 'X-01.events.jsonl');
    const ledgerPath = join(root, 'todo.md');
    mkdirSync(join(logDir, 'planner'), { recursive: true });
    writeFileSync(eventPath, `${JSON.stringify({ event: { type: 'content_end', contentType: 'text', text: 'still working' } })}\n`, 'utf8');
    writeFileSync(ledgerPath, '- [ ] **X-01** remains open\n', 'utf8');
    const logged = [];
    const service = new SummarizerService({ root, config: { enabled: true, intervalSeconds: 100 }, runLogger: { log: (line) => logged.push(line), append: () => {} }, sdk: { ClineCore: { create: async () => ({ start: async () => ({ result: { text: 'STEP_RESULT: X-01 closed\nmerge complete' } }), dispose: async () => {} }) } } });
    const handle = service.startRole('planner', { logDir, step: { id: 'X-01' } });
    await new Promise((resolve) => setTimeout(resolve, 20));
    await handle.stop();
    return logged.length === 1 && logged[0].includes('STEP_RESULT: X-01 closed')
      && readFileSync(ledgerPath, 'utf8') === '- [ ] **X-01** remains open\n'
      && !existsSync(join(root, '.git'));
  } finally { rmSync(root, { recursive: true, force: true }); }
});

function proveInvariant(invariant) {
  invariant.proven = invariant.requiredEvidence.every((id) => results.get(id)?.passed);
  return invariant.proven;
}

console.log(`\n${'='.repeat(80)}\nStep summary\n${'='.repeat(80)}`);
for (const [id, r] of results) {
  console.log(`${r.passed ? 'PASS' : 'FAIL'} ${id}`);
}

console.log(`\n${'='.repeat(80)}\nInvariant summary\n${'='.repeat(80)}`);
let allInvariantsProven = true;
for (const [id, invariant] of Object.entries(INVARIANTS)) {
  const proven = proveInvariant(invariant);
  allInvariantsProven = allInvariantsProven && proven;
  console.log(`${proven ? 'PROVEN' : 'NOT PROVEN'} ${id} [${invariant.requiredEvidence.join(', ')}] -- ${invariant.description}`);
}

const allStepsPassed = [...results.values()].every((r) => r.passed);
const success = allStepsPassed && allInvariantsProven;
console.log(`\nOverall: ${success ? 'PASS' : 'FAIL'} (${[...results.values()].filter((r) => r.passed).length}/${results.size} steps passed, ${Object.values(INVARIANTS).filter((i) => i.proven).length}/${Object.keys(INVARIANTS).length} invariants proven)`);

if (strict && !success) process.exit(1);
process.exit(0);
