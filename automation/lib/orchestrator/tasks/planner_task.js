import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { PromptBuilder } from '../../prompt_builder.js';
import { loadSdk } from '../../sdk_loader.js';
import { createClineClient } from '../../cline_sdk_client.js';
import { describeLoadedSkills, renderLoadedSkills } from '../agent_config.js';
import { HANDOFF_ARTIFACT_KINDS, HANDOFF_ARTIFACT_VERSION, describeTextArtifact, validatePlannerMemoryDumpManifest, writeJsonArtifact } from '../handoff_artifacts.js';
import { AgenticTaskAdapter } from '../agentic_task_adapter.js';
import { extractSafeProviderError } from '../role_telemetry.js';
import { RoleEventLogger, roleEventLogPaths } from '../role_event_logger.js';

function assert(condition, message) {
  if (!condition) throw new Error(`PlannerTask: ${message}`);
}

function emptyTokens() {
  return { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, costUsd: 0 };
}

/**
 * Direct planner role. It runs exactly the plan and memory-dump turns, then
 * persists a verified handoff manifest for the decomposer. It deliberately
 * never starts an ACT-mode session, edits the checkout, or closes a ledger.
 */
export class PlannerTask extends AgenticTaskAdapter {
  static taskName() {
    return 'planner';
  }

  constructor(taskConfig, root) {
    super(taskConfig, root);
    this.cline = null;
    this.activeSessionId = null;
  }

  describeForPrompt() {
    return `planner for ${this.taskConfig.stepsDir ?? this.taskConfig.stepsGlob ?? 'a selected step'}`;
  }

  validateInput(context) {
    assert(context && typeof context === 'object', 'context is required.');
    assert(context.signal instanceof AbortSignal, 'context.signal must be an AbortSignal.');
    assert(context.step && typeof context.step === 'object', 'context.step is required.');
    assert(typeof context.step.id === 'string' && context.step.id, 'context.step.id is required.');
    assert(typeof context.step.path === 'string' && context.step.path, 'context.step.path is required.');
    assert(typeof context.ledgerPath === 'string' && context.ledgerPath, 'context.ledgerPath is required.');
    assert(typeof context.runId === 'string' && context.runId, 'context.runId is required.');
    assert(typeof context.logDir === 'string' && context.logDir, 'context.logDir is required.');
    assert(context.agentConfig && Array.isArray(context.agentConfig.skills), 'context.agentConfig with loaded skills is required.');
  }

  validateOutput(result) {
    assert(result?.status === 'completed', 'successful result must have status "completed".');
    validatePlannerMemoryDumpManifest(this.root, result.manifest);
  }

  makePromptBuilder(context) {
    if (context.promptBuilder) return context.promptBuilder;
    return new PromptBuilder({
      root: this.root,
      runLabel: context.runLabel ?? this.taskConfig.runLabel ?? 'automation pipeline',
      todoPath: context.ledgerPath,
      skills: context.agentConfig.skills.map((skill) => skill.configuredPath),
      closingGates: [],
      resultTrailerTag: 'STEP_RESULT',
    });
  }

  async createCline(context) {
    if (context.cline) return { cline: context.cline, disposeWhenDone: false };
    const sdk = context.sdk ?? await loadSdk((message) => { throw new Error(message); });
    return {
      cline: await createClineClient(sdk, { clientName: 'automation-planner', backendMode: 'local' }),
      disposeWhenDone: true,
    };
  }

  async run(context) {
    this.validateInput(context);
    const { step, signal } = context;
    const promptBuilder = this.makePromptBuilder(context);
    const roleDir = join(context.logDir, 'planner');
    const base = join(roleDir, step.id);
    mkdirSync(roleDir, { recursive: true });
    let disposeWhenDone = false;
    const eventPaths = roleEventLogPaths(roleDir, `${step.id}.events.jsonl`);
    const eventLogger = new RoleEventLogger({ root: this.root, ...eventPaths, runId: context.runId, role: 'planner', stepId: step.id });
    let roleStatus = 'partial';
    let usageUnsubscribe = null;
    const tokens = emptyTokens();
    try {
      this.reportBoundary(context, { boundary: 'planner-sdk-create', state: 'entered' });
      const created = await this.createCline(context);
      this.cline = created.cline;
      disposeWhenDone = created.disposeWhenDone;
      this.reportBoundary(context, { boundary: 'planner-sdk-create', state: 'passed' });
      this.reportBoundary(context, { boundary: 'planner-subscribe', state: 'entered' });
      eventLogger.attach(this.cline);
      usageUnsubscribe = this.cline.subscribe?.((event) => {
        const usage = event?.type === 'agent_event' && event.payload?.event?.type === 'usage' ? event.payload.event : null;
        if (!usage) return;
        tokens.input += usage.inputTokens ?? 0;
        tokens.output += usage.outputTokens ?? 0;
        tokens.cacheRead += usage.cacheReadTokens ?? 0;
        tokens.cacheWrite += usage.cacheWriteTokens ?? 0;
        tokens.costUsd += typeof usage.cost === 'number' ? usage.cost : 0;
      });
      this.reportBoundary(context, { boundary: 'planner-subscribe', state: 'passed' });
      if (signal.aborted) throw new Error('planner cancelled before the plan turn started.');
      this.reportBoundary(context, { boundary: 'planner-plan-start', state: 'entered' });
      const start = await this.cline.start({
        prompt: `${renderLoadedSkills(context.agentConfig.skills)}\n\n${promptBuilder.buildPlanPrompt(step)}`,
        config: {
          providerId: context.agentConfig.provider,
          apiKey: context.agentConfig.apiKey,
          modelId: context.agentConfig.model,
          ...(context.agentConfig.thinking ? { reasoningEffort: context.agentConfig.thinking } : {}),
          systemPrompt: 'You are Cline, an AI coding agent working autonomously on one pipeline planning step.',
          mode: 'plan', cwd: this.root, workspaceRoot: this.root,
          enableTools: true, enableSpawnAgent: false, enableAgentTeams: false,
        },
        interactive: true,
      });
      this.activeSessionId = start.sessionId;
      const planFinishReason = start.result?.finishReason;
      const planText = start.result?.text ?? '';
      const planTextPath = `${base}.plan-text.txt`;
      writeFileSync(planTextPath, planText, 'utf8');
      if (planFinishReason !== 'completed') {
        const error = new Error(`PlannerTask: plan turn finishReason was \"${planFinishReason ?? 'unknown'}\", not \"completed\".`);
        error.diagnostics = { finishReason: planFinishReason ?? 'unknown', errorMessage: extractSafeProviderError(planText), sessionId: start.sessionId ?? null, provider: context.agentConfig.provider, model: context.agentConfig.model, artifactPaths: { planText: planTextPath, eventLog: eventPaths.path, eventLogMetadata: eventPaths.metadataPath } };
        throw error;
      }
      this.reportBoundary(context, { boundary: 'planner-plan-start', state: 'passed', details: { finishReason: planFinishReason, sessionId: start.sessionId, provider: context.agentConfig.provider, model: context.agentConfig.model, artifactPaths: { planText: planTextPath, eventLog: eventPaths.path, eventLogMetadata: eventPaths.metadataPath } } });
      if (signal.aborted) throw new Error('planner cancelled before the memory-dump turn started.');
      this.reportBoundary(context, { boundary: 'planner-memory-dump-send', state: 'entered' });
      const dump = await this.cline.send({ sessionId: this.activeSessionId, prompt: `${renderLoadedSkills(context.agentConfig.skills)}\n\n${promptBuilder.buildMemoryDumpPrompt(step)}`, mode: 'plan' });
      this.reportBoundary(context, { boundary: 'planner-memory-dump-send', state: 'passed' });
      const memoryDumpFinishReason = dump?.finishReason;
      const memoryDumpText = dump?.text ?? '';
      const memoryDumpPath = `${base}.plan-memory-dump.md`;
      writeFileSync(memoryDumpPath, memoryDumpText, 'utf8');
      if (memoryDumpFinishReason !== 'completed') {
        const error = new Error(`PlannerTask: memory-dump turn finishReason was \"${memoryDumpFinishReason ?? 'unknown'}\", not \"completed\".`);
        error.diagnostics = { finishReason: memoryDumpFinishReason ?? 'unknown', errorMessage: extractSafeProviderError(memoryDumpText), sessionId: this.activeSessionId, provider: context.agentConfig.provider, model: context.agentConfig.model, artifactPaths: { memoryDump: memoryDumpPath, eventLog: eventPaths.path, eventLogMetadata: eventPaths.metadataPath } };
        throw error;
      }
      if (signal.aborted) throw new Error('planner cancelled after the memory-dump turn.');
      roleStatus = 'complete';
      const eventLog = eventLogger.close(roleStatus);
      const manifest = {
        artifactVersion: HANDOFF_ARTIFACT_VERSION,
        kind: HANDOFF_ARTIFACT_KINDS.PLANNER_MEMORY_DUMP,
        generatingRole: 'planner',
        status: 'completed',
        runId: context.runId,
        generatedAt: new Date().toISOString(),
        step: { id: step.id, path: step.path, ledgerPath: context.ledgerPath },
        plan: describeTextArtifact(this.root, planTextPath),
        memoryDump: describeTextArtifact(this.root, memoryDumpPath),
        eventLog,
        sessions: { planSessionId: this.activeSessionId, planFinishReason, memoryDumpFinishReason },
        tokens,
        agent: { provider: context.agentConfig.provider, model: context.agentConfig.model, thinking: context.agentConfig.thinking, skills: describeLoadedSkills(context.agentConfig.skills) },
      };
      this.reportBoundary(context, { boundary: 'planner-manifest-write', state: 'entered' });
      const manifestPath = writeJsonArtifact(this.root, `${base}.planner-memory-dump.json`, manifest);
      this.reportBoundary(context, { boundary: 'planner-manifest-write', state: 'passed' });
      return { status: 'completed', manifestPath, manifest };
    } catch (error) {
      this.reportFailure(context, error);
      throw error;
    } finally {
      this.reportBoundary(context, { boundary: 'planner-cleanup', state: 'entered' });
      usageUnsubscribe?.();
      eventLogger.close(roleStatus);
      if (this.activeSessionId) await this.cline?.stop?.(this.activeSessionId).catch(() => {});
      if (disposeWhenDone) await this.cline?.dispose?.('planner role finished').catch(() => {});
      this.cline = null;
      this.activeSessionId = null;
      this.reportBoundary(context, { boundary: 'planner-cleanup', state: 'passed' });
    }
  }

  async cancel(reason) {
    if (this.cline && this.activeSessionId) await this.cline.abort?.(this.activeSessionId, reason).catch(() => {});
  }
}
