import { createHash, randomUUID } from 'node:crypto';
import type { WorkflowAttemptManifest } from '../core/workflow/WorkflowAttemptManifestService.js';
import type { WorkflowAgentRuntimeConfiguration } from '../core/workflow/contracts.js';
import type { WorkflowRunnerControlFacade } from '../core/workflow/WorkflowRunnerControlService.js';
import { SchemaValidator, type SchemaValidationIssue } from '../core/schemas/SchemaValidator.js';
import { BoundedClineSessionBudgetPolicy, type ClineSessionBudgetPolicy } from './ClineSessionPolicy.js';
import { AGENT_FACADE_HELP_OPERATION_ID, createFacadeFailure, facadeFailureSchema, facadeHelpRequestSchema, facadeHelpResultSchema, createFacadeHelp, isAgentFacadeExpectedError } from '../core/agentTools/AgentToolFacade.js';
import { renderAgentFacadeSystemPrompt } from '../core/agentTools/AgentFacadePrompt.js';

export interface ClineToolCall { readonly operationId: string; readonly input: unknown; }
export interface ClineSdkStartResult { readonly finishReason?: string; readonly error?: unknown; readonly errorClass?: string; readonly errorReported?: boolean; readonly finalContent?: string | Readonly<Record<string, unknown>>; readonly finalContentKind?: 'text' | 'native-json'; readonly schemaBindingDigest?: `sha256:${string}`; readonly result?: { readonly finishReason?: string; readonly error?: unknown; readonly errorClass?: string; readonly errorReported?: boolean; readonly finalContent?: string | Readonly<Record<string, unknown>>; readonly finalContentKind?: 'text' | 'native-json'; readonly schemaBindingDigest?: `sha256:${string}` } }
export interface ClineSdkSession { readonly sessionId: string; start(input: { readonly prompt: string; readonly config: Record<string, unknown>; readonly interactive: false }): Promise<ClineSdkStartResult>; getLastDiagnostic?(): { readonly event?: string; readonly description?: string; readonly errorPreview?: string; readonly responsePreview?: string; readonly [key: string]: unknown } | null; stop?(): Promise<void>; dispose?(): Promise<void>; abort?(): Promise<void>; }
export interface ClineSdkFactory { create(config: { readonly clientName: string; readonly backendMode: 'local' }): Promise<ClineSdkSession> }
export interface ClineToolHost { listTools(): readonly string[]; callTool(operationId: string, input: unknown): Promise<unknown>; callToolWithContext?(operationId: string, input: unknown, context: { readonly sessionId: string; readonly attemptId: string }): Promise<unknown>; getTerminalToolResult?(operationId: string): unknown; }
export interface ClineAdapterResult { readonly sessionId: string; readonly finishReason: string; readonly toolCalls: number; readonly cleanedUp: boolean; readonly rawCompletion: import('../core/agentWork/finalOutput.js').AgentSessionRawCompletion; }
export interface ClineSdkTool { readonly name: string; readonly description: string; readonly inputSchema: Record<string, unknown>; execute(input: unknown, context: { sessionId?: string }): Promise<unknown>; }
export interface ClineTraceEvent { readonly event: string; readonly phase: string; readonly [key: string]: unknown; }
export interface ClineConversationLogger { record(event: Record<string, unknown>): void; }
export interface ClineFailureReceipt { readonly phase: string; readonly operationId?: string; readonly sessionId?: string; readonly toolCalls: number; readonly toolCallAttempts: number; readonly errorCode: string; readonly errorType: string; readonly errorClass?: string; readonly message: string; readonly at: string; }
export type ClineTraceSink = (event: ClineTraceEvent) => void;
const SAFE_TRACE_PREVIEW_LIMIT = 250;
const VERBOSE_TRACE_PREVIEW_LIMIT = 8_192;
const ALWAYS_REDACTED_TRACE_KEY = /password|secret|token|api[_-]?key|credential|private[_-]?key|authorization|cookie|connection(?:string|url)?|databaseurl/i;
const SAFE_ONLY_REDACTED_TRACE_KEY = /prompt|question|rationale|content|context|transcript/i;

/** Fresh local Cline session adapter; it never grants authority or persists transcript/output. */
export class ClineAdapter {
  private session?: ClineSdkSession; private cleaned = false; private heartbeatTimer?: ReturnType<typeof setInterval>; private toolCalls = 0; private toolCallAttempts = 0; private lastFailureReceipt?: ClineFailureReceipt;
  private readonly schemas = new SchemaValidator();
  constructor(private readonly control: Pick<WorkflowRunnerControlFacade, 'heartbeat'>, private readonly sdk: ClineSdkFactory, private readonly now: () => number = Date.now, private readonly setTimer = setInterval, private readonly clearTimer = clearInterval, private readonly trace: ClineTraceSink = defaultTrace, private readonly setTimeoutFn = setTimeout, private readonly clearTimeoutFn = clearTimeout, private readonly conversationLogger?: ClineConversationLogger, private readonly sessionBudgetPolicy: ClineSessionBudgetPolicy = new BoundedClineSessionBudgetPolicy()) {}
  getLastFailureReceipt(): ClineFailureReceipt | undefined { return this.lastFailureReceipt; }
  async run(manifest: WorkflowAttemptManifest, runtime: WorkflowAgentRuntimeConfiguration, transientPrompt: string, host: ClineToolHost, heartbeatMs = 5_000, sessionTimeoutMs = 120_000): Promise<ClineAdapterResult> {
    this.cleaned = false; this.toolCalls = 0; this.toolCallAttempts = 0; this.lastFailureReceipt = undefined;
    let phase = 'session.start';
    this.traceEvent({ event: 'cline_session_start', phase, attemptId: manifest.attemptId, sessionRequestId: manifest.sessionRequestId, toolCount: manifest.tools.length, toolCalls: 0 });
    try {
      if (new Date(manifest.expiresAt).getTime() <= this.now()) throw new Error('WORKFLOW_CLINE_MANIFEST_EXPIRED');
      const builtIns: readonly string[] = [];
      const budget = this.sessionBudgetPolicy.resolve({ manifest, heartbeatMs, sessionTimeoutMs, nowMs: this.now() });
      const selected = runtime.agentSettings.modelChain[0];
      if (!selected || runtime.profileId !== manifest.profileId || runtime.declarationVersion !== manifest.profileDeclarationVersion) throw new Error('WORKFLOW_CLINE_RUNTIME_PROFILE_MISMATCH');
      const systemPrompt = renderAgentFacadeSystemPrompt({ manifest, baseSystemPrompt: runtime.agentSettings.systemPrompt, transientPrompt });
      this.session = await this.sdk.create({ clientName: 'vector-attempt-runner', backendMode: 'local' });
      this.traceEvent({ event: 'cline_session_created', phase, sessionId: this.session.sessionId, attemptId: manifest.attemptId });
      this.heartbeatTimer = this.setTimer(() => { void this.heartbeat(manifest).catch((error) => { this.traceEvent({ event: 'cline_heartbeat_failed', phase: 'heartbeat', attemptId: manifest.attemptId, ...errorMetadata(error), toolCalls: this.toolCalls }); void this.cleanup(); }); }, budget.heartbeatMs);
      phase = 'sdk.session.start';
      let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
      try {
        const start = this.session.start({ prompt: systemPrompt, interactive: false, config: { mode: 'act', sessionId: this.session.sessionId || `attempt-${manifest.attemptId}-${randomUUID()}`, providerId: selected.provider, modelId: selected.model, apiKey: runtime.apiKey, systemPrompt, cwd: process.cwd(), workspaceRoot: process.cwd(), enableTools: false, enableSpawnAgent: false, disableMcpSettingsTools: true, enableAgentTeams: false, extraTools: this.extraTools(manifest, host), builtIns } });
        const timeout = new Promise<never>((_, reject) => { timeoutHandle = this.setTimeoutFn(() => reject(Object.assign(new Error('WORKFLOW_CLINE_SESSION_TIMEOUT'), { code: 'WORKFLOW_CLINE_SESSION_TIMEOUT' })), budget.sessionTimeoutMs); });
        const result = await Promise.race([start, timeout]);
        const normalizedResult = result.result ?? result;
        const finishReason = normalizedResult.finishReason ?? 'unknown';
        const rawCompletion = captureRawCompletion(this.session.sessionId, finishReason, normalizedResult);
        if (finishReason !== 'completed') {
          const diagnostic = this.session.getLastDiagnostic?.();
          const startupFailure = { name: 'ClineSdkSessionError', code: `WORKFLOW_CLINE_SDK_${finishReason.toUpperCase()}`, errorClass: normalizedResult.errorClass ?? diagnostic?.errorClass ?? 'unknown', message: normalizedResult.error ?? diagnostic?.description ?? diagnostic?.errorPreview ?? `SDK session returned finishReason=${finishReason} without a detailed error payload.` };
          this.recordFailure(startupFailure, phase);
          this.traceEvent({ event: 'cline_session_failed', phase, attemptId: manifest.attemptId, sessionId: this.session?.sessionId, toolCalls: this.toolCalls, toolCallAttempts: this.toolCallAttempts, ...errorMetadata(startupFailure) });
        }
        phase = 'session.cleanup';
        const cleanedUp = await this.cleanup();
        this.traceEvent({ event: 'cline_session_complete', phase, sessionId: this.session.sessionId, attemptId: manifest.attemptId, finishReason, toolCalls: this.toolCalls, toolCallAttempts: this.toolCallAttempts, cleanedUp });
        return { sessionId: this.session.sessionId, finishReason, toolCalls: this.toolCalls, cleanedUp, rawCompletion };
      } finally {
        if (timeoutHandle) this.clearTimeoutFn(timeoutHandle);
      }
    } catch (error) {
      this.recordFailure(error, phase);
      this.traceEvent({ event: 'cline_session_failed', phase, attemptId: manifest.attemptId, sessionId: this.session?.sessionId, toolCalls: this.toolCalls, toolCallAttempts: this.toolCallAttempts, ...errorMetadata(error) });
      await this.cleanup();
      throw error;
    }
  }
  async callTool(manifest: WorkflowAttemptManifest, host: ClineToolHost, operationId: string, input: unknown, sessionId = this.session?.sessionId): Promise<unknown> {
    this.toolCallAttempts += 1;
    const attempt = this.toolCallAttempts;
    this.traceEvent({ event: 'cline_tool_call_attempt', phase: 'adapter.tool-call', operationId, attempt, toolCalls: this.toolCalls, inputKeys: inputKeys(input), inputPresence: inputPresence(input), argumentsPreview: argumentsPreview(input) });
    let phase = 'adapter.heartbeat';
    try {
      await this.heartbeat(manifest);
      phase = 'adapter.authorization';
      const effectiveSessionId = sessionId ?? this.session?.sessionId;
      if (!this.session || !effectiveSessionId || effectiveSessionId !== this.session.sessionId) throw new Error('WORKFLOW_CLINE_TOOL_NOT_ALLOWED');
      if (operationId === AGENT_FACADE_HELP_OPERATION_ID) {
        phase = 'adapter.help-validation';
        if (!this.schemas.validate(facadeHelpRequestSchema, input).valid) return this.facadeFailure(undefined, operationId, 'AGENT_FACADE_INPUT_INVALID', 'HELP_INPUT_INVALID', 'Facade help expects an empty object or one exact command string.', true, 'Call help() with {} or call help(command) with one selected operation ID.');
        const commandValue = input && typeof input === 'object' && !Array.isArray(input) ? (input as Record<string, unknown>).command : undefined;
        const command = typeof commandValue === 'string' ? commandValue : undefined;
        return validateFacadeOutput(createFacadeHelp(manifest.tools, command), this.schemas);
      }
      const selectedTool = manifest.tools.find((tool) => tool.operationId === operationId);
      if (!selectedTool || !host.listTools().includes(operationId)) {
        const terminalResult = selectedTool ? host.getTerminalToolResult?.(operationId) : undefined;
        if (selectedTool && terminalResult !== undefined) return validateOutput(selectedTool, terminalResult, this.schemas);
        return this.facadeFailure(selectedTool, operationId, 'AGENT_FACADE_OPERATION_UNAVAILABLE', 'OPERATION_NOT_AVAILABLE', selectedTool ? 'The selected operation is not currently available through the host facade.' : 'The requested operation is not selected for this attempt.', true, selectedTool ? 'Call help(command) for the selected operation and retry when the host is available.' : 'Call help() and choose one of the selected operation IDs.');
      }
      const tool = selectedTool;
      phase = 'adapter.input-validation';
      try { validateInput(tool, input, this.schemas); } catch (error) {
        if (isExpectedInputFailure(error)) return this.facadeFailure(tool, operationId, error.code, error.reasonCode, error.message, true, error.validationErrors?.length ? 'Correct every listed validation issue and retry the same operation.' : 'Reduce the request to the stated size limit and retry the same operation.', error.validationErrors);
        throw error;
      }
      this.traceEvent({ event: 'cline_adapter_validation_passed', phase, operationId, attempt, toolCalls: this.toolCalls });
      this.toolCalls++;
      phase = 'host.callTool';
      this.conversationLogger?.record({ kind: 'host_tool_call', operationId, attempt, sessionId: effectiveSessionId, input });
      this.traceEvent({ event: 'cline_host_call', phase, operationId, attempt, toolCalls: this.toolCalls, inputKeys: inputKeys(input), inputPresence: inputPresence(input), argumentsPreview: argumentsPreview(input) });
      const output = host.callToolWithContext
        ? await host.callToolWithContext(operationId, input, { sessionId: effectiveSessionId, attemptId: manifest.attemptId })
        : await host.callTool(operationId, input);
      this.conversationLogger?.record({ kind: 'host_tool_response', operationId, attempt, sessionId: effectiveSessionId, output });
      this.traceEvent({ event: 'cline_host_call_complete', phase, operationId, attempt, toolCalls: this.toolCalls, outputType: output === null ? 'null' : typeof output });
      phase = 'adapter.output-validation';
      const validated = validateOutput(tool, output, this.schemas);
      this.traceEvent({ event: 'cline_tool_call_complete', phase, operationId, attempt, toolCalls: this.toolCalls });
      return validated;
    } catch (error) {
      if (isAgentFacadeExpectedError(error)) return this.facadeFailure(manifest.tools.find((tool) => tool.operationId === operationId), operationId, error.errorCode, error.reasonCode, error.message, error.retryable, error.recoveryHint);
      this.conversationLogger?.record({ kind: 'host_tool_error', operationId, attempt, error: error instanceof Error ? error.message : String(error) });
      this.recordFailure(error, phase, operationId);
      this.traceEvent({ event: 'cline_tool_call_failed', phase, operationId, attempt, toolCalls: this.toolCalls, ...errorMetadata(error) });
      await this.cleanup();
      throw error;
    }
  }
  async cleanup(): Promise<boolean> { if (this.cleaned) return true; this.cleaned = true; if (this.heartbeatTimer) this.clearTimer(this.heartbeatTimer); await this.session?.abort?.(); await this.session?.stop?.(); await this.session?.dispose?.(); this.traceEvent({ event: 'cline_session_cleanup', phase: 'session.cleanup', sessionId: this.session?.sessionId, toolCalls: this.toolCalls, toolCallAttempts: this.toolCallAttempts }); return true; }
  private async heartbeat(manifest: WorkflowAttemptManifest): Promise<void> { if (new Date(manifest.expiresAt).getTime() <= this.now()) throw new Error('WORKFLOW_CLINE_MANIFEST_EXPIRED'); await this.control.heartbeat({ capability: manifest.hostCapability, sourceIdempotencyKey: `heartbeat:${manifest.attemptId}`, leaseDurationMs: 60_000 }); }
  private extraTools(manifest: WorkflowAttemptManifest, host: ClineToolHost): readonly ClineSdkTool[] {
    const help = Object.freeze({
      name: providerToolName(AGENT_FACADE_HELP_OPERATION_ID),
      description: 'Describe the selected agent facade or one selected operation. Use this before guessing a command or after an expected facade failure.',
      inputSchema: facadeHelpRequestSchema,
      execute: (input: unknown, context: { readonly sessionId?: string }) => { this.traceEvent({ event: 'cline_facade_help_execute', phase: 'sdk.extraTools.execute', operationId: AGENT_FACADE_HELP_OPERATION_ID, toolCalls: this.toolCalls, inputKeys: inputKeys(input), inputPresence: inputPresence(input), argumentsPreview: argumentsPreview(input) }); return this.callTool(manifest, host, AGENT_FACADE_HELP_OPERATION_ID, input, context.sessionId); },
    });
    return [help, ...manifest.tools.map((tool) => Object.freeze({
      // OpenAI-compatible providers reject Vector operation IDs containing
      // namespace/version punctuation such as `.` and `@`. This alias is only
      // model-facing: the closure retains and authorizes the original pinned ID.
      name: providerToolName(tool.operationId),
      description: `Canonical operation ID: ${tool.operationId}. ${tool.description} ${tool.documentation?.summary ?? ''} Use help(command) for parameters, examples, and related operations. All authority remains host-enforced.`,
      inputSchema: tool.requestSchema ?? { $schema: 'https://json-schema.org/draft/2020-12/schema', title: `${tool.operationId} request`, description: 'Closed empty request.', type: 'object', additionalProperties: false },
      execute: (input: unknown, context: { readonly sessionId?: string }) => { this.traceEvent({ event: 'cline_extra_tool_execute', phase: 'sdk.extraTools.execute', operationId: tool.operationId, toolCalls: this.toolCalls, inputKeys: inputKeys(input), inputPresence: inputPresence(input), argumentsPreview: argumentsPreview(input) }); return this.callTool(manifest, host, tool.operationId, input, context.sessionId); },
    }))];
  }
  private facadeFailure(tool: WorkflowAttemptManifest['tools'][number] | undefined, operationId: string, errorCode: string, reasonCode: string, message: string, retryable: boolean, recoveryHint: string, validationErrors?: readonly SchemaValidationIssue[]): unknown { return validateFacadeOutput(createFacadeFailure(tool, operationId, errorCode, reasonCode, message, retryable, recoveryHint, validationErrors), this.schemas); }
  private recordFailure(error: unknown, phase: string, operationId?: string): void { if (this.lastFailureReceipt) return; this.lastFailureReceipt = Object.freeze({ phase, ...(operationId ? { operationId } : {}), ...(this.session?.sessionId ? { sessionId: this.session.sessionId } : {}), toolCalls: this.toolCalls, toolCallAttempts: this.toolCallAttempts, ...errorMetadata(error), at: new Date(this.now()).toISOString() }); }
  private traceEvent(event: ClineTraceEvent): void { try { this.trace(Object.freeze(event)); } catch { /* Diagnostics must never change workflow behavior. */ } }
}
function validateInput(tool: WorkflowAttemptManifest['tools'][number], input: unknown, schemas: SchemaValidator): void { if (Buffer.byteLength(JSON.stringify(input) ?? 'null', 'utf8') > tool.maxInputBytes) throw Object.assign(new Error('Input exceeds the selected operation size limit.'), { code: 'WORKFLOW_CLINE_INPUT_TOO_LARGE', reasonCode: 'INPUT_TOO_LARGE' }); if (tool.requestSchema) { const result = schemas.validate(tool.requestSchema as Record<string, unknown>, input); if (!result.valid) throw Object.assign(new Error('Input does not match the selected operation request schema.'), { code: 'WORKFLOW_CLINE_INPUT_INVALID', reasonCode: 'INPUT_INVALID', validationErrors: result.errors }); } }
function isExpectedInputFailure(error: unknown): error is Error & { code: string; reasonCode: string; validationErrors?: readonly SchemaValidationIssue[] } { return Boolean(error && typeof error === 'object' && ['WORKFLOW_CLINE_INPUT_TOO_LARGE', 'WORKFLOW_CLINE_INPUT_INVALID'].includes((error as { code?: unknown }).code as string) && typeof (error as { reasonCode?: unknown }).reasonCode === 'string'); }
function validateFacadeOutput(output: unknown, schemas: SchemaValidator): unknown { if (output && typeof output === 'object' && Object.hasOwn(output, 'facadeFailure')) { if (!schemas.validate(facadeFailureSchema, output).valid) throw new Error('WORKFLOW_CLINE_FACADE_FAILURE_INVALID'); return output; } if (output && typeof output === 'object' && (output as { kind?: unknown }).kind) { if (!schemas.validate(facadeHelpResultSchema, output).valid) throw new Error('WORKFLOW_CLINE_FACADE_HELP_INVALID'); } return output; }
function captureRawCompletion(sessionId: string, finishReason: string, result: ClineSdkStartResult): import('../core/agentWork/finalOutput.js').AgentSessionRawCompletion {
  const status = finishReason === 'completed' ? 'completed' : finishReason === 'cancelled' ? 'cancelled' : 'provider-failed';
  if (result.finalContentKind === 'native-json' && result.finalContent && typeof result.finalContent === 'object' && result.schemaBindingDigest) return Object.freeze({ status, sessionId, finishReason, finalContent: Object.freeze({ kind: 'native-json', value: Object.freeze(result.finalContent), schemaBindingDigest: result.schemaBindingDigest }) });
  if (result.finalContentKind === 'text' && typeof result.finalContent === 'string') return Object.freeze({ status, sessionId, finishReason, finalContent: Object.freeze({ kind: 'text', text: result.finalContent }) });
  return Object.freeze({ status, sessionId, finishReason });
}
function providerToolName(operationId: string): string { const normalized = operationId.replace(/[^A-Za-z0-9_-]/g, '_').replace(/_+/g, '_').replace(/^_+|_+$/g, '') || 'tool'; const digest = createHash('sha256').update(operationId, 'utf8').digest('hex').slice(0, 12); return `vdb_${normalized.slice(0, 47)}_${digest}`; }
function validateOutput(tool: WorkflowAttemptManifest['tools'][number], output: unknown, schemas: SchemaValidator): unknown { const redacted = JSON.parse((JSON.stringify(output) ?? 'null').replace(/(?:password|secret|token|api[_-]?key)\s*[=:]\s*[^\s,}]+/gi, '[REDACTED]')); if (Buffer.byteLength(JSON.stringify(redacted) ?? 'null', 'utf8') > tool.maxOutputBytes) throw new Error('WORKFLOW_CLINE_OUTPUT_TOO_LARGE'); if (tool.resultSchema && !schemas.validate(tool.resultSchema as Record<string, unknown>, redacted).valid) throw new Error('WORKFLOW_CLINE_OUTPUT_INVALID'); return redacted; }
function inputKeys(input: unknown): readonly string[] { return input !== null && typeof input === 'object' && !Array.isArray(input) ? Object.keys(input as Record<string, unknown>).sort() : []; }
function inputPresence(input: unknown): Record<string, boolean> { return inputKeys(input).reduce<Record<string, boolean>>((result, key) => { result[key] = (input as Record<string, unknown>)[key] !== undefined; return result; }, {}); }
function argumentsPreview(input: unknown, env: NodeJS.ProcessEnv = process.env): string { try { return redactTraceValue(input, new WeakSet<object>(), isVerboseDiagnostics(env)).slice(0, previewLimit(env)); } catch { return '[UNSERIALIZABLE_ARGUMENTS]'; } }
function redactTraceValue(input: unknown, seen: WeakSet<object>, verbose: boolean): string { if (input === null || typeof input !== 'object') return JSON.stringify(redactSensitiveValue(input)); if (seen.has(input)) return '"[CIRCULAR]"'; seen.add(input); if (Array.isArray(input)) return `[${input.map((value) => redactTraceValue(value, seen, verbose)).join(',')}]`; return `{${Object.entries(input as Record<string, unknown>).sort(([left], [right]) => left.localeCompare(right)).map(([key, value]) => `${JSON.stringify(key)}:${isRedactedKey(key, verbose) ? JSON.stringify('[REDACTED]') : redactTraceValue(value, seen, verbose)}`).join(',')}}`; }
function isRedactedKey(key: string, verbose: boolean): boolean { return ALWAYS_REDACTED_TRACE_KEY.test(key) || (!verbose && SAFE_ONLY_REDACTED_TRACE_KEY.test(key)); }
function redactSensitiveValue(value: unknown): unknown { return typeof value === 'string' && /(?:sk-|sk-ant-|Bearer\s|xox[baprs]-|postgres(?:ql)?:\/\/|(?:password|secret|token|api[_-]?key|credential|authorization)\s*[:=])/i.test(value) ? '[REDACTED]' : value; }
function isVerboseDiagnostics(env: NodeJS.ProcessEnv): boolean { return env.VECTOR_CLINE_DIAGNOSTICS === 'verbose'; }
function previewLimit(env: NodeJS.ProcessEnv): number { return isVerboseDiagnostics(env) ? VERBOSE_TRACE_PREVIEW_LIMIT : SAFE_TRACE_PREVIEW_LIMIT; }
function errorMetadata(error: unknown): { readonly errorCode: string; readonly errorType: string; readonly errorClass?: string; readonly message: string } { const value = error as { code?: unknown; name?: unknown; message?: unknown; errorClass?: unknown } | undefined; const rawMessage = typeof value?.message === 'string' ? value.message : value?.message && typeof value.message === 'object' && typeof (value.message as { message?: unknown }).message === 'string' ? (value.message as { message: string }).message : String(error); const message = sanitizeMessage(rawMessage); return { errorCode: typeof value?.code === 'string' ? value.code : rawMessage ? rawMessage.slice(0, 120) : 'UNKNOWN_ERROR', errorType: typeof value?.name === 'string' ? value.name : error instanceof Error ? 'Error' : typeof error, ...(typeof value?.errorClass === 'string' ? { errorClass: value.errorClass.slice(0, 64) } : {}), message: message.slice(0, 240) }; }
function sanitizeMessage(message: string): string { return message.replace(/(?:password|secret|token|api[_-]?key|credential|authorization|system[_ -]?prompt|transcript|context)\s*[=:]\s*\S+/gi, '[REDACTED]'); }
function defaultTrace(event: ClineTraceEvent): void { console.log(JSON.stringify(event)); }
