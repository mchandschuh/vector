import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

import { loadSdk } from '../sdk_loader.js';
import { createClineClient } from '../cline_sdk_client.js';
import { previewPayload, redactSecrets } from '../activity_tracker.js';
import { DEFAULT_PROVIDER } from './agent_config.js';

const DEFAULT_MODEL = 'nvidia/nemotron-3.5-lightning:free';
const MAX_EVENT_BYTES = 16_000;
const MAX_SUMMARY_CHARS = 360;

function safeString(value) {
  return String(value ?? '')
    .replace(/[\r\t]+/g, ' ')
    .replace(/\b(?:api[_-]?key|access[_-]?token|auth(?:orization)?|bearer|password|secret|credential)\s*[:=]\s*[^\s,;)}]+/gi, '[redacted]')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function normalizeSummary(text) {
  const lines = safeString(text)
    .split('\n')
    .map((line) => line.replace(/^\s*(?:[-*]\s+|\d+[.)]\s+)/, '').trim())
    .filter(Boolean)
    .slice(0, 2);
  if (!lines.length) return null;
  const joined = lines.join('\n').slice(0, MAX_SUMMARY_CHARS).trim();
  return joined || null;
}

function safeEventExcerpt(raw) {
  try {
    const envelope = JSON.parse(raw);
    const event = envelope.event ?? {};
    const inner = event.payload?.event ?? event;
    const excerpt = {
      ts: envelope.ts,
      type: inner.type ?? event.type,
      ...(inner.status ? { status: inner.status } : {}),
      ...(inner.contentType ? { contentType: inner.contentType } : {}),
      ...(inner.toolName ? { toolName: inner.toolName } : {}),
    };
    if (inner.contentType === 'text' && typeof inner.text === 'string') excerpt.text = previewPayload(safeString(redactSecrets(inner.text)), 600);
    if (typeof inner.error === 'string') excerpt.error = previewPayload(safeString(redactSecrets(inner.error)), 240);
    return JSON.stringify(excerpt);
  } catch {
    return null;
  }
}

function roleEventPath({ role, context }) {
  const logDir = context.logDir;
  if (role === 'planner') return `${logDir}/planner/${context.step.id}.events.jsonl`;
  if (role === 'problem_decomposer') return `${logDir}/problem-decomposer/${context.plannerManifest.step.id}/events.jsonl`;
  if (role === 'implementor') {
    const { step, package: packageInfo } = context.actMemoryDumpManifest;
    return `${logDir}/implementor/${step.id}/${packageInfo.id}/events.jsonl`;
  }
  return null;
}

/**
 * Non-authoritative operator commentary for the currently active direct role.
 * The runner owns its lifecycle; individual pipeline roles remain unaware of it.
 */
export class SummarizerService {
  constructor({ root, config = {}, defaultProviderSettings = {}, runLogger = null, sdk = null }) {
    this.root = root;
    this.enabled = config.enabled === true;
    this.intervalMs = (config.intervalSeconds ?? 5) * 1_000;
    this.provider = config.provider ?? defaultProviderSettings.providerId ?? DEFAULT_PROVIDER;
    this.model = config.model ?? DEFAULT_MODEL;
    this.apiKey = defaultProviderSettings.apiKey ?? '';
    this.runLogger = runLogger;
    this.sdk = sdk;
  }

  startRole(role, context) {
    if (!this.enabled || this.intervalMs <= 0 || !this.runLogger) return null;
    const eventPath = roleEventPath({ role, context });
    if (!eventPath) return null;
    const state = { role, eventPath: resolve(eventPath), offset: 0, running: false, stopped: false, timer: null, cline: null };
    const tick = () => { void this.summarize(state, context); };
    state.timer = setInterval(tick, this.intervalMs);
    state.timer.unref?.();
    tick();
    return {
      stop: async () => {
        state.stopped = true;
        clearInterval(state.timer);
        await state.cline?.abort?.('summarizer role ended').catch(() => {});
      },
    };
  }

  async summarize(state, context) {
    if (state.stopped || state.running) return;
    state.running = true;
    state.pending = (async () => {
      try {
        const events = this.readDelta(state);
        if (!events) return;
        const sdk = this.sdk ?? await loadSdk((message) => { throw new Error(message); });
        const cline = await createClineClient(sdk, { clientName: 'automation-summarizer', backendMode: 'local' });
        state.cline = cline;
        try {
          if (state.stopped) return;
          const result = await cline.start({
            prompt: this.buildPrompt(state.role, events, context),
            config: {
              providerId: this.provider,
              modelId: this.model,
              apiKey: this.apiKey,
              systemPrompt: 'You are a concise read-only pipeline activity summarizer. Never edit files or run commands.',
              cwd: this.root,
              workspaceRoot: this.root,
              enableTools: false,
              enableSpawnAgent: false,
              enableAgentTeams: false,
              mode: 'act',
            },
            interactive: false,
          });
          const summary = normalizeSummary(result.result?.text);
          if (!state.stopped && summary) this.runLogger.log(`[summarizer] ${state.role}: ${summary}`);
        } finally {
          state.cline = null;
          await cline.dispose?.('summarizer request finished').catch(() => {});
        }
      } catch (error) {
        const category = error?.name === 'AbortError' ? 'aborted' : error?.code === 'ERR_MODULE_NOT_FOUND' ? 'sdk-unavailable' : 'request-failed';
        this.runLogger.append(`[summarizer] ${state.role} request skipped: ${category}`);
      } finally {
        state.running = false;
      }
    })();
    await state.pending;
  }

  readDelta(state) {
    if (!existsSync(state.eventPath) || !statSync(state.eventPath).isFile()) return '';
    const content = readFileSync(state.eventPath, 'utf8');
    const next = content.slice(state.offset);
    state.offset = content.length;
    return next.slice(-MAX_EVENT_BYTES)
      .split('\n')
      .map((line) => safeEventExcerpt(line))
      .filter(Boolean)
      .join('\n');
  }

  buildPrompt(role, events, context) {
    const identity = context.step?.id ?? context.plannerManifest?.step?.id ?? context.actMemoryDumpManifest?.step?.id ?? 'unknown-step';
    return [
      'Summarize the current coding-agent activity for an operator.',
      `Role: ${role}. Step: ${identity}.`,
      'Return approximately two concise lines, describing what the agent is doing now.',
      'Do not include headings, bullets, JSON, secrets, credentials, or speculation.',
      '',
      '--- FILTERED EVENT LOG DELTA ---',
      events,
      '--- END EVENT LOG DELTA ---',
    ].join('\n');
  }
}

export { DEFAULT_MODEL as DEFAULT_SUMMARIZER_MODEL, normalizeSummary };