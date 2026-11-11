import assert from 'node:assert/strict';
import { buildModelTrace, ClineSdkClient, createClineClient, createTracingFetch, resolveClineDiagnosticVisibility } from '../lib/cline_sdk_client.js';

const secret = 'sk-do-not-log';
const systemPrompt = `${'system '.repeat(100)} token=${secret}`;
const prompt = `${'prompt '.repeat(100)} password=private-value`;
const trace = buildModelTrace({ providerId: 'openrouter', modelId: 'vendor/model', apiKey: secret, systemPrompt, builtIns: ['computer'] }, {
  snapshot: { model: { provider: 'snapshot-provider', id: 'snapshot-model' } },
  request: {
    systemPrompt,
    messages: [{ role: 'user', content: prompt }],
    tools: [{ name: 'read_file', description: 'Read a file', inputSchema: { type: 'object', apiKey: secret } }],
    modelTools: [{ name: 'computer' }],
  },
});

assert.equal(trace.event, 'cline_sdk_start_config');
assert.equal(trace.providerId, 'snapshot-provider');
assert.equal(trace.modelId, 'snapshot-model');
assert.equal(trace.apiKeyConfigured, true);
assert.equal(trace.systemPrompt, systemPrompt.slice(0, 250));
assert.equal(trace.systemPromptLength, systemPrompt.length);
assert.equal(trace.prompt, prompt.slice(0, 250));
assert.equal(trace.promptLength, prompt.length);
assert.equal(trace.tools[0].inputSchema.apiKey, '[REDACTED]');
assert.equal(trace.builtInToolCount, 1);
assert.equal(JSON.stringify(trace).includes(secret), false);
assert.equal(JSON.stringify(trace).includes('private-value'), false);
assert.equal(buildModelTrace({ providerId: 'openrouter', modelId: 'vendor/model', systemPrompt: `token=${secret}` }, { request: { messages: [{ role: 'user', content: `apiKey=${secret}` }], tools: [] } }).systemPrompt, 'token[REDACTED]');
assert.equal(buildModelTrace({ providerId: 'openrouter', modelId: 'vendor/model', systemPrompt: 'system' }, { request: { messages: [{ role: 'user', content: `apiKey=${secret}` }], tools: [] } }).prompt, 'apiKey[REDACTED]');
assert.ok(trace.systemPrompt.length <= 250);
assert.ok(trace.prompt.length <= 250);

let calls = 0;
let callerHookCalls = 0;
const events = [];
const core = {
  start: async ({ config }) => {
    await config.hooks.beforeModel({
      snapshot: { model: { provider: config.providerId, id: config.modelId } },
      request: { systemPrompt: config.systemPrompt, messages: [{ role: 'user', content: `call-${calls++}` }], tools: [] },
    });
    await config.hooks.beforeModel({
      snapshot: { model: { provider: config.providerId, id: config.modelId } },
      request: { systemPrompt: config.systemPrompt, messages: [{ role: 'user', content: `call-${calls++}` }], tools: [] },
    });
    return { sessionId: 'session' };
  },
};
const client = new ClineSdkClient(core, (event) => events.push(event));
await client.start({ prompt: 'ignored by model hook', config: {
  providerId: 'openrouter', modelId: 'vendor/model', apiKey: secret, systemPrompt: 'system',
  hooks: { beforeModel: async () => { callerHookCalls += 1; } },
} });
assert.equal(events.length, 2);
assert.equal(callerHookCalls, 2);
assert.deepEqual(events.map((event) => event.prompt), ['call-0', 'call-1']);

const conversation = [];
const conversationCore = {
  subscribe: (listener) => {
    listener({ type: 'agent_event', payload: { event: { type: 'content_start', contentType: 'tool', toolName: 'propose', toolCallId: 'call-1', input: { statement: 'complete proposal text' } } } });
    listener({ type: 'agent_event', payload: { event: { type: 'content_end', contentType: 'tool', toolName: 'propose', toolCallId: 'call-1', output: { status: 'rejected', reasonCode: 'FIELD_INVALID' } } } });
    listener({ type: 'agent_event', payload: { event: { type: 'content_end', contentType: 'reasoning', text: 'complete reasoning content' } } });
    listener({ type: 'agent_event', payload: { event: { type: 'content_end', contentType: 'text', text: 'Correcting the proposal.' } } });
    return () => undefined;
  },
  start: async ({ config }) => { await config.hooks.beforeModel({ request: { systemPrompt: 'exact per-turn system prompt', messages: [{ role: 'user', content: 'exact complete turn' }], tools: [{ name: 'propose' }] } }); return { finishReason: 'completed' }; },
};
const conversationClient = new ClineSdkClient(conversationCore, () => undefined, undefined, { record: (event) => conversation.push(event) });
await conversationClient.start({ prompt: 'exact transient prompt', config: { providerId: 'openrouter', modelId: 'vendor/model', systemPrompt: 'exact system prompt' } });
assert.deepEqual(conversation.find((event) => event.kind === 'session_start'), { kind: 'session_start', providerId: 'openrouter', modelId: 'vendor/model', systemPrompt: 'exact system prompt', prompt: 'exact transient prompt', tools: [] });
assert.equal(conversation.find((event) => event.kind === 'model_request').systemPrompt, 'exact per-turn system prompt');
assert.deepEqual(conversation.find((event) => event.kind === 'model_request').messages, [{ role: 'user', content: 'exact complete turn' }]);
assert.equal(conversation.find((event) => event.kind === 'model_tool_call').input.statement, 'complete proposal text');
assert.equal(conversation.find((event) => event.kind === 'tool_response').output.reasonCode, 'FIELD_INVALID');
assert.equal(conversation.find((event) => event.kind === 'model_message' && event.contentType === 'reasoning').text, 'complete reasoning content');
assert.equal(conversation.find((event) => event.kind === 'model_message' && event.contentType === 'text').text, 'Correcting the proposal.');

const diagnosticEvents = [];
const diagnosticCore = {
  subscribe: (listener) => {
    listener({ type: 'agent_event', payload: { event: { type: 'content_start', contentType: 'tool', toolName: 'write_file', toolCallId: 'call-1', input: { content: 'x'.repeat(500), apiKey: secret } } } });
    listener({ type: 'agent_event', payload: { event: { type: 'content_end', contentType: 'text', text: 'response '.repeat(100) } } });
    listener({ type: 'agent_event', payload: { event: { type: 'error', errorClass: 'auth', recoverable: false, iteration: 2, error: Object.assign(new Error(`authorization=${secret}`), { name: 'ProviderError' }) } } });
    return () => undefined;
  },
  start: async () => ({ finishReason: 'error' }),
};
const diagnosticClient = new ClineSdkClient(diagnosticCore, (event) => diagnosticEvents.push(event));
await diagnosticClient.start({ config: { providerId: 'openrouter', modelId: 'vendor/model', apiKey: secret, systemPrompt: 'system' }, prompt: 'prompt' });
assert.equal(diagnosticEvents.filter((event) => event.event === 'cline_sdk_tool_call').length, 1);
assert.equal(diagnosticEvents.some((event) => event.event === 'cline_sdk_response' && event.responsePreview.length <= 250), true);
const errorEvent = diagnosticEvents.find((event) => event.event === 'cline_sdk_error');
assert.equal(errorEvent.errorClass, 'auth');
assert.ok(errorEvent.description.includes('errorClass=auth'));
assert.ok(errorEvent.description.length <= 250);
assert.equal(JSON.stringify(diagnosticEvents).includes(secret), false);
assert.ok(diagnosticClient.getLastDiagnostic());

const clarificationTool = { questionId: 'language-choice', questionText: 'Which language should the implementation use?', rationale: 'The selected package needs one human decision.', choices: ['python', 'javascript'], content: 'print("Hello World")', token: secret, testDetail: 'password=embedded-secret' };
const safeVisibility = resolveClineDiagnosticVisibility({});
const verboseVisibility = resolveClineDiagnosticVisibility({ VECTOR_CLINE_DIAGNOSTICS: 'verbose' });
assert.deepEqual(safeVisibility, { mode: 'safe', previewLimit: 250 });
assert.deepEqual(verboseVisibility, { mode: 'verbose', previewLimit: 8192 });
assert.deepEqual(resolveClineDiagnosticVisibility({ VECTOR_CLINE_DIAGNOSTICS: 'anything-else' }), safeVisibility);
const safeToolEvents = [];
const safeToolClient = new ClineSdkClient({ subscribe: (listener) => { listener({ type: 'agent_event', payload: { event: { type: 'content_start', contentType: 'tool', toolName: 'clarification', toolCallId: 'safe', input: clarificationTool } } }); return () => undefined; }, start: async () => ({ finishReason: 'completed' }) }, (event) => safeToolEvents.push(event), safeVisibility);
await safeToolClient.start({ config: { providerId: 'openrouter', modelId: 'vendor/model', apiKey: secret, systemPrompt: 'system' }, prompt: 'prompt' });
const safeInput = safeToolEvents.find((event) => event.event === 'cline_sdk_tool_call')?.inputPreview;
assert.equal(safeInput.includes('language-choice'), false);
assert.equal(safeInput.includes('Which language'), false);
assert.equal(safeInput.includes('print("Hello World")'), false);
assert.equal(safeInput.includes(secret), false);
assert.equal(safeInput.includes('embedded-secret'), false);
const verboseToolEvents = [];
const verboseToolClient = new ClineSdkClient({ subscribe: (listener) => { listener({ type: 'agent_event', payload: { event: { type: 'content_start', contentType: 'tool', toolName: 'clarification', toolCallId: 'verbose', input: clarificationTool } } }); return () => undefined; }, start: async () => ({ finishReason: 'completed' }) }, (event) => verboseToolEvents.push(event), verboseVisibility);
await verboseToolClient.start({ config: { providerId: 'openrouter', modelId: 'vendor/model', apiKey: secret, systemPrompt: 'system' }, prompt: 'prompt' });
const verboseInput = verboseToolEvents.find((event) => event.event === 'cline_sdk_tool_call')?.inputPreview;
const verboseToolInput = JSON.parse(verboseInput);
assert.equal(verboseToolInput.questionId, 'language-choice');
assert.equal(verboseToolInput.questionText, 'Which language should the implementation use?');
assert.equal(verboseToolInput.rationale, 'The selected package needs one human decision.');
assert.equal(verboseToolInput.content, 'print("Hello World")');
assert.equal(verboseInput.includes(secret), false);
assert.equal(verboseInput.includes('embedded-secret'), false);

const transportEvents = [];
const tracedFetch = createTracingFetch(async () => new Response(JSON.stringify({ error: { message: 'invalid key sk-do-not-log' } }), {
  status: 401,
  statusText: 'Unauthorized',
  headers: { 'x-request-id': 'req-123', 'retry-after': '5', authorization: `Bearer ${secret}` },
}), (event) => transportEvents.push(event), { maxErrorBodyBytes: 1024 });
const tracedResponse = await tracedFetch('https://openrouter.ai/api/v1/chat/completions?apiKey=not-logged', { method: 'POST', headers: { Authorization: `Bearer ${secret}` } });
assert.equal(tracedResponse.status, 401);
assert.deepEqual(transportEvents.map((event) => event.event), ['cline_sdk_transport_request', 'cline_sdk_transport_response']);
assert.deepEqual(transportEvents[0], { event: 'cline_sdk_transport_request', target: 'openrouter.ai', path: '/api/v1/chat/completions', method: 'POST' });
assert.equal(transportEvents[1].status, 401);
assert.equal(transportEvents[1].responseHeaders['x-request-id'], 'req-123');
assert.ok(transportEvents[1].errorBodyPreview.includes('[REDACTED]'));
assert.equal(JSON.stringify(transportEvents).includes(secret), false);
assert.equal(JSON.stringify(transportEvents).includes('not-logged'), false);

const fetchFailureEvents = [];
const failedFetch = createTracingFetch(async () => { const error = new Error('socket reset'); error.code = 'ECONNRESET'; throw error; }, (event) => fetchFailureEvents.push(event));
await assert.rejects(() => failedFetch('https://openrouter.ai/api/v1/chat/completions'), { message: 'socket reset' });
assert.deepEqual(fetchFailureEvents.map((event) => event.event), ['cline_sdk_transport_request', 'cline_sdk_transport_error']);
assert.equal(fetchFailureEvents[1].errorCode, 'ECONNRESET');

let createdOptions;
const fakeSdk = { ClineCore: { create: async (options) => { createdOptions = options; return { start: async () => ({ sessionId: 'session' }) }; } } };
await createClineClient(fakeSdk, { clientName: 'test', diagnosticTransport: { maxErrorBodyBytes: 512 } }, () => undefined);
assert.equal(typeof createdOptions.fetch, 'function');
assert.equal('diagnosticTransport' in createdOptions, false);
console.log('cline_sdk_client_test: passed');