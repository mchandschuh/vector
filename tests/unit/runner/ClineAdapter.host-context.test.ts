import { describe, expect, it, vi } from 'vitest';
import { ClineAdapter } from '../../../src/runner/ClineAdapter.js';

const digest = `sha256:${'a'.repeat(64)}` as const;
const capability = { attemptId: 'attempt', leaseId: 'lease', claimToken: 'token', workerInstance: 'worker', expiresAt: new Date(Date.now() + 60_000).toISOString() };
const manifest: any = {
  manifestDigest: digest, manifestApiVersion: 1, manifestId: 'manifest-attempt', createdAt: new Date().toISOString(), expiresAt: capability.expiresAt,
  correlationId: 'correlation', sessionRequestId: 'session-request', attemptId: 'attempt', lease: { attemptId: 'attempt', leaseId: 'lease', workerInstance: 'worker', expiresAt: capability.expiresAt },
  hostCapability: capability, workerInstance: 'worker', registrationGeneration: 1, registrationDigest: digest, profileId: 'profile', profileDeclarationVersion: 1, grantDigest: digest, target: {}, context: { status: 'compiled', redactions: [], omissions: [] },
  tools: [{ operationId: 'tool.read', moduleId: 'synthetic', moduleVersion: '1', profileId: 'profile', profileDeclarationVersion: 1, requiredCapabilityIds: ['cap.read'], descriptorDigest: digest, mutability: 'read-only', requestSchemaVersion: '1', resultSchemaVersion: '1', requestSchemaTitle: 'Request', resultSchemaTitle: 'Result', requestSchema: { $schema: 'https://json-schema.org/draft/2020-12/schema', type: 'object', additionalProperties: false, properties: { value: { type: 'string' } } }, resultSchema: { $schema: 'https://json-schema.org/draft/2020-12/schema', type: 'object', additionalProperties: false, properties: { ok: { type: 'boolean' } } }, maxInputBytes: 100, maxOutputBytes: 100 }],
};

describe('ClineAdapter host context', () => {
  it('passes the active session and attempt identity to host validation', async () => {
    const session = { sessionId: 'session', start: vi.fn(async () => ({ finishReason: 'completed' })), abort: vi.fn(async () => undefined), stop: vi.fn(async () => undefined), dispose: vi.fn(async () => undefined) };
    const host = { listTools: () => ['tool.read'], callTool: vi.fn(async () => ({ ok: true })), callToolWithContext: vi.fn(async () => ({ ok: true })) };
    const adapter = new ClineAdapter({ heartbeat: vi.fn(async () => capability) } as any, { create: vi.fn(async () => session) } as any);
    await adapter.run(manifest, { profileId: 'profile', declarationVersion: 1, roleId: 'role', agentSettings: { systemPrompt: 'Policy.', modelChain: [{ provider: 'provider', model: 'model' }] } }, 'Task.', host, 1000);
    await adapter.callTool(manifest, host, 'tool.read', { value: 'bounded' }, 'session');
    expect(host.callToolWithContext).toHaveBeenCalledWith('tool.read', { value: 'bounded' }, { sessionId: 'session', attemptId: 'attempt' });
    expect(host.callTool).not.toHaveBeenCalled();
  });

  it('returns structured rejected tool feedback to the model without treating expected validation as an adapter failure', async () => {
    const session = { sessionId: 'session', start: vi.fn(async () => ({ finishReason: 'completed' })), abort: vi.fn(async () => undefined), stop: vi.fn(async () => undefined), dispose: vi.fn(async () => undefined) };
    const host = {
      listTools: () => ['tool.read'],
      callTool: vi.fn(async () => ({
        status: 'rejected', feedbackVersion: 1, authority: 'deterministic-validation-required', errorCode: 'EXAMPLE_REJECTED', reasonCode: 'FIELD_INVALID', message: 'Fix the field.', retryable: true,
        correction: { field: 'value', requirement: 'Use a bounded value.', nextAction: 'Retry with a bounded value.' },
      })),
      callToolWithContext: vi.fn(async () => ({
        status: 'rejected', feedbackVersion: 1, authority: 'deterministic-validation-required', errorCode: 'EXAMPLE_REJECTED', reasonCode: 'FIELD_INVALID', message: 'Fix the field.', retryable: true,
        correction: { field: 'value', requirement: 'Use a bounded value.', nextAction: 'Retry with a bounded value.' },
      })),
    };
    const feedbackManifest = { ...manifest, tools: [{ ...manifest.tools[0], resultSchema: {
      $schema: 'https://json-schema.org/draft/2020-12/schema', title: 'Feedback result', description: 'Structured host feedback.', type: 'object', additionalProperties: false,
      required: ['status', 'feedbackVersion', 'authority', 'errorCode', 'reasonCode', 'message', 'retryable', 'correction'],
      properties: {
        status: { const: 'rejected' }, feedbackVersion: { const: 1 }, authority: { const: 'deterministic-validation-required' }, errorCode: { type: 'string' }, reasonCode: { type: 'string' }, message: { type: 'string' }, retryable: { type: 'boolean' },
        correction: { type: 'object', additionalProperties: false, required: ['field', 'requirement', 'nextAction'], properties: { field: { type: 'string' }, requirement: { type: 'string' }, nextAction: { type: 'string' } } },
      },
    } }] };
    feedbackManifest.tools[0].maxOutputBytes = 4096;
    const adapter = new ClineAdapter({ heartbeat: vi.fn(async () => capability) } as any, { create: vi.fn(async () => session) } as any);
    await adapter.run(feedbackManifest, { profileId: 'profile', declarationVersion: 1, roleId: 'role', agentSettings: { systemPrompt: 'Policy.', modelChain: [{ provider: 'provider', model: 'model' }] } }, 'Task.', host, 1000);
    await expect(adapter.callTool(feedbackManifest, host, 'tool.read', { value: 'bad' }, 'session')).resolves.toMatchObject({ status: 'rejected', reasonCode: 'FIELD_INVALID', retryable: true });
  });
});