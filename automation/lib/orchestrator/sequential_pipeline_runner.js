import { readFileSync } from 'node:fs';

import { InProcessTaskSupervisor } from './in_process_task_supervisor.js';
import { assertHandoffContext, readJsonArtifact, validateActMemoryDumpManifest, validateImplementorAllocationManifest, validateImplementorResultManifest, validatePlannerMemoryDumpManifest } from './handoff_artifacts.js';
import { resolveAgentConfig } from './agent_config.js';
import { normalizeBoundaryEvent } from './role_telemetry.js';
import { StepBranchWorkspace } from './step_branch_workspace.js';

function assert(condition, message) {
  if (!condition) throw new Error(`SequentialPipelineRunner: ${message}`);
}

function ledgerRowChecked(ledgerPath, stepId) {
  const escaped = stepId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^- \\[x\\] \\*\\*${escaped}\\b`, 'mi').test(readFileSync(ledgerPath, 'utf8'));
}

/** Runs direct planner/decomposer/implementor roles one at a time in one checkout. */
export class SequentialPipelineRunner {
  constructor({ registry, root, agent = {}, planner, problemDecomposer, implementor, roleContext = {}, defaultProviderSettings = {}, runLogger = null, summarizer = null }) {
    this.registry = registry;
    this.root = root;
    this.agentConfig = agent;
    this.plannerConfig = planner;
    this.problemDecomposerConfig = problemDecomposer;
    this.implementorConfig = implementor;
    this.roleContext = roleContext;
    this.defaultProviderSettings = defaultProviderSettings;
    this.runLogger = runLogger;
    this.summarizer = summarizer;
    this.activeSupervisor = null;
  }

  async runRole(name, config, context) {
    const task = this.registry.create(name, config, this.root);
    let lastPassedBoundary = null;
    let lastFailureTelemetry = null;
    const reportBoundary = (event) => {
      const telemetry = { ...normalizeBoundaryEvent(event, { root: this.root }), role: name };
      if (telemetry.state === 'passed' && !lastFailureTelemetry) lastPassedBoundary = telemetry.boundary;
      if (telemetry.state === 'failed' && !lastFailureTelemetry) lastFailureTelemetry = telemetry;
      this.runLogger?.writeStatus({
        task: 'pipeline', runId: context.runId, phase: telemetry.state === 'failed' ? 'failed' : 'running',
        activeRole: name, activeBoundary: telemetry.boundary, activeBoundaryState: telemetry.state,
        lastPassedBoundary, roleTelemetry: telemetry,
      });
      this.runLogger?.reportBoundary(telemetry);
    };
    reportBoundary({ boundary: `${name}-dispatch`, state: 'entered' });
    let agentConfig;
    try {
      reportBoundary({ boundary: `${name}-agent-config`, state: 'entered' });
      agentConfig = resolveAgentConfig({ root: this.root, base: this.agentConfig, stage: config.agent ?? {}, defaultProviderSettings: this.defaultProviderSettings });
      reportBoundary({ boundary: `${name}-agent-config`, state: 'passed' });
    } catch (error) {
      reportBoundary({ boundary: `${name}-agent-config`, state: 'failed', error });
      const failure = new Error(`${name} agent configuration failed.`);
      failure.roleTelemetry = lastFailureTelemetry;
      throw failure;
    }
    const supervisor = new InProcessTaskSupervisor(task, { ...this.roleContext, ...context, agentConfig, reportBoundary });
    const summarizerHandle = this.summarizer?.startRole(name, context);
    try {
      this.activeSupervisor = supervisor;
      supervisor.start();
      const exit = await supervisor.waitForExit(config.settlementTimeoutSeconds === undefined ? undefined : config.settlementTimeoutSeconds * 1_000);
      this.activeSupervisor = null;
      if (exit.timedOut) {
        const timeoutMs = config.settlementTimeoutSeconds === undefined ? null : config.settlementTimeoutSeconds * 1_000;
        const supervisorWasAlive = supervisor.isAlive();
        supervisor.signal('SIGINT', `${name} settlement timeout`);
        const failure = new Error(`${name} did not settle before the direct-role wait timeout.`);
        failure.diagnostics = { timeoutMs, settlementTimeoutSeconds: config.settlementTimeoutSeconds ?? null, supervisorWasAlive, cancellationRequested: true };
        reportBoundary({ boundary: `${name}-settlement-timeout`, state: 'failed', error: failure, details: failure.diagnostics });
        failure.roleTelemetry = lastFailureTelemetry ?? this.runLogger?.status?.roleTelemetry;
        throw failure;
      }
      if (exit.code !== 0) {
        const failure = new Error(exit.error ?? `${name} failed.`);
        failure.diagnostics = { exitCode: exit.code ?? null, signal: exit.signal ?? null, supervisorAlive: supervisor.isAlive() };
        reportBoundary({ boundary: `${name}-exit`, state: 'failed', error: failure, details: failure.diagnostics });
        failure.roleTelemetry = lastFailureTelemetry ?? this.runLogger?.status?.roleTelemetry;
        throw failure;
      }
      const eventLog = exit.result?.manifest?.eventLog;
      if (eventLog) this.runLogger?.writeRoleEventLog(name, eventLog);
      reportBoundary({ boundary: `${name}-complete`, state: 'passed' });
      return exit.result;
    } finally {
      await summarizerHandle?.stop?.();
      this.activeSupervisor = null;
    }
  }

  async runStep({ step, ledgerPath, runId, logDir }) {
    assert(step?.id && step?.path, 'step.id and step.path are required.');
    const ledgerWasChecked = ledgerRowChecked(ledgerPath, step.id);
    const workspace = new StepBranchWorkspace({ root: this.root, stepId: step.id, runLogger: this.runLogger });
    workspace.start();
    let plannerManifest = null;
    let allocation = null;
    const results = [];
    try {
      const plannerResult = await this.runRole('planner', this.plannerConfig, { step, ledgerPath, runId, logDir });
      plannerManifest = validatePlannerMemoryDumpManifest(this.root, plannerResult.manifest ?? readJsonArtifact(this.root, plannerResult.manifestPath));
      assertHandoffContext(this.root, plannerManifest, { runId, step, name: 'planner handoff' });
      const decompositionResult = await this.runRole('problem_decomposer', this.problemDecomposerConfig, { plannerManifest, runId, logDir });
      allocation = validateImplementorAllocationManifest(this.root, decompositionResult.manifest ?? readJsonArtifact(this.root, decompositionResult.manifestPath), this.problemDecomposerConfig);
      assertHandoffContext(this.root, allocation, { runId, step, sourceMemoryDump: plannerManifest.memoryDump, name: 'implementor allocation' });
      for (const pkg of [...allocation.packages].sort((a, b) => a.sequence - b.sequence)) {
        assert(pkg.dependsOn.every((id) => results.some((result) => result.manifest.package.id === id && result.status === 'completed')), `package ${pkg.id} has an unsatisfied dependency.`);
        const actMemoryDumpManifest = validateActMemoryDumpManifest(this.root, readJsonArtifact(this.root, pkg.actMemoryDumpManifestPath), this.problemDecomposerConfig);
        assertHandoffContext(this.root, actMemoryDumpManifest, { runId, step, package: pkg, name: 'ACT memory dump' });
        const result = await this.runRole('implementor', this.implementorConfig, { actMemoryDumpManifest, runId, logDir });
        const validated = validateImplementorResultManifest(this.root, result.manifest ?? readJsonArtifact(this.root, result.manifestPath));
        assertHandoffContext(this.root, validated, { runId, step, package: pkg, name: 'implementor result' });
        results.push({ ...result, manifest: validated });
        if (result.status !== 'completed') {
          const partialCommit = workspace.preservePartialAndRestore();
          return { status: 'blocked', plannerManifest, allocation, implementors: results, stepBranch: workspace.describe(), partialCommit };
        }
      }
      const finalResult = results.at(-1)?.manifest;
      const closed = !ledgerWasChecked && finalResult?.package.finalizesStep && finalResult.trailerResult === 'closed' && ledgerRowChecked(ledgerPath, step.id);
      if (!closed) {
        const partialCommit = workspace.preservePartialAndRestore();
        return { status: 'blocked', plannerManifest, allocation, implementors: results, stepBranch: workspace.describe(), partialCommit };
      }
      const mergeCommit = workspace.mergeCompleted();
      return { status: 'closed', plannerManifest, allocation, implementors: results, stepBranch: workspace.describe(), mergeCommit };
    } catch (error) {
      if (workspace.active) {
        try {
          const partialCommit = workspace.preservePartialAndRestore();
          error.stepBranch = workspace.describe();
          error.partialCommit = partialCommit;
        } catch (recoveryError) {
          this.runLogger?.logError(`Step branch recovery failed: branch=${workspace.branchName ?? 'unknown'}`);
          error.stepBranchRecoveryError = recoveryError instanceof Error ? recoveryError.message : String(recoveryError);
        }
      }
      throw error;
    }
  }

  cancel(reason = 'pipeline cancelled') {
    this.activeSupervisor?.signal('SIGINT', reason);
  }
}