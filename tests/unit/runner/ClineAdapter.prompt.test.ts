import { describe, expect, it, vi } from 'vitest';
import { ClineAdapter } from '../../../src/runner/ClineAdapter.js';
import { canonicalFacadePromptJson } from '../../../src/core/agentTools/AgentFacadePrompt.js';

const digest = `sha256:${'a'.repeat(64)}` as const;
const capability = { attemptId: 'attempt', leaseId: 'lease', claimToken: 'token', workerInstance: 'worker', expiresAt: new Date(Date.now() + 60_000).toISOString() };
const requestSchema = { $schema: 'https://json-schema.org/draft/2020-12/schema', title: 'Selected request', description: 'Selected request.', type: 'object', additionalProperties: false, required: ['selected'], properties: { selected: { type: 'string', description: 'Selected value.', enum: ['yes', 'no'] } } };
const resultSchema = { $schema: 'https://json-schema.org/draft/2020-12/schema', title: 'Selected result', description: 'Selected result.', type: 'object', additionalProperties: false, required: ['accepted'], properties: { accepted: { type: 'boolean', description: 'Whether the host accepted the bounded request.' } } };
const tool = { operationId: 'synthetic.selected@1', moduleId: 'synthetic', moduleVersion: '1', profileId: 'profile', profileDeclarationVersion: 1, requiredCapabilityIds: ['cap.read'], descriptorDigest: digest, description: 'Selected operation.', systemPromptFragment: 'Use the selected operation only.', mutability: 'read-only' as const, requestSchemaVersion: '1', resultSchemaVersion: '1', requestSchemaTitle: 'Selected request', resultSchemaTitle: 'Selected result', requestSchema, resultSchema, requestSchemaDigest: digest, resultSchemaDigest: digest, maxInputBytes: 1024, maxOutputBytes: 2048 };
const manifest: any = { manifestDigest: digest, manifestApiVersion: 1, manifestId: 'manifest-attempt', createdAt: new Date().toISOString(), expiresAt: capability.expiresAt, correlationId: 'correlation', sessionRequestId: 'session-request', attemptId: 'attempt', lease: { attemptId: 'attempt', leaseId: 'lease', workerInstance: 'worker', expiresAt: capability.expiresAt }, hostCapability: capability, workerInstance: 'worker', registrationGeneration: 1, registrationDigest: digest, profileId: 'profile', profileDeclarationVersion: 1, grantDigest: digest, target: {}, context: { status: 'compiled', redactions: [], omissions: [] }, tools: [tool] };
const runtime: any = { profileId: 'profile', declarationVersion: 1, roleId: 'role', agentSettings: { systemPrompt: 'Policy.', modelChain: [{ provider: 'provider', model: 'model' }] } };

function fixture() {
  const session = { sessionId: 'session', start: vi.fn(async () => ({ finishReason: 'completed' })), abort: vi.fn(async () => undefined), stop: vi.fn(async () => undefined), dispose: vi.fn(async () => undefined) };
  const sdk = { create: vi.fn(async () => session) };
  const adapter = new ClineAdapter({ heartbeat: vi.fn(async () => manifest.lease) } as any, sdk as any);
  return { adapter, session, sdk };
}

describe('ClineAdapter complete facade prompt', () => {
  it('passes the same complete selected facade contract to prompt and config while hiding unselected operations', async () => {
    const f = fixture();
    const host = { listTools: () => ['synthetic.selected@1'], callTool: vi.fn(async () => ({ accepted: true })) };
    await f.adapter.run(manifest, runtime, 'Task.', host, 1000);
    const start = f.session.start.mock.calls[0][0];
    expect(start.prompt).toBe(start.config.systemPrompt);
    expect(start.prompt).toContain(canonicalFacadePromptJson(requestSchema));
    expect(start.prompt).toContain(canonicalFacadePromptJson(resultSchema));
    expect(start.prompt).toContain('agent.facade shared expected failure result JSON Schema');
    expect(start.prompt).not.toContain('synthetic.unselected@1');
    expect(start.prompt).not.toContain('unselected-schema-marker');
    expect(start.config.extraTools.find((entry: any) => entry.name.includes('synthetic_selected')).inputSchema).toBe(requestSchema);
  });

  it('rejects an oversized complete facade before SDK session creation', async () => {
    const f = fixture();
    const oversizedRuntime = { ...runtime, agentSettings: { ...runtime.agentSettings, systemPrompt: 'x'.repeat(40_000) } };
    await expect(f.adapter.run(manifest, oversizedRuntime, 'Task.', { listTools: () => [], callTool: vi.fn() }, 1000)).rejects.toThrow('AGENT_FACADE_PROMPT_TOO_LARGE');
    expect(f.sdk.create).not.toHaveBeenCalled();
    expect(f.session.start).not.toHaveBeenCalled();
  });
});