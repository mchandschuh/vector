import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { RESULT_TRAILER_TAG } from '../../config.js';
import { loadSdk } from '../../sdk_loader.js';
import { createClineClient } from '../../cline_sdk_client.js';
import { describeLoadedSkills, renderLoadedSkills } from '../agent_config.js';
import { HANDOFF_ARTIFACT_KINDS, HANDOFF_ARTIFACT_VERSION, describeTextArtifact, validateActMemoryDumpManifest, validateImplementorResultManifest, writeJsonArtifact } from '../handoff_artifacts.js';
import { AgenticTaskAdapter } from '../agentic_task_adapter.js';
import { extractSafeProviderError } from '../role_telemetry.js';
import { RoleEventLogger, roleEventLogPaths } from '../role_event_logger.js';

function assert(condition, message) {
  if (!condition) throw new Error(`ImplementorTask: ${message}`);
}

function extractTrailer(text, stepId) {
  const match = new RegExp(`${RESULT_TRAILER_TAG}:\\s*(\\S+)\\s+(closed|blocked)`, 'i').exec(text);
  return match && match[1].toUpperCase() === stepId.toUpperCase() ? match[2].toLowerCase() : undefined;
}

/** Direct ACT-only role for exactly one decomposed work package. */
export class ImplementorTask extends AgenticTaskAdapter {
  static taskName() {
    return 'implementor';
  }

  constructor(taskConfig, root) {
    super(taskConfig, root);
    this.cline = null;
    this.activeSessionId = null;
  }

  describeForPrompt() {
    return 'sequential ACT implementor';
  }

  validateInput(context) {
    assert(context?.signal instanceof AbortSignal, 'context.signal must be an AbortSignal.');
    assert(context?.actMemoryDumpManifest, 'context.actMemoryDumpManifest is required.');
    assert(typeof context.logDir === 'string' && context.logDir, 'context.logDir is required.');
    assert(typeof context.runId === 'string' && context.runId, 'context.runId is required.');
    assert(context.agentConfig && Array.isArray(context.agentConfig.skills), 'context.agentConfig with loaded skills is required.');
  }

  validateOutput(result) {
    assert(result?.manifest, 'result.manifest is required.');
    validateImplementorResultManifest(this.root, result.manifest);
  }

  buildPrompt(manifest, agentConfig) {
    const handoff = readFileSync(manifest.memoryDump.path, 'utf8');
    const completionRule = manifest.package.finalizesStep
      ? `You are the final package. Run the required evidence, update the task dossier and ledger only if it passes, make the scoped final commit, and end with exactly "${RESULT_TRAILER_TAG}: ${manifest.step.id} <closed|blocked>".`
      : `You are an intermediate package. Do NOT update the ledger checkbox, do NOT make the final step-closing commit, and do NOT emit "${RESULT_TRAILER_TAG}: ${manifest.step.id} closed". End with a concise package handoff or blocker for the next sequential implementor.`;
    return [
      renderLoadedSkills(agentConfig.skills),
      '',
      `You are the ACT implementor for package ${manifest.package.id} of step ${manifest.step.id}.`,
      `Objective: ${manifest.package.objective}`,
      completionRule,
      'Re-read current repository state before acting because preceding packages may have changed the shared checkout.',
      '',
      '--- APPROVED PACKAGE HANDOFF ---',
      handoff,
      '--- END APPROVED PACKAGE HANDOFF ---',
    ].join('\n');
  }

  async run(context) {
    this.validateInput(context);
    const manifest = validateActMemoryDumpManifest(this.root, context.actMemoryDumpManifest, this.taskConfig);
    const roleDir = join(context.logDir, 'implementor', manifest.step.id, manifest.package.id);
    mkdirSync(roleDir, { recursive: true });
    if (context.signal.aborted) throw new Error('implementor cancelled before ACT started.');
    const eventPaths = roleEventLogPaths(roleDir);
    const eventLogger = new RoleEventLogger({ root: this.root, ...eventPaths, runId: context.runId, role: 'implementor', stepId: manifest.step.id, packageId: manifest.package.id });
    let roleStatus = 'partial';
    let disposeWhenDone = false;
    try {
      this.reportBoundary(context, { boundary: 'implementor-sdk-create', state: 'entered' });
      if (context.cline) this.cline = context.cline;
      else {
        const sdk = context.sdk ?? await loadSdk((message) => { throw new Error(message); });
        this.cline = await createClineClient(sdk, { clientName: 'automation-implementor', backendMode: 'local' });
        disposeWhenDone = true;
      }
      this.reportBoundary(context, { boundary: 'implementor-sdk-create', state: 'passed' });
      eventLogger.attach(this.cline);
      this.reportBoundary(context, { boundary: 'implementor-act-start', state: 'entered' });
      const started = await this.cline.start({
        prompt: this.buildPrompt(manifest, context.agentConfig),
        config: {
          providerId: context.agentConfig.provider,
          apiKey: context.agentConfig.apiKey,
          modelId: context.agentConfig.model,
          ...(context.agentConfig.thinking ? { reasoningEffort: context.agentConfig.thinking } : {}),
          systemPrompt: 'You are Cline, an AI coding agent working autonomously on one pipeline implementation package.',
          mode: 'act', cwd: this.root, workspaceRoot: this.root,
          enableTools: true, enableSpawnAgent: false, enableAgentTeams: false,
        },
        interactive: false,
      });
      this.activeSessionId = started.sessionId;
      const actFinishReason = started.result?.finishReason;
      const actText = started.result?.text ?? '';
      const actTextPath = join(roleDir, 'act-text.txt');
      writeFileSync(actTextPath, actText, 'utf8');
      if (actFinishReason !== 'completed') {
        const error = new Error(`ImplementorTask: ACT finishReason was \"${actFinishReason ?? 'unknown'}\", not \"completed\".`);
        error.diagnostics = { finishReason: actFinishReason ?? 'unknown', errorMessage: extractSafeProviderError(actText), sessionId: started.sessionId ?? null, provider: context.agentConfig.provider, model: context.agentConfig.model, artifactPaths: { actText: actTextPath, eventLog: eventPaths.path, eventLogMetadata: eventPaths.metadataPath } };
        throw error;
      }
      this.reportBoundary(context, { boundary: 'implementor-act-start', state: 'passed', details: { finishReason: actFinishReason, sessionId: started.sessionId, provider: context.agentConfig.provider, model: context.agentConfig.model, artifactPaths: { actText: actTextPath, eventLog: eventPaths.path, eventLogMetadata: eventPaths.metadataPath } } });
      const trailerResult = extractTrailer(actText, manifest.step.id);
      if (manifest.package.finalizesStep) assert(trailerResult, `final package must emit a ${RESULT_TRAILER_TAG} trailer.`);
      if (!manifest.package.finalizesStep) assert(trailerResult !== 'closed', 'intermediate package emitted an unauthorized closed trailer.');
      roleStatus = 'complete';
      const eventLog = eventLogger.close(roleStatus);
      const resultManifest = {
        artifactVersion: HANDOFF_ARTIFACT_VERSION, kind: HANDOFF_ARTIFACT_KINDS.IMPLEMENTOR_RESULT,
        generatingRole: 'implementor', status: trailerResult === 'blocked' ? 'blocked' : 'completed', runId: context.runId,
        step: manifest.step, package: manifest.package,
        session: { actSessionId: this.activeSessionId, actFinishReason }, trailerResult, eventLog,
        actText: describeTextArtifact(this.root, actTextPath),
        agent: { provider: context.agentConfig.provider, model: context.agentConfig.model, thinking: context.agentConfig.thinking, skills: describeLoadedSkills(context.agentConfig.skills) },
      };
      this.reportBoundary(context, { boundary: 'implementor-manifest-write', state: 'entered' });
      const resultManifestPath = writeJsonArtifact(this.root, join(roleDir, 'implementor-result.json'), resultManifest);
      this.reportBoundary(context, { boundary: 'implementor-manifest-write', state: 'passed' });
      return { status: resultManifest.status, manifestPath: resultManifestPath, manifest: resultManifest };
    } catch (error) {
      this.reportFailure(context, error);
      throw error;
    } finally {
      this.reportBoundary(context, { boundary: 'implementor-cleanup', state: 'entered' });
      eventLogger.close(roleStatus);
      if (this.activeSessionId) await this.cline?.stop?.(this.activeSessionId).catch(() => {});
      if (disposeWhenDone) await this.cline?.dispose?.('implementor role finished').catch(() => {});
      this.activeSessionId = null;
      this.cline = null;
      this.reportBoundary(context, { boundary: 'implementor-cleanup', state: 'passed' });
    }
  }

  async cancel(reason) {
    if (this.cline && this.activeSessionId) await this.cline.abort?.(this.activeSessionId, reason).catch(() => {});
  }
}