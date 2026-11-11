import { describe, expect, it, vi } from 'vitest';
import { REQUEST_SCHEMA, type ILlmProvider, type LlmRequest } from 'llm';
import { AgentLlmProviderAdapter, type AgentLlmCompletionRequest } from '../../../src/runner/AgentLlmProviderAdapter.js';

const digest = `sha256:${'a'.repeat(64)}` as const;
const llmRequest: LlmRequest = {
  schema: REQUEST_SCHEMA,
  provider: 'openrouter',
  model: 'openai/gpt-5-nano',
  task: '{"value":"bounded"}',
  systemPrompt: 'Return only the requested structured result.',
  outputSchema: '{"type":"object"}',
};
const request: AgentLlmCompletionRequest = {
  sessionId: 'session-1',
  attemptId: 'attempt-1',
  definitionId: 'synthetic.definition',
  definitionVersion: '1.0.0',
  descriptorDigest: digest,
  target: { namespace: 'work', logicalId: 'task', recordId: 'task-v1', version: 1 },
  inputDigest: digest,
  outputSchemaDigest: digest,
  llm: llmRequest,
};

describe('AgentLlmProviderAdapter', () => {
  it('forwards one bounded request and maps structured success to native JSON', async () => {
    const provider: ILlmProvider = { complete: vi.fn(async () => ({
      schema: 'https://schemas.handschuh.dev/llm/response/v1',
      status: 'success',
      output: { $type: 'object', schema: { name: 'synthetic-output' }, value: { ok: true } },
      failedAttempts: 0,
      iterations: 1,
      errors: [],
    })) };
    const result = await new AgentLlmProviderAdapter(provider).complete(request);
    expect(provider.complete).toHaveBeenCalledWith(llmRequest);
    expect(result).toMatchObject({ status: 'completed', sessionId: 'session-1', finalContent: { kind: 'native-json', value: { ok: true }, schemaBindingDigest: digest } });
  });

  it('accepts a URI string as the structured output schema identity', async () => {
    const provider: ILlmProvider = { complete: vi.fn(async () => ({
      schema: 'https://schemas.handschuh.dev/llm/response/v1',
      status: 'success',
      output: { $type: 'object', schema: 'https://schemas.handschuh.dev/example/output/v1', value: { ok: true } },
      failedAttempts: 0,
      iterations: 1,
      errors: [],
    })) };
    await expect(new AgentLlmProviderAdapter(provider).complete(request)).resolves.toMatchObject({ status: 'completed', finalContent: { kind: 'native-json', value: { ok: true } } });
  });

  it('maps plain text success without persisting provider credentials or errors', async () => {
    const provider: ILlmProvider = { complete: vi.fn(async () => ({
      schema: 'https://schemas.handschuh.dev/llm/response/v1',
      status: 'success',
      output: { $type: 'string', schema: null, value: 'plain result' },
      failedAttempts: 0,
      iterations: 1,
      errors: [],
    })) };
    const result = await new AgentLlmProviderAdapter(provider).complete({ ...request, llm: { ...llmRequest, credentials: { apiKey: 'secret-not-a-receipt' } } });
    expect(result).toMatchObject({ status: 'completed', finalContent: { kind: 'text', text: 'plain result' } });
    expect(JSON.stringify(result)).not.toContain('secret-not-a-receipt');
  });

  it('fails closed for non-success responses and provider exceptions', async () => {
    const statuses = ['provider_error', 'output_invalid', 'attempts_exhausted'] as const;
    for (const status of statuses) {
      const provider: ILlmProvider = { complete: vi.fn(async () => ({ schema: 'https://schemas.handschuh.dev/llm/response/v1', status, output: null, failedAttempts: 1, iterations: 1, errors: [] })) };
      await expect(new AgentLlmProviderAdapter(provider).complete(request)).resolves.toMatchObject({ status: 'provider-failed', sessionId: 'session-1' });
    }
    const throwing: ILlmProvider = { complete: vi.fn(async () => { throw new Error('apiKey=secret-provider-error'); }) };
    const result = await new AgentLlmProviderAdapter(throwing).complete(request);
    expect(result).toMatchObject({ status: 'provider-failed', finishReason: 'provider-error' });
    expect(JSON.stringify(result)).not.toContain('secret-provider-error');
  });

  it('fails closed for malformed provider response envelopes', async () => {
    const malformedResponses = [
      undefined,
      { schema: 'wrong-schema', status: 'success', output: null, failedAttempts: 0, iterations: 1, errors: [] },
      { schema: 'https://schemas.handschuh.dev/llm/response/v1', status: 'success', failedAttempts: 0, iterations: 1, errors: [] },
      { schema: 'https://schemas.handschuh.dev/llm/response/v1', status: 'success', output: { $type: 'string', schema: null, value: 42 }, failedAttempts: 0, iterations: 1, errors: [] },
      { schema: 'https://schemas.handschuh.dev/llm/response/v1', status: 'success', output: { $type: 'object', schema: null, value: {} }, failedAttempts: 0, iterations: 1, errors: [] },
      { schema: 'https://schemas.handschuh.dev/llm/response/v1', status: 'success', output: { $type: 'object', schema: { name: 'synthetic-output' }, value: [] }, failedAttempts: 0, iterations: 1, errors: [] },
      { schema: 'https://schemas.handschuh.dev/llm/response/v1', status: 'success', output: null, failedAttempts: 0, iterations: 1, errors: [], extra: true },
      { schema: 'https://schemas.handschuh.dev/llm/response/v1', status: 'provider_error', output: null, failedAttempts: 1, iterations: 0, errors: [{ code: 'PROVIDER_REQUEST_FAILED', message: 'failed', phase: 'provider', extra: true }] },
    ];
    for (const response of malformedResponses) {
      const provider: ILlmProvider = { complete: vi.fn(async () => response as never) };
      await expect(new AgentLlmProviderAdapter(provider).complete(request)).resolves.toMatchObject({ status: 'provider-failed', finishReason: 'malformed-response' });
    }
  });

  it('rejects incomplete attempt identity before invoking the provider', async () => {
    const provider: ILlmProvider = { complete: vi.fn() };
    await expect(new AgentLlmProviderAdapter(provider).complete({ ...request, attemptId: '' })).rejects.toThrow('identity is incomplete');
    expect(provider.complete).not.toHaveBeenCalled();
  });

});
