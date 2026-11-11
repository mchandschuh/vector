const PREVIEW_LIMIT = 250;
const VERBOSE_PREVIEW_LIMIT = 8_192;
const DEFAULT_ERROR_BODY_LIMIT = 250;
const ALWAYS_SENSITIVE_KEY = /password|secret|token|api[_-]?key|credential|private[_-]?key|authorization|cookie|connection(?:string|url)?|databaseurl/i;
const SAFE_ONLY_SENSITIVE_KEY = /prompt|content|context|transcript|rationale|question/i;

/** Resolves bounded local diagnostic visibility; unknown values fail closed to safe mode. */
export function resolveClineDiagnosticVisibility(env = process.env) {
  return Object.freeze({ mode: env.VECTOR_CLINE_DIAGNOSTICS === 'verbose' ? 'verbose' : 'safe', previewLimit: env.VECTOR_CLINE_DIAGNOSTICS === 'verbose' ? VERBOSE_PREVIEW_LIMIT : PREVIEW_LIMIT });
}

/**
 * Creates ClineCore instances with one safe, composable pre-model-call trace.
 * The hook is invoked by the installed Cline runtime once for every actual model
 * request, including later turns after tool execution.
 */
export async function createClineClient(sdk, options = {}, trace = defaultTrace) {
  const { diagnosticTransport, diagnosticVisibility, conversationLogger, ...coreOptions } = options;
  const fetch = diagnosticTransport ? createTracingFetch(coreOptions.fetch ?? globalThis.fetch, trace, diagnosticTransport) : coreOptions.fetch;
  const core = await sdk.ClineCore.create({ ...coreOptions, ...(fetch ? { fetch } : {}) });
  return new ClineSdkClient(core, trace, diagnosticVisibility ?? resolveClineDiagnosticVisibility(), conversationLogger);
}

/**
 * Wraps only Cline's documented local-provider transport seam. It deliberately
 * preserves the original Response and errors, so tracing cannot alter streaming
 * behavior. Successful bodies are never consumed; failed bodies are cloned and
 * bounded for provider diagnosis.
 */
export function createTracingFetch(fetchImpl, trace = defaultTrace, options = {}) {
  if (typeof fetchImpl !== 'function') throw new TypeError('CLINE_TRANSPORT_FETCH_INVALID');
  const maxErrorBodyBytes = positiveInteger(options.maxErrorBodyBytes, DEFAULT_ERROR_BODY_LIMIT);
  return async (input, init) => {
    const request = requestSummary(input, init);
    const startedAt = Date.now();
    emitTransportTrace(trace, { event: 'cline_sdk_transport_request', ...request });
    try {
      const response = await fetchImpl(input, init);
      const elapsedMs = Date.now() - startedAt;
      emitTransportTrace(trace, {
        event: 'cline_sdk_transport_response',
        ...request,
        status: response.status,
        statusText: safePreview(response.statusText ?? ''),
        ok: response.ok,
        elapsedMs,
        responseHeaders: responseHeaders(response.headers),
        ...(!response.ok ? { errorBodyPreview: await failedResponsePreview(response, maxErrorBodyBytes) } : {}),
      });
      return response;
    } catch (error) {
      emitTransportTrace(trace, {
        event: 'cline_sdk_transport_error',
        ...request,
        elapsedMs: Date.now() - startedAt,
        errorType: error?.name ?? typeof error,
        errorPreview: safePreview(error instanceof Error ? error.message : String(error)),
        errorCode: typeof error?.code === 'string' ? error.code : undefined,
        errorCauseType: error?.cause?.name ?? undefined,
        errorCausePreview: error?.cause ? safePreview(error.cause instanceof Error ? error.cause.message : String(error.cause)) : undefined,
      });
      throw error;
    }
  };
}

export class ClineSdkClient {
  constructor(core, trace = defaultTrace, diagnosticVisibility = resolveClineDiagnosticVisibility(), conversationLogger = null) {
    this.core = core;
    this.trace = trace;
    this.diagnosticVisibility = diagnosticVisibility;
    this.conversationLogger = conversationLogger;
    this.lastDiagnostic = null;
  }

  async start(input) {
    const config = { ...input.config };
    const callerHooks = config.hooks ?? {};
    const unsubscribe = this.core.subscribe?.((event) => this.handleSdkEvent(event, config));
    config.hooks = {
      ...callerHooks,
      beforeModel: async (context) => {
        this.conversationLogger?.record({ kind: 'model_request', systemPrompt: context?.request?.systemPrompt, messages: context?.request?.messages ?? [], tools: context?.request?.tools ?? [] });
        emitModelTrace({ config, context }, this.trace, this.diagnosticVisibility);
        return callerHooks.beforeModel?.(context);
      },
    };
    this.conversationLogger?.record({ kind: 'session_start', providerId: config.providerId, modelId: config.modelId, systemPrompt: config.systemPrompt, prompt: input.prompt, tools: config.extraTools?.map((tool) => ({ name: tool.name, description: tool.description, inputSchema: tool.inputSchema })) ?? [] });
    try {
      const result = await this.core.start({ ...input, config });
      const normalized = result?.result ?? result ?? {};
      if (normalized.finishReason && normalized.finishReason !== 'completed') {
        this.recordDiagnostic('cline_sdk_error', {
          config,
          finishReason: normalized.finishReason,
          errorClass: normalized.errorClass,
          error: normalized.error,
          description: describeSdkFailure(normalized),
        });
      }
      return result;
    } finally {
      unsubscribe?.();
    }
  }

  getLastDiagnostic() { return this.lastDiagnostic; }

  subscribe(...args) { return this.core.subscribe?.(...args); }
  readMessages(...args) { return this.core.readMessages?.(...args); }
  readLiveMessages(...args) { return this.core.readLiveMessages?.(...args); }
  readDisplayMessages(...args) { return this.core.readDisplayMessages?.(...args); }
  updateSessionModel(...args) { return this.core.updateSessionModel?.(...args); }
  updateSessionConnection(...args) { return this.core.updateSessionConnection?.(...args); }
  abort(...args) { return this.core.abort?.(...args); }
  stop(...args) { return this.core.stop?.(...args); }
  dispose(...args) { return this.core.dispose?.(...args); }

  handleSdkEvent(event, config) {
    const inner = event?.type === 'agent_event' ? event.payload?.event : undefined;
    if (!inner) return;
    if (inner.type === 'content_end' && inner.contentType !== 'tool') this.conversationLogger?.record({ kind: 'model_message', ...inner });
    if (inner.type === 'content_start' && inner.contentType === 'tool') this.conversationLogger?.record({ kind: 'model_tool_call', toolName: inner.toolName, toolCallId: inner.toolCallId, input: inner.input });
    if (inner.type === 'content_end' && inner.contentType === 'tool') this.conversationLogger?.record({ kind: 'tool_response', toolName: inner.toolName, toolCallId: inner.toolCallId, output: inner.output, error: inner.error });
    if (inner.type === 'error') this.conversationLogger?.record({ kind: 'model_error', errorClass: inner.errorClass, error: inner.error, recoverable: inner.recoverable, iteration: inner.iteration });
    if (inner.type === 'done') this.conversationLogger?.record({ kind: 'model_done', reason: inner.reason, text: inner.text });
    if (inner.type === 'content_end') {
      if (inner.contentType === 'text' && inner.text) this.recordDiagnostic('cline_sdk_response', { config, response: inner.text });
      if (inner.contentType === 'tool') this.recordDiagnostic('cline_sdk_tool_call', { config, toolName: inner.toolName, toolCallId: inner.toolCallId, output: inner.output, error: inner.error });
    } else if (inner.type === 'content_start' && inner.contentType === 'tool') {
      this.recordDiagnostic('cline_sdk_tool_call', { config, toolName: inner.toolName, toolCallId: inner.toolCallId, input: inner.input });
    } else if (inner.type === 'error') {
      this.recordDiagnostic('cline_sdk_error', { config, errorClass: inner.errorClass, error: inner.error, recoverable: inner.recoverable, iteration: inner.iteration, description: describeSdkFailure(inner) });
    } else if (inner.type === 'done' && inner.reason !== 'completed') {
      this.recordDiagnostic('cline_sdk_error', { config, finishReason: inner.reason, response: inner.text, description: describeSdkFailure(inner) });
    }
  }

  recordDiagnostic(event, { config, ...details }) {
    const diagnostic = Object.freeze({ event, ...modelIdentity(config), ...safeDiagnosticDetails(details, this.diagnosticVisibility) });
    this.lastDiagnostic = diagnostic;
    try { this.trace(diagnostic); } catch { /* Diagnostics must never change SDK behavior. */ }
  }
}

export function buildModelTrace(config, context, diagnosticVisibility = resolveClineDiagnosticVisibility()) {
  const request = context?.request ?? {};
  const systemPrompt = stringValue(request.systemPrompt ?? config.systemPrompt);
  const prompt = promptFromMessages(request.messages);
  const tools = sanitizeTools(request.tools ?? [], diagnosticVisibility);
  const model = context?.snapshot?.model ?? {};
  return {
    event: 'cline_sdk_start_config',
    providerId: stringValue(model.provider ?? config.providerId),
    modelId: stringValue(model.id ?? config.modelId),
    apiKeyConfigured: Boolean(config.apiKey),
    systemPrompt: safePreview(systemPrompt),
    systemPromptLength: systemPrompt.length,
    prompt: safePreview(prompt),
    promptLength: prompt.length,
    tools,
    builtInToolCount: countBuiltInTools(request.modelTools ?? config.builtInTools ?? config.builtIns ?? []),
  };
}

function emitModelTrace({ config, context }, trace, diagnosticVisibility) {
  try {
    trace(Object.freeze(buildModelTrace(config, context, diagnosticVisibility)));
  } catch {
    // Diagnostics must never change model execution behavior.
  }
}

function requestSummary(input, init) {
  const request = input instanceof Request ? input : undefined;
  const rawUrl = request?.url ?? (input instanceof URL ? input.href : typeof input === 'string' ? input : '');
  let url;
  try { url = new URL(rawUrl); } catch { return { target: 'invalid-url', method: String(init?.method ?? request?.method ?? 'GET').toUpperCase() }; }
  return {
    target: url.host,
    path: url.pathname,
    method: String(init?.method ?? request?.method ?? 'GET').toUpperCase(),
  };
}

function responseHeaders(headers) {
  const result = {};
  for (const name of ['x-request-id', 'x-openrouter-request-id', 'cf-ray', 'retry-after', 'ratelimit-limit', 'ratelimit-remaining', 'ratelimit-reset']) {
    const value = headers?.get?.(name);
    if (value) result[name] = safePreview(value);
  }
  return result;
}

async function failedResponsePreview(response, maxBytes) {
  try {
    const text = await response.clone().text();
    return safePreview(text, maxBytes);
  } catch (error) {
    return `[UNREADABLE_ERROR_BODY:${error instanceof Error ? error.name : typeof error}]`;
  }
}

function positiveInteger(value, fallback) {
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

function emitTransportTrace(trace, event) {
  try { trace(Object.freeze(compactUndefined(event))); } catch { /* Diagnostics must never change SDK behavior. */ }
}

function compactUndefined(value) {
  return Object.fromEntries(Object.entries(value).filter(([, child]) => child !== undefined));
}

function promptFromMessages(messages) {
  const userMessages = Array.isArray(messages) ? messages.filter((message) => message?.role === 'user') : [];
  const message = userMessages.at(-1) ?? messages?.at?.(-1);
  return messageContent(message?.content);
}

function messageContent(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.map((part) => typeof part === 'string' ? part : typeof part?.text === 'string' ? part.text : '').join('');
}

function sanitizeTools(tools, diagnosticVisibility) {
  return tools.map((tool) => sanitizeValue(tool, new WeakSet(), diagnosticVisibility)).filter((tool) => tool && typeof tool === 'object' && tool.name !== undefined);
}

function countBuiltInTools(tools) {
  return Array.isArray(tools) ? tools.length : 0;
}

function sanitizeValue(value, seen = new WeakSet(), diagnosticVisibility = resolveClineDiagnosticVisibility()) {
  if (value === null || typeof value !== 'object') return isSensitiveValue(value) ? '[REDACTED]' : value;
  if (seen.has(value)) return '[CIRCULAR]';
  seen.add(value);
  if (Array.isArray(value)) return value.map((item) => sanitizeValue(item, seen, diagnosticVisibility));
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, isSensitiveKey(key, diagnosticVisibility) ? '[REDACTED]' : sanitizeValue(item, seen, diagnosticVisibility)]));
}

function isSensitiveKey(key, diagnosticVisibility) {
  return ALWAYS_SENSITIVE_KEY.test(key) || (diagnosticVisibility.mode !== 'verbose' && SAFE_ONLY_SENSITIVE_KEY.test(key));
}

function isSensitiveValue(value) {
  return typeof value === 'string' && /(?:sk-|sk-ant-|Bearer\s|xox[baprs]-|postgres(?:ql)?:\/\/|(?:password|secret|token|api[_-]?key|credential|authorization)\s*[:=])/i.test(value);
}

function stringValue(value) {
  return typeof value === 'string' ? value : '';
}

function safePreview(value, limit = PREVIEW_LIMIT) {
  return value.slice(0, limit)
    .replace(/(?:api[_-]?key|authorization|cookie|credential|password|private[_-]?key|secret|token|bearer)\s*[:=]\s*[^\s,;}]+/gi, (match) => `${match.slice(0, match.search(/[:=]/))}[REDACTED]`)
    .replace(/\b(?:sk-ant-|sk-|xox[baprs]-)[A-Za-z0-9_-]+\b/gi, '[REDACTED]');
}

function defaultTrace(event) {
  console.log(JSON.stringify(event));
}

function modelIdentity(config) {
  return { providerId: stringValue(config?.providerId), modelId: stringValue(config?.modelId), apiKeyConfigured: Boolean(config?.apiKey) };
}

function safeDiagnosticDetails(details, diagnosticVisibility) {
  const safe = {};
  for (const [key, value] of Object.entries(details)) {
    if (key === 'config') continue;
    if (key === 'error' || key === 'response' || key === 'input' || key === 'output') safe[`${key}Preview`] = safePreview(stringifyDiagnostic(value, diagnosticVisibility), diagnosticVisibility.previewLimit);
    else if (key === 'description') safe.description = safePreview(stringifyDiagnostic(value, diagnosticVisibility), diagnosticVisibility.previewLimit);
    else if (value !== undefined) safe[key] = typeof value === 'string' ? safePreview(value, diagnosticVisibility.previewLimit) : value;
  }
  return safe;
}

function stringifyDiagnostic(value, diagnosticVisibility) {
  if (typeof value === 'string') return value;
  try { return JSON.stringify(sanitizeValue(value, new WeakSet(), diagnosticVisibility)) ?? ''; } catch { return '[UNSERIALIZABLE_DIAGNOSTIC]'; }
}

function describeSdkFailure(value) {
  const error = value?.error;
  const message = typeof error === 'string' ? error : error?.message;
  const name = error?.name ?? value?.name;
  const finishReason = value?.finishReason ?? value?.reason;
  const errorClass = value?.errorClass;
  return [
    finishReason ? `finishReason=${finishReason}` : '',
    errorClass ? `errorClass=${errorClass}` : '',
    name ? `errorType=${name}` : '',
    message ? `message=${message}` : '',
    value?.recoverable !== undefined ? `recoverable=${value.recoverable}` : '',
  ].filter(Boolean).join('; ') || 'Cline SDK returned an unclassified model failure.';
}