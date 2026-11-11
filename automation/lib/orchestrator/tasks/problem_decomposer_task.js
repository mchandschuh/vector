import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { loadSdk } from '../../sdk_loader.js';
import { createClineClient } from '../../cline_sdk_client.js';
import { describeLoadedSkills, renderLoadedSkills } from '../agent_config.js';
import { HANDOFF_ARTIFACT_KINDS, HANDOFF_ARTIFACT_VERSION, describeTextArtifact, readJsonArtifact, validateImplementorAllocationManifest, validatePlannerMemoryDumpManifest, writeJsonArtifact } from '../handoff_artifacts.js';
import { AgenticTaskAdapter } from '../agentic_task_adapter.js';
import { extractSafeProviderError } from '../role_telemetry.js';
import { RoleEventLogger, roleEventLogPaths } from '../role_event_logger.js';

function assert(condition, message) {
  if (!condition) throw new Error(`ProblemDecomposerTask: ${message}`);
}

function parseAllocation(text) {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  const source = (fenced?.[1] ?? text).trim();
  try {
    return JSON.parse(source);
  } catch (error) {
    throw new Error(`ProblemDecomposerTask: decomposer did not return valid JSON (${error instanceof Error ? error.message : String(error)}).`);
  }
}

/**
 * Read-only semantic decomposer. It receives a verified planner handoff and
 * creates one bounded ACT handoff per allocation package. Small plans bypass
 * the model deterministically; large plans require a structurally valid JSON
 * allocation from a tools-disabled session.
 */
export class ProblemDecomposerTask extends AgenticTaskAdapter {
  static taskName() {
    return 'problem_decomposer';
  }

  constructor(taskConfig, root) {
    super(taskConfig, root);
    this.cline = null;
    this.activeSessionId = null;
  }

  describeForPrompt() {
    return `problem decomposer (threshold=${this.taskConfig.thresholdBytes ?? 'required'} UTF-8 bytes)`;
  }

  validateInput(context) {
    assert(context?.signal instanceof AbortSignal, 'context.signal must be an AbortSignal.');
    assert(context?.plannerManifest, 'context.plannerManifest is required.');
    assert(typeof context.logDir === 'string' && context.logDir, 'context.logDir is required.');
    assert(typeof context.runId === 'string' && context.runId, 'context.runId is required.');
    assert(context.agentConfig && Array.isArray(context.agentConfig.skills), 'context.agentConfig with loaded skills is required.');
    assert(Number.isSafeInteger(this.taskConfig.thresholdBytes) && this.taskConfig.thresholdBytes > 0, 'taskConfig.thresholdBytes must be a positive safe integer.');
    assert(Number.isSafeInteger(this.taskConfig.maxImplementors) && this.taskConfig.maxImplementors > 0, 'taskConfig.maxImplementors must be a positive safe integer.');
    assert(Number.isSafeInteger(this.taskConfig.maxActMemoryDumpBytes) && this.taskConfig.maxActMemoryDumpBytes > 0, 'taskConfig.maxActMemoryDumpBytes must be a positive safe integer.');
  }

  validateOutput(result) {
    assert(result?.status === 'completed', 'successful result must have status "completed".');
    validateImplementorAllocationManifest(this.root, result.manifest, this.taskConfig);
  }

  buildPrompt(plannerManifest, agentConfig) {
    const dump = readFileSync(plannerManifest.memoryDump.path, 'utf8');
    return [
      renderLoadedSkills(agentConfig.skills),
      '',
      'You are a read-only problem decomposer. Do not edit files, run commands, mutate Git, update ledgers, or implement work.',
      '',
      `Split the plan memory dump for step \`${plannerManifest.step.id}\` into the **fewest semantically coherent, sequential implementor packages** needed to preserve all material plan requirements.`,
      '',
      'Rules:',
      '',
      '* Each package must be actionable using its own `handoffMarkdown` plus the `handoffMarkdown` of packages listed in `dependsOn`.',
      '* `dependsOn` represents prior package context the implementor requires to correctly implement the current package. Do not repeat that context unnecessarily in the current handoff.',
      '* Split on implementation/context-dependency boundaries, not arbitrary size or file boundaries.',
      '* Preserve planner requirements, terminology, paths, constraints, uncertainty, and acceptance criteria. Do not invent or silently omit material requirements.',
      '* Order prerequisites before dependents.',
      '* `dependsOn` may reference only earlier packages and should contain only the minimal prior packages whose handoff context is required.',
      `* Use stable IDs: \`${plannerManifest.step.id}-p01\`, \`${plannerManifest.step.id}-p02\`, ....`,
      `* Use no more than the configured maximum package count (${this.taskConfig.maxImplementors}).`,
      `* Each decoded \`handoffMarkdown\` should be at most ${this.taskConfig.maxActMemoryDumpBytes} UTF-8 bytes. Compress wording or split semantically before exceeding it. Never truncate requirements or JSON.`,
      '* Intermediate packages must not close the step/ledger or perform the final step-level commit.',
      '* Exactly one package must have `finalizesStep=true`; it must be last. All earlier packages must have `finalizesStep=false`.',
      '* The final package owns any remaining integration, verification, and step finalization.',
      '',
      'Each `handoffMarkdown` should contain only the context newly required for that package, including as applicable:',
      '',
      '* objective;',
      '* required changes;',
      '* relevant constraints/invariants;',
      '* assumptions or outputs expected from dependencies;',
      '* focused verification;',
      '* what is explicitly deferred.',
      '',
      '## Output',
      '',
      'Return **ONLY complete, syntactically valid JSON**. No Markdown fences or prose.',
      '',
      'JSON validity has highest priority. Never truncate the response to satisfy a byte limit. The response MUST ONLY BE VALID JSON!!!',
      '',
      'Success:',
      '```',
      '{"packages":[{"id":"<stable-id>","objective":"<non-empty objective>","handoffMarkdown":"<complete bounded ACT handoff>","dependsOn":[],"finalizesStep":false}]}',
      '```',
      'If the complete plan cannot be represented faithfully within the configured package-count and per-package byte limits, return:',
      '',
      '{"packages":[],"error":"DECOMPOSITION_LIMIT_EXCEEDED","reason":"<brief reason>"}',
      '',
      'Before responding, internally verify completeness, dependency/context correctness, ordering, byte limits, package count, finalizer placement, and JSON validity.',
      '',
      '--- PLAN MEMORY DUMP ---',
      dump,
      '--- END PLAN MEMORY DUMP ---',
    ].join('\n');
  }

  async run(context) {
    this.validateInput(context);
    let eventLogger = null;
    let eventLogStatus = 'partial';
    try {
      const plannerManifest = validatePlannerMemoryDumpManifest(this.root, context.plannerManifest);
      const roleDir = join(context.logDir, 'problem-decomposer', plannerManifest.step.id);
      mkdirSync(roleDir, { recursive: true });
      const eventPaths = roleEventLogPaths(roleDir);
      eventLogger = new RoleEventLogger({ root: this.root, ...eventPaths, runId: context.runId, role: 'problem_decomposer', stepId: plannerManifest.step.id });
      let eventLog = null;
      let packages;
      if (plannerManifest.memoryDump.utf8Bytes <= this.taskConfig.thresholdBytes && plannerManifest.memoryDump.utf8Bytes <= this.taskConfig.maxActMemoryDumpBytes) {
        eventLogger.markDeterministicBypass();
        eventLogStatus = 'deterministic-bypass';
        this.reportBoundary(context, { boundary: 'problem-decomposer-single-package', state: 'entered' });
        packages = [{
          id: `${plannerManifest.step.id}-01`, objective: `Implement the approved plan for ${plannerManifest.step.id}.`,
          handoffMarkdown: readFileSync(plannerManifest.memoryDump.path, 'utf8'), dependsOn: [], finalizesStep: true,
        }];
        this.reportBoundary(context, { boundary: 'problem-decomposer-single-package', state: 'passed' });
      } else {
        if (context.signal.aborted) throw new Error('decomposer cancelled before model invocation.');
        this.reportBoundary(context, { boundary: 'problem-decomposer-sdk-create', state: 'entered' });
        if (context.cline) {
          this.cline = context.cline;
        } else {
          const sdk = context.sdk ?? await loadSdk((message) => { throw new Error(message); });
          this.cline = await createClineClient(sdk, { clientName: 'automation-problem-decomposer', backendMode: 'local' });
        }
        this.reportBoundary(context, { boundary: 'problem-decomposer-sdk-create', state: 'passed' });
        eventLogger.attach(this.cline);
        this.reportBoundary(context, { boundary: 'problem-decomposer-start', state: 'entered' });
        const response = await this.cline.start({
          prompt: this.buildPrompt(plannerManifest, context.agentConfig),
          config: {
            providerId: context.agentConfig.provider,
            apiKey: context.agentConfig.apiKey,
            modelId: context.agentConfig.model,
            ...(context.agentConfig.thinking ? { reasoningEffort: context.agentConfig.thinking } : {}),
            systemPrompt: 'You are Cline, an AI coding agent working autonomously on one pipeline decomposition step.',
            mode: 'act', cwd: this.root, workspaceRoot: this.root,
            enableTools: false, enableSpawnAgent: false, enableAgentTeams: false,
          },
          interactive: false,
        });
        this.activeSessionId = response.sessionId;
        const finishReason = response.result?.finishReason;
        if (finishReason !== 'completed') {
          const error = new Error(`ProblemDecomposerTask: decomposer finishReason was \"${finishReason ?? 'unknown'}\", not \"completed\".`);
          error.diagnostics = { finishReason: finishReason ?? 'unknown', errorMessage: extractSafeProviderError(response.result?.text), sessionId: response.sessionId ?? null, provider: context.agentConfig.provider, model: context.agentConfig.model };
          throw error;
        }
        this.reportBoundary(context, { boundary: 'problem-decomposer-start', state: 'passed', details: { finishReason, sessionId: response.sessionId, provider: context.agentConfig.provider, model: context.agentConfig.model } });
        packages = parseAllocation(response.result?.text ?? '').packages;
      }
      assert(Array.isArray(packages), 'allocation must contain a packages array.');
      if (eventLogStatus !== 'deterministic-bypass') eventLogStatus = 'complete';
      eventLog = eventLogger.close(eventLogStatus);
      this.reportBoundary(context, { boundary: 'problem-decomposer-manifest-write', state: 'entered' });
      const allocationPackages = packages.map((pkg, index) => {
        assert(pkg && typeof pkg === 'object', 'each allocation package must be an object.');
        assert(typeof pkg.id === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(pkg.id) && !pkg.id.includes('..'), `package ${pkg.id ?? index}.id must be a safe filename-like identifier.`);
        assert(typeof pkg.handoffMarkdown === 'string' && pkg.handoffMarkdown.trim(), `package ${pkg.id ?? index}.handoffMarkdown must be non-empty.`);
        const id = pkg.id;
        const handoffPath = join(roleDir, `${id}.act-memory-dump.md`);
        writeFileSync(handoffPath, pkg.handoffMarkdown, 'utf8');
        const actManifest = {
          artifactVersion: HANDOFF_ARTIFACT_VERSION, kind: HANDOFF_ARTIFACT_KINDS.ACT_MEMORY_DUMP,
          generatingRole: 'problem_decomposer', status: 'completed', runId: context.runId,
          step: plannerManifest.step,
          package: { id, sequence: index + 1, objective: pkg.objective, dependsOn: pkg.dependsOn ?? [], finalizesStep: pkg.finalizesStep },
          memoryDump: describeTextArtifact(this.root, handoffPath),
          generatingAgent: { provider: context.agentConfig.provider, model: context.agentConfig.model, thinking: context.agentConfig.thinking, skills: describeLoadedSkills(context.agentConfig.skills) },
        };
        const actMemoryDumpManifestPath = writeJsonArtifact(this.root, join(roleDir, `${id}.act-memory-dump.json`), actManifest);
        return { id, sequence: index + 1, objective: pkg.objective, dependsOn: pkg.dependsOn ?? [], finalizesStep: pkg.finalizesStep, actMemoryDumpManifestPath };
      });
      const manifest = {
        artifactVersion: HANDOFF_ARTIFACT_VERSION, kind: HANDOFF_ARTIFACT_KINDS.IMPLEMENTOR_ALLOCATION,
        generatingRole: 'problem_decomposer', status: 'completed', runId: context.runId,
        step: plannerManifest.step, sourceMemoryDump: plannerManifest.memoryDump, packages: allocationPackages,
        eventLog,
        agent: { provider: context.agentConfig.provider, model: context.agentConfig.model, thinking: context.agentConfig.thinking, skills: describeLoadedSkills(context.agentConfig.skills) },
      };
      const manifestPath = writeJsonArtifact(this.root, join(roleDir, 'implementor-allocation.json'), manifest);
      const validatedManifest = validateImplementorAllocationManifest(this.root, manifest, this.taskConfig);
      this.reportBoundary(context, { boundary: 'problem-decomposer-manifest-write', state: 'passed' });
      return { status: 'completed', manifestPath, manifest: validatedManifest };
    } catch (error) {
      this.reportFailure(context, error);
      throw error;
    } finally {
      this.reportBoundary(context, { boundary: 'problem-decomposer-cleanup', state: 'entered' });
      eventLogger?.close(eventLogStatus);
      if (this.cline) {
        if (this.activeSessionId) await this.cline.stop?.(this.activeSessionId).catch(() => {});
        if (!context.cline) await this.cline.dispose?.('problem decomposer role finished').catch(() => {});
      }
      this.cline = null;
      this.activeSessionId = null;
      this.reportBoundary(context, { boundary: 'problem-decomposer-cleanup', state: 'passed' });
    }
  }

  async cancel(reason) {
    if (this.cline && this.activeSessionId) await this.cline.abort?.(this.activeSessionId, reason).catch(() => {});
  }
}