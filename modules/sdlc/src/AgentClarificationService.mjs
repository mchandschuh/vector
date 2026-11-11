import { createHash } from 'node:crypto';

export const SDLC_AGENT_CLARIFICATION_OPERATION_ID = 'sdlc.clarification-author.ask@1';
export const SDLC_AGENT_CLARIFICATION_EXTENSION = 'sdlc.agent-clarification';
const SUPPORTED_LANGUAGES = new Set(['javascript', 'python']);
const REQUIRED_INPUT_FIELDS = ['agentId', 'attemptId', 'sessionId', 'profileId', 'sourceAuthority', 'sourceIdempotencyKey', 'questionId', 'questionText', 'rationale', 'correlationId'];
const SAFE_TRACE_PREVIEW_LIMIT = 250;
const VERBOSE_TRACE_PREVIEW_LIMIT = 8_192;
const ALWAYS_REDACTED_TRACE_KEY = /password|secret|token|api[_-]?key|credential|private[_-]?key|authorization|cookie|connection(?:string|url)?|databaseurl/i;
const SAFE_ONLY_REDACTED_TRACE_KEY = /prompt|question|rationale|content|context|transcript/i;

/** Bounded SDLC agent-question persistence/inbox composition; answer authority remains human-only. */
export class AgentClarificationService {
  constructor(records, control, clock = () => new Date(), trace = defaultTrace) { this.records = records; this.control = control; this.clock = clock; this.trace = trace; }
  async propose(input) {
    this.traceEvent({ event: 'clarification_propose', phase: 'clarification.propose', inputKeys: inputKeys(input), inputPresence: inputPresence(input), argumentsPreview: argumentsPreview(input) });
    try { validate(input); } catch (cause) { this.traceEvent({ event: 'clarification_validation_failed', phase: 'clarification.validate', inputKeys: inputKeys(input), ...errorMetadata(cause) }); throw cause; }
    this.traceEvent({ event: 'clarification_validation_passed', phase: 'clarification.validate', inputKeys: inputKeys(input) });
    const existing = await this.records.findBySource?.(input.sourceAuthority, input.sourceIdempotencyKey);
    const requestDigest = digest(input);
    if (existing) { const provenance = agentProvenance(existing.payload); if (provenance?.requestDigest !== requestDigest) throw error('SDLC_AGENT_CLARIFICATION_SOURCE_CONFLICT'); return result(existing, provenance.waitRef, 'unchanged'); }
    const logicalId = `clarification_${requestDigest.slice(7, 39)}`;
    const payload = { status: 'open', requestedBy: { kind: 'agent', id: input.agentId }, intendedAnswerer: input.intendedAnswerer, createdAt: this.clock().toISOString(), questions: [{ questionId: input.questionId, text: input.questionText, rationale: input.rationale, required: true, answerFormat: input.answerFormat, affectedRefs: [input.target.target], blocksGates: ['implementation-start'], state: 'open' }], assumptions: input.assumptions ?? [], provenance: `${input.sourceAuthority}:${input.agentId}`, extensions: { ...(workflowExtension(input) ? { 'sdlc.clarification-workflow': workflowExtension(input) } : {}), [SDLC_AGENT_CLARIFICATION_EXTENSION]: { requestDigest, sourceAuthority: input.sourceAuthority, sourceIdempotencyKey: input.sourceIdempotencyKey, attemptId: input.attemptId, sessionId: input.sessionId, profileId: input.profileId, profileDeclarationVersion: input.profileDeclarationVersion, targetRef: input.target.target, waitRef: input.waitRef } } };
    const record = await this.records.create({ namespace: input.target.target.namespace, logicalType: 'clarification-request', logicalId, title: `Agent clarification: ${input.questionId}`, payload });
    this.traceEvent({ event: 'clarification_persisted', phase: 'clarification.persist', inputKeys: inputKeys(input), logicalId });
    let wait;
    try { wait = await this.control.enterWait({ capability: input.capability, condition: input.condition, reasonCode: 'WAIT_FOR_HUMAN_CLARIFICATION', correlationId: input.correlationId, sourceAuthority: input.sourceAuthority, sourceIdempotencyKey: `${input.sourceIdempotencyKey}:wait` }); } catch (cause) {
      const cancelledPayload = { ...record.payload, status: 'cancelled', cancellation: { reason: 'WAIT_ENTRY_FAILED', at: this.clock().toISOString() } };
      try { await this.records.update?.(record.logicalId, { payload: cancelledPayload, changeReason: 'agent clarification wait entry failed' }, record.namespace); } catch (compensationError) { throw error('SDLC_AGENT_CLARIFICATION_COMPENSATION_FAILED', compensationError); }
      throw error('SDLC_AGENT_CLARIFICATION_WAIT_FAILED', cause);
    }
    this.traceEvent({ event: 'clarification_wait_entered', phase: 'clarification.wait', inputKeys: inputKeys(input), logicalId, waitId: wait?.wait?.waitId });
    return result(record, wait.wait, 'created');
  }
  inbox(records, namespace, humanId) { return records.filter((record) => record.namespace === namespace && record.logicalType === 'clarification-request' && record.payload?.status === 'open' && record.payload?.intendedAnswerer?.kind === 'human' && record.payload?.intendedAnswerer?.id === humanId).sort((a, b) => String(a.logicalId).localeCompare(String(b.logicalId))).map((record) => ({ logicalId: record.logicalId, version: record.version, title: record.title, intendedAnswerer: record.payload.intendedAnswerer, questions: record.payload.questions.map((question) => ({ questionId: question.questionId, text: question.text, answerFormat: question.answerFormat, required: question.required, affectedRefs: question.affectedRefs, blocksGates: question.blocksGates })), authority: 'human-only' })); }
  traceEvent(event) { try { this.trace(Object.freeze(event)); } catch { /* Diagnostics must never change workflow behavior. */ } }
}
function validate(input) { const missing = REQUIRED_INPUT_FIELDS.filter((field) => typeof input?.[field] !== 'string' || input[field].trim().length === 0); if (!Number.isInteger(input?.profileDeclarationVersion)) missing.push('profileDeclarationVersion'); if (missing.length) throw error('SDLC_AGENT_CLARIFICATION_REQUIRED_INPUT', undefined, { missingFields: missing }); if (input.intendedAnswerer?.kind !== 'human' || typeof input.intendedAnswerer.id !== 'string' || !input.intendedAnswerer.id.trim()) throw error('SDLC_AGENT_CLARIFICATION_HUMAN_REQUIRED'); if (!SUPPORTED_LANGUAGES.has(input.language)) throw error('SDLC_AGENT_CLARIFICATION_LANGUAGE_UNSUPPORTED'); if (!input.target?.target || input.target.providerId !== 'sdlc.clarification-target' || !input.waitRef || !input.condition || !input.capability) throw error('SDLC_AGENT_CLARIFICATION_TARGET_INVALID'); if (input.answer !== undefined || input.disposition !== undefined) throw error('SDLC_AGENT_CLARIFICATION_ANSWER_NOT_ALLOWED'); }
function agentProvenance(payload) { const value = payload?.extensions?.[SDLC_AGENT_CLARIFICATION_EXTENSION]; return value && typeof value === 'object' && !Array.isArray(value) ? value : undefined; }
function workflowExtension(input) { const value = input?.workflowExtension; return value && typeof value === 'object' && !Array.isArray(value) ? structuredClone(value) : undefined; }
function result(record, wait, status) { return Object.freeze({ status, persisted: true, clarificationRef: { namespace: record.namespace, logicalId: record.logicalId, recordId: record.recordId, version: record.version }, questionId: record.payload.questions[0].questionId, wait: wait ? { waitId: wait.waitId, attemptId: wait.attemptId, state: wait.state } : undefined, authority: 'human-only' }); }
function digest(value) { return `sha256:${createHash('sha256').update(JSON.stringify({ attemptId: value.attemptId, sessionId: value.sessionId, profileId: value.profileId, profileDeclarationVersion: value.profileDeclarationVersion, target: value.target.target, questionId: value.questionId, questionText: value.questionText, answerFormat: value.answerFormat, language: value.language })).digest('hex')}`; }
function error(reasonCode, cause, details) { const value = new Error(reasonCode); value.code = reasonCode; if (cause) value.cause = cause; if (details) value.details = details; return value; }
function inputKeys(input) { return input !== null && typeof input === 'object' && !Array.isArray(input) ? Object.keys(input).sort() : []; }
function inputPresence(input) { return Object.fromEntries(inputKeys(input).map((key) => [key, input[key] !== undefined])); }
function argumentsPreview(input, env = process.env) { try { return redactTraceValue(input, new WeakSet(), isVerboseDiagnostics(env)).slice(0, previewLimit(env)); } catch { return '[UNSERIALIZABLE_ARGUMENTS]'; } }
function redactTraceValue(input, seen, verbose) { if (input === null || typeof input !== 'object') return JSON.stringify(redactSensitiveValue(input)); if (seen.has(input)) return '"[CIRCULAR]"'; seen.add(input); if (Array.isArray(input)) return `[${input.map((value) => redactTraceValue(value, seen, verbose)).join(',')}]`; return `{${Object.entries(input).sort(([left], [right]) => left.localeCompare(right)).map(([key, value]) => `${JSON.stringify(key)}:${isSecretKey(key, verbose) ? JSON.stringify('[REDACTED]') : redactTraceValue(value, seen, verbose)}`).join(',')}}`; }
function isSecretKey(key, verbose) { return ALWAYS_REDACTED_TRACE_KEY.test(key) || (!verbose && SAFE_ONLY_REDACTED_TRACE_KEY.test(key)); }
function redactSensitiveValue(value) { return typeof value === 'string' && /(?:sk-|sk-ant-|Bearer\s|xox[baprs]-|postgres(?:ql)?:\/\/|(?:password|secret|token|api[_-]?key|credential|authorization)\s*[:=])/i.test(value) ? '[REDACTED]' : value; }
function isVerboseDiagnostics(env) { return env.VECTOR_CLINE_DIAGNOSTICS === 'verbose'; }
function previewLimit(env) { return isVerboseDiagnostics(env) ? VERBOSE_TRACE_PREVIEW_LIMIT : SAFE_TRACE_PREVIEW_LIMIT; }
function errorMetadata(value) { return { errorCode: typeof value?.code === 'string' ? value.code : 'UNKNOWN_ERROR', errorType: value?.name ?? 'Error', message: String(value?.message ?? value).replace(/(?:password|secret|token|api[_-]?key|credential|authorization)\s*[=:]\s*\S+/gi, '[REDACTED]').slice(0, 240), ...(value?.details ? { details: value.details } : {}) }; }
function defaultTrace(event) { console.log(JSON.stringify(event)); }
