import { appendFileSync, closeSync, openSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ActivityTracker, extractCommandFromInput, extractFileFromInput, classifyToolOperation, previewPayload, redactSecrets, INPUT_PREVIEW_CHARS, OUTPUT_PREVIEW_CHARS } from './activity_tracker.js';
import { readDefaultProviderSettings } from './sdk_loader.js';
import { resolveModelChain } from './model_chain.js';

// How often to flush status.json during the act turn, in ms. Per-token SDK
// events fire dozens of times per second; we collapse them to one
// status.json rewrite at most every 500ms so the supervisor can poll at
// sub-second cadence without us fsyncing the whole file each token.
const STATUS_FLUSH_INTERVAL_MS = 500;

/**
 * Filters the raw event stream from `cline.subscribe()` down to what a
 * headless log actually needs. Without this, a single run's live-events
 * JSONL can balloon into the hundreds of MB: the SDK emits a fully
 * redundant "chunk" event (a raw wire-format echo of the same agent_event
 * data, used for hub/remote transport, never needed here) alongside
 * per-token "content_start"/"content_update" streaming deltas for every
 * message, reasoning block, and tool call/output -- live verified in the
 * predecessor script. `content_end` always carries the full accumulated
 * value, so dropping the streaming deltas and chunk duplicates loses no
 * information, only per-token noise. --verbose-events restores the
 * unfiltered stream for anyone debugging streaming behavior itself.
 */
export function shouldLogEvent(event) {
  if (event?.type === 'chunk') return false;
  if (event?.type === 'agent_event') {
    const inner = event.payload?.event;
    if (inner?.type === 'content_start' || inner?.type === 'content_update') return false;
  }
  return true;
}

function withTimeout(promise, timeoutSeconds, label) {
  if (!timeoutSeconds || timeoutSeconds <= 0) return promise;
  return Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error(`${label} exceeded --timeout of ${timeoutSeconds}s`)), timeoutSeconds * 1000),
    ),
  ]);
}

// Phase -> agentRole lookup. Adding a new phase to this map (e.g.
// 'implementing' / 'testing' / 'reviewing' for a multi-agent iteration
// cycle) automatically propagates agentRole to live-events tags AND to
// status.json.activity.agentRole. Lifecycle states (cancelling /
// cancelled / exit / step-start) are orchestrator-level, not
// per-attempt-agent, so they map to null here.
const PHASE_TO_AGENT_ROLE = {
  'plan-turn-1': 'planner',
  'memory-dump': 'planner',
  'act':         'implementor',
  'act-end':     'implementor',
};

/**
 * `SessionRunner` -- runs exactly one plan-turn + act-turn pair on a
 * single fresh Cline SDK session for one step, logging both turns' raw
 * text and the SDK's structured event stream to the log directory.
 * Extracted from `step_iterator.js`'s former module-level `runStepSession`
 * function (which closed over `LOG_DIR`/`ROOT`/`RUN_LABEL`/`args`/`fail`/
 * `log`/`writeStatus`/`runLogLineNumber` globals) as part of the OOP
 * prefactor described in
 * `.docs/long-term-planning/automation_orchestrator_design_notes.md`.
 * Behavior, event handling, and every observability artifact this writes
 * are unchanged; only construction-time collaborators (root, run label,
 * logger, prompt builder, args) are now explicit constructor dependencies
 * instead of module globals.
 */
export class SessionRunner {
  /**
   * @param {object} opts
   * @param {string} opts.root
   * @param {string} opts.logDir
   * @param {string} opts.runLabel
   * @param {import('./prompt_builder.js').PromptBuilder} opts.promptBuilder
   * @param {import('./run_logger.js').RunLogger} opts.runLogger
   * @param {object} opts.args parsed CLI args (provider/model/timeout/thinking/verboseEvents/skipMemoryDump).
   * @param {(message: string, code?: number) => never} opts.fail
   */
  constructor({ root, logDir, runLabel, promptBuilder, runLogger, args, fail }) {
    this.root = root;
    this.logDir = logDir;
    this.runLabel = runLabel;
    this.promptBuilder = promptBuilder;
    this.runLogger = runLogger;
    this.args = args;
    this.fail = fail;
  }

  /**
   * `isCancelled()` is checked between each internal turn (plan turn 1 ->
   * memory-dump -> act), and `activeSession.id` (set from the earliest
   * subscribe() event carrying a sessionId, well before start()/send()
   * resolves) lets a SIGINT/SIGTERM handler call `cline.abort(sessionId)`
   * on the in-flight turn immediately rather than waiting for the whole
   * --plan-timeout/--act-timeout to elapse.
   */
  async run(cline, step, attemptNumber, activeSession, isCancelled, modelSelection = {}) {
    const { args, fail, runLogger, promptBuilder, root, runLabel, logDir } = this;
    const defaults = readDefaultProviderSettings();
    const providerId = args.provider ?? defaults.providerId ?? 'openrouter';
    const modelChain = resolveModelChain({ modelChain: args.modelChain, model: args.model, defaultModel: defaults.modelId });
    const modelChainIndex = Math.min(modelSelection.modelChainIndex ?? 0, Math.max(modelChain.length - 1, 0));
    const chainModelId = modelChain[modelChainIndex];
    const planModelId = args.planModel ?? chainModelId;
    const actModelId = args.actModel ?? chainModelId;
    if (!planModelId) {
      fail(
        `No model resolved for the plan turn. Pass --model/--plan-model, or authenticate ` +
        `via 'cline auth' so ~/.cline/data/settings/providers.json has a default model.`,
        3,
      );
    }

    const logBase = join(logDir, `${step.id}-attempt-${String(attemptNumber).padStart(2, '0')}`);
    const events = [];
    const activity = new ActivityTracker();
    const liveEventsPath = `${logBase}.live-events.jsonl`;
    const liveEventsFd = openSync(liveEventsPath, 'w');
    function appendLiveEvent(entry) {
      try {
        const finalEntry = {
          ...entry,
          agentRole: entry.agentRole ?? activeAgentRole,
          subPhase: entry.subPhase ?? activeSubPhase,
          ts: entry.ts ?? new Date().toISOString(),
        };
        appendFileSync(liveEventsFd, `${JSON.stringify(finalEntry)}\n`, 'utf8');
      } catch {
        // Best-effort: never let observability bookkeeping itself crash the run.
      }
    }
    let lastStatusFlushAt = 0;
    let pendingStatusPhase = null;
    let pendingStatusExtra = null;
    function flushActivityStatus(phase, extra, force) {
      pendingStatusPhase = phase;
      pendingStatusExtra = extra;
      const now = Date.now();
      if (!force && now - lastStatusFlushAt < STATUS_FLUSH_INTERVAL_MS) return;
      lastStatusFlushAt = now;
      runLogger.writeStatus(
        { phase: pendingStatusPhase, stepId: step.id, attempt: attemptNumber, runLogLine: runLogger.runLogLineNumber, ...(pendingStatusExtra ?? {}) },
        activity,
      );
    }

    let activeSubPhase = 'plan-turn-1';
    let activeAgentRole = PHASE_TO_AGENT_ROLE['plan-turn-1'];
    activity.agentRole = activeAgentRole;
    function setActiveSubPhase(phase) {
      if (activeSubPhase === phase) return;
      activeSubPhase = phase;
      activeAgentRole = PHASE_TO_AGENT_ROLE[phase] ?? null;
      activity.agentRole = activeAgentRole;
      flushActivityStatus(phase, null, true);
    }

    // Process one SDK event into activity state + live-events JSONL.
    // Returns a short string for the caller to emit into run.log via
    // log() -- one bounded line per iteration, NOT per token.
    const record = (event) => {
      const sid = event?.payload?.sessionId;
      if (sid && activeSession) activeSession.id = sid;
      if (args.verboseEvents || shouldLogEvent(event)) events.push({ ts: new Date().toISOString(), event });

      const eType = event?.type;
      const inner = event?.payload?.event;
      const innerType = inner?.type;
      const nowIso = new Date().toISOString();
      activity.lastEventAt = nowIso;

      // ---- hook channel (tool_call / tool_result / agent_end / agent_error / session_shutdown) ----
      if (eType === 'hook') {
        const hook = event.payload;
        const hookName = hook?.hookEventName;
        if (hookName === 'tool_call') {
          activity.currentState = 'tool-running';
          activity.currentTool = {
            name: hook.toolName,
            toolCallId: hook.iteration != null ? `iter${hook.iteration}-${hook.toolName}` : hook.toolName,
            startedAt: nowIso,
            inputPreview: null,
          };
          activity.toolCallsSoFar += 1;
          appendLiveEvent({ ts: nowIso, kind: 'tool_call', toolName: hook.toolName, iteration: hook.iteration });
          flushActivityStatus(activeSubPhase, null, false);
        } else if (hookName === 'tool_result') {
          activity.currentState = 'idle';
          activity.currentTool = null;
          appendLiveEvent({ ts: nowIso, kind: 'tool_result', toolName: hook.toolName, iteration: hook.iteration });
          flushActivityStatus(activeSubPhase, null, false);
        } else if (hookName === 'agent_end' || hookName === 'session_shutdown') {
          activity.currentState = 'idle';
          appendLiveEvent({ ts: nowIso, kind: hookName });
        } else if (hookName === 'agent_error') {
          activity.currentState = 'idle';
          appendLiveEvent({ ts: nowIso, kind: 'agent_error' });
        }
        return null;
      }

      // ---- agent_event channel: iteration_start/end, content_start/end, usage ----
      if (eType !== 'agent_event') return null;

      if (innerType === 'iteration_start') {
        activity.currentState = 'thinking';
        activity.iterationsSoFar = inner.iteration ?? activity.iterationsSoFar + 1;
        appendLiveEvent({ ts: nowIso, kind: 'iteration_start', iteration: inner.iteration });
        flushActivityStatus(activeSubPhase, null, false);
        return `  [${step.id}] iteration ${inner.iteration} starting`;
      }
      if (innerType === 'iteration_end') {
        activity.currentState = 'idle';
        appendLiveEvent({
          ts: nowIso,
          kind: 'iteration_end',
          iteration: inner.iteration,
          hadToolCalls: inner.hadToolCalls,
          toolCallCount: inner.toolCallCount,
        });
        flushActivityStatus(activeSubPhase, null, false);
        // Warn early when the act turn is approaching the agent's internal
        // iteration limit (default ~21 in this build of @cline/core).
        const ACT_BUDGET_WARN_THRESHOLD = 17; // ~80% of the default 21-iteration cap
        if (inner.iteration === ACT_BUDGET_WARN_THRESHOLD) {
          runLogger.logWarn(`  [${step.id}] WARNING: act turn has reached ${ACT_BUDGET_WARN_THRESHOLD} iterations -- approaching the agent's internal limit (~21 in this build). Likely to fail with max_iterations.`);
        }
        return `  [${step.id}] iteration ${inner.iteration} ended: hadToolCalls=${inner.hadToolCalls} toolCallCount=${inner.toolCallCount ?? 0}`;
      }

      if (innerType === 'content_start') {
        if (inner.contentType === 'tool') {
          activity.currentState = 'tool-running';
          const toolName = inner.toolName;
          const input = inner.input;
          const filePath = extractFileFromInput(input);
          const cmd = extractCommandFromInput(input);
          activity.toolCallsSoFar += 1;
          if (filePath) {
            activity.touchFile(filePath, classifyToolOperation(toolName, input));
          }
          if (cmd) {
            activity.pushCliCall({
              ts: nowIso,
              command: previewPayload(cmd, INPUT_PREVIEW_CHARS),
              toolName,
            });
          }
          if (activity.currentTool) {
            activity.currentTool.inputPreview = previewPayload(input, INPUT_PREVIEW_CHARS);
            activity.currentTool.toolCallId = inner.toolCallId ?? activity.currentTool.toolCallId;
            activity.currentTool.name = toolName ?? activity.currentTool.name;
          } else {
            activity.currentTool = {
              name: toolName,
              toolCallId: inner.toolCallId ?? null,
              startedAt: nowIso,
              inputPreview: previewPayload(input, INPUT_PREVIEW_CHARS),
            };
          }
          appendLiveEvent({
            ts: nowIso,
            kind: 'content_start_tool',
            toolName,
            toolCallId: inner.toolCallId,
            filePath,
            command: cmd ? previewPayload(cmd, INPUT_PREVIEW_CHARS) : null,
          });
          flushActivityStatus(activeSubPhase, null, false);
        } else if (inner.contentType === 'text') {
          activity.currentState = 'streaming';
          appendLiveEvent({ ts: nowIso, kind: 'content_start_text' });
          flushActivityStatus(activeSubPhase, null, false);
        }
        return null;
      }
      if (innerType === 'content_end') {
        if (inner.contentType === 'tool') {
          activity.currentState = 'idle';
          activity.currentTool = null;
          const toolName = inner.toolName;
          const output = inner.output;
          const error = inner.error;
          const durationMs = inner.durationMs;
          if (activity.lastCliCalls?.[0]?.toolName === toolName) {
            const last = activity.lastCliCalls[0];
            if (typeof output === 'object' && output !== null) {
              if ('exitCode' in output) last.exitOk = output.exitCode === 0;
              if ('durationMs' in output && typeof output.durationMs === 'number') last.durationMs = output.durationMs;
            }
            if (typeof durationMs === 'number') last.durationMs = durationMs;
            if (error) last.error = redactSecrets(String(error)).slice(0, OUTPUT_PREVIEW_CHARS);
          }
          appendLiveEvent({
            ts: nowIso,
            kind: 'content_end_tool',
            toolName,
            toolCallId: inner.toolCallId,
            ok: !error,
            durationMs,
            outputPreview: previewPayload(output, OUTPUT_PREVIEW_CHARS),
            error: error ? redactSecrets(error).slice(0, OUTPUT_PREVIEW_CHARS) : null,
          });
          flushActivityStatus(activeSubPhase, null, false);
        } else if (inner.contentType === 'text') {
          appendLiveEvent({
            ts: nowIso,
            kind: 'content_end_text',
            textPreview: previewPayload(inner.text, OUTPUT_PREVIEW_CHARS),
          });
          flushActivityStatus(activeSubPhase, null, false);
        }
        return null;
      }
      if (innerType === 'usage') {
        activity.tokensThisAttempt.input += inner.inputTokens ?? 0;
        activity.tokensThisAttempt.output += inner.outputTokens ?? 0;
        if (typeof inner.cacheReadTokens === 'number') activity.tokensThisAttempt.cacheRead += inner.cacheReadTokens;
        if (typeof inner.cacheWriteTokens === 'number') activity.tokensThisAttempt.cacheWrite += inner.cacheWriteTokens;
        if (typeof inner.cost === 'number') activity.tokensThisAttempt.costUsd += inner.cost;
        appendLiveEvent({
          ts: nowIso,
          kind: 'usage',
          input: inner.inputTokens,
          output: inner.outputTokens,
          cacheRead: inner.cacheReadTokens,
          cacheWrite: inner.cacheWriteTokens,
          cost: inner.cost,
        });
        flushActivityStatus(activeSubPhase, null, false);
      }
      return null;
    };
    // Wrap record() so any run.log string it returns gets emitted. One
    // bounded line per iteration_start/iteration_end -- NOT per token,
    // preserving the large log-volume reduction from filtering.
    function recordWithRunLog(event) {
      const runLogLine = record(event);
      if (runLogLine) runLogger.log(runLogLine);
    }

    const baseConfig = {
      providerId,
      apiKey: defaults.apiKey,
      systemPrompt: `You are Cline, an AI coding agent working autonomously on one ${runLabel} implementation step.`,
      cwd: root,
      workspaceRoot: root,
      enableTools: true,
      enableSpawnAgent: false,
      enableAgentTeams: false,
    };
    if (args.thinking) baseConfig.reasoningEffort = args.thinking;

    // Non-interactive start() calls resolve only once the whole turn has
    // finished, so a sessionId-filtered subscribe() attached (or checked)
    // after start() resolves would miss every event fired during the
    // call. Subscribe unconditionally instead and record everything --
    // safe because the caller runs one step attempt (one plan session
    // then one act session) at a time, never concurrently.
    let planSessionId;
    let actSessionId;
    let memoryDumpFinishReason;
    const globalUnsubscribe = cline.subscribe(recordWithRunLog);

    try {
      // --- PLAN session, turn 1: the actual plan ---
      // interactive: true is required here (not just for turn 1's own sake)
      // so the session stays resident for the turn 2 memory-dump follow-up
      // below; a non-interactive start() shuts the session down as soon as
      // its single turn completes.
      runLogger.log(`  [${step.id}] plan session starting (provider=${providerId} model=${planModelId ?? '(provider default)'})...`);
      runLogger.writeStatus({ phase: 'plan-turn-1', stepId: step.id, attempt: attemptNumber, runLogLine: runLogger.runLogLineNumber });
      setActiveSubPhase('plan-turn-1');
      const startResult = await withTimeout(
        cline.start({
          prompt: promptBuilder.buildPlanPrompt(step),
          config: { ...baseConfig, modelId: planModelId, mode: 'plan' },
          interactive: true,
        }),
        args.planTimeout,
        `${step.id} plan session`,
      );
      planSessionId = startResult.sessionId;

      const planFinishReason = startResult.result?.finishReason;
      const planText = startResult.result?.text ?? '';
      writeFileSync(`${logBase}.plan-text.txt`, planText, 'utf8');
      runLogger.log(`  [${step.id}] plan session turn 1 finished: finishReason=${planFinishReason ?? 'unknown'} sessionId=${planSessionId}`);
      if (planFinishReason === 'max-tokens') {
        runLogger.logWarn(`  [${step.id}] plan turn hit the output-token limit; skipping memory-dump and act turns so the next model-chain entry can retry.`);
        return { planSessionId, actSessionId: null, planFinishReason, planText, memoryDumpFinishReason: undefined, actFinishReason: 'not-started', actText: '', trailerResult: undefined, outputTokenLimit: true, modelId: chainModelId, modelChainIndex, tokensThisAttempt: { ...activity.tokensThisAttempt } };
      }

      if (isCancelled?.()) {
        runLogger.logWarn(`  [${step.id}] cancellation requested: stopping after turn 1 instead of continuing to the next turn.`);
        return { planSessionId, actSessionId: null, planFinishReason, actFinishReason: 'cancelled', trailerResult: undefined, actText: '', cancelled: true, modelId: chainModelId, modelChainIndex, tokensThisAttempt: { ...activity.tokensThisAttempt } };
      }

      // --- PLAN session, turn 2: markdown memory-dump handoff record ---
      if (!args.skipMemoryDump) {
        runLogger.log(`  [${step.id}] plan session turn 2 (memory-dump handoff record) starting...`);
        runLogger.writeStatus({ phase: 'memory-dump', stepId: step.id, attempt: attemptNumber, planSessionId, runLogLine: runLogger.runLogLineNumber });
        setActiveSubPhase('memory-dump');
        const dumpResult = await withTimeout(
          cline.send({
            sessionId: planSessionId,
            prompt: promptBuilder.buildMemoryDumpPrompt(step),
            mode: 'plan',
          }),
          args.planTimeout,
          `${step.id} plan session memory-dump turn`,
        );
        memoryDumpFinishReason = dumpResult?.finishReason;
        const memoryDumpText = dumpResult?.text ?? '';
        writeFileSync(`${logBase}.plan-memory-dump.md`, memoryDumpText, 'utf8');
        runLogger.log(`  [${step.id}] plan session turn 2 finished: finishReason=${memoryDumpFinishReason ?? 'unknown'}`);
        if (memoryDumpFinishReason === 'max-tokens') {
          runLogger.logWarn(`  [${step.id}] memory-dump turn hit the output-token limit; skipping the act turn so the next model-chain entry can retry.`);
          return { planSessionId, actSessionId: null, planFinishReason, planText: startResult.result?.text ?? '', memoryDumpFinishReason, memoryDumpText, actFinishReason: 'not-started', actText: '', trailerResult: undefined, outputTokenLimit: true, modelId: chainModelId, modelChainIndex, tokensThisAttempt: { ...activity.tokensThisAttempt } };
        }
      } else {
        runLogger.log(`  [${step.id}] --skip-memory-dump set: skipping turn 2.`);
      }

      if (isCancelled?.()) {
        runLogger.logWarn(`  [${step.id}] cancellation requested: stopping before the act session instead of starting it.`);
        return { planSessionId, actSessionId: null, planFinishReason, actFinishReason: 'cancelled', trailerResult: undefined, actText: '', cancelled: true, modelId: chainModelId, modelChainIndex, tokensThisAttempt: { ...activity.tokensThisAttempt } };
      }

      // Seed the act session with the plan session's full transcript (turn
      // 1 plan, plus the turn 2 memory-dump if it ran) so the model
      // retains everything from planning -- see automation/step_iterator.js's
      // header comment for why a same-session send({mode:'act'}) does not
      // actually unlock act-mode tool permissions.
      const planMessages = await cline.readMessages(planSessionId);

      // --- ACT session, seeded with the plan session's messages ---
      runLogger.log(`  [${step.id}] act session starting (seeded with plan session's ${planMessages.length} message(s), model=${actModelId ?? '(provider default)'}, chain=${modelChain.length ? `${modelChainIndex + 1}/${modelChain.length}` : 'none'})...`);
      runLogger.writeStatus({ phase: 'act', stepId: step.id, attempt: attemptNumber, planSessionId, runLogLine: runLogger.runLogLineNumber });
      setActiveSubPhase('act');
      const actStart = await withTimeout(
        cline.start({
          prompt: promptBuilder.buildActPrompt(step),
          config: { ...baseConfig, modelId: actModelId, mode: 'act' },
          interactive: false,
          initialMessages: planMessages,
        }),
        args.actTimeout,
        `${step.id} act session`,
      );
      actSessionId = actStart.sessionId;

      const actFinishReason = actStart.result?.finishReason;
      const actText = actStart.result?.text ?? '';
      const actToolCalls = actStart.result?.toolCalls ?? [];
      writeFileSync(`${logBase}.act-text.txt`, actText, 'utf8');
      runLogger.log(
        `  [${step.id}] act session finished: finishReason=${actFinishReason ?? 'unknown'} sessionId=${actSessionId} ` +
        `toolCalls=${actToolCalls.length}${actToolCalls.length > 0 ? ` (${actToolCalls.map((t) => t.name).join(', ')})` : ''}`,
      );

      // Backfill filesTouched / lastCliCalls from the final, authoritative
      // ToolCallRecord[] on the result -- the SDK's final toolCalls[] is
      // the ground truth, used to make sure nothing got missed.
      for (const tc of actToolCalls) {
        const filePath = extractFileFromInput(tc.input);
        if (filePath) activity.touchFile(filePath, classifyToolOperation(tc.name, tc.input));
        const cmd = extractCommandFromInput(tc.input);
        if (cmd) {
          activity.pushCliCall({
            ts: new Date().toISOString(),
            command: previewPayload(cmd, INPUT_PREVIEW_CHARS),
            toolName: tc.name,
            exitOk: typeof tc.output === 'object' && tc.output !== null && 'exitCode' in tc.output
              ? tc.output.exitCode === 0
              : undefined,
            durationMs: tc.durationMs,
          });
        }
      }
      appendLiveEvent({
        ts: new Date().toISOString(),
        kind: 'act_phase_summary',
        filesTouched: activity.filesTouched.length,
        toolCallsSoFar: activity.toolCallsSoFar,
        iterationsSoFar: activity.iterationsSoFar,
        lastCliCalls: activity.lastCliCalls.length,
        tokensThisAttempt: { ...activity.tokensThisAttempt },
      });
      flushActivityStatus('act-end', { actFinishReason }, true);

      const trailerResult = promptBuilder.extractTrailerResult(actText, step.id);
      if (!trailerResult) {
        runLogger.logWarn(`  [${step.id}] WARNING: no closing trailer found in act-session output.`);
      }
      if (actToolCalls.length === 0) {
        runLogger.logWarn(`  [${step.id}] WARNING: act session made zero tool calls -- it cannot have edited/committed anything. Likely a model-capability or prompt-following issue.`);
      }

      return { planSessionId, actSessionId, planFinishReason, planText: startResult.result?.text ?? '', memoryDumpFinishReason, actFinishReason, trailerResult, actText, actToolCallCount: actToolCalls.length, actIterationsSoFar: activity.iterationsSoFar, modelId: chainModelId, modelChainIndex, tokensThisAttempt: { ...activity.tokensThisAttempt } };
    } catch (error) {
      runLogger.logError(`  [${step.id}] session error: ${error instanceof Error ? error.message : String(error)}`);
      return {
        planSessionId,
        actSessionId,
        planFinishReason: 'error',
        memoryDumpFinishReason,
        actFinishReason: 'error',
        outputTokenLimit: /maximum output token limit|max_output_tokens|max-tokens/i.test(String(error)),
        planText: '',
        actText: '',
        trailerResult: undefined,
        modelId: chainModelId,
        modelChainIndex,
        error: String(error),
        tokensThisAttempt: { ...activity.tokensThisAttempt },
      };
    } finally {
      globalUnsubscribe?.();
      writeFileSync(`${logBase}.events.jsonl`, events.map((e) => JSON.stringify(e)).join('\n') + '\n', 'utf8');
      try { closeSync(liveEventsFd); } catch {}
      if (planSessionId) await cline.stop?.(planSessionId).catch(() => {});
      if (actSessionId) await cline.stop?.(actSessionId).catch(() => {});
      if (activeSession) activeSession.id = null;
    }
  }
}

