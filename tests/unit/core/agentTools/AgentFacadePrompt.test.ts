import { describe, expect, it } from 'vitest';
import { facadeFailureSchema, facadeHelpRequestSchema, facadeHelpResultSchema } from '../../../../src/core/agentTools/AgentToolFacade.js';
import { AGENT_FACADE_PROMPT_TOO_LARGE, canonicalFacadePromptJson, renderAgentFacadeSystemPrompt } from '../../../../src/core/agentTools/AgentFacadePrompt.js';

const digest = `sha256:${'a'.repeat(64)}` as const;
const schema = (title: string, description: string, extra: Record<string, unknown> = {}) => ({ $schema: 'https://json-schema.org/draft/2020-12/schema', title, description, type: 'object', additionalProperties: false, ...extra });
const tool = (operationId: string, requestSchema = schema(`${operationId} request`, 'Request.', { required: ['choice'], properties: { choice: { type: 'string', enum: ['one', 'two'], description: 'A bounded choice.' } } }), resultSchema = schema(`${operationId} result`, 'Result.', { $defs: { item: { type: 'object', description: 'Nested result item.', additionalProperties: false, required: ['ok'], properties: { ok: { type: 'boolean', description: 'Whether the item is valid.' } } } }, properties: { item: { $ref: '#/$defs/item', description: 'The nested result item.' } } })) => ({ operationId, moduleId: 'synthetic', moduleVersion: '1', profileId: 'profile', profileDeclarationVersion: 1, requiredCapabilityIds: ['cap.read'], descriptorDigest: digest, description: `Description ${operationId}.`, systemPromptFragment: `Use ${operationId}.`, mutability: 'read-only' as const, requestSchema, resultSchema, requestSchemaVersion: '1', resultSchemaVersion: '1', requestSchemaTitle: String(requestSchema.title), resultSchemaTitle: String(resultSchema.title), requestSchemaDigest: digest, resultSchemaDigest: digest, maxInputBytes: 1024, maxOutputBytes: 2048 });

describe('renderAgentFacadeSystemPrompt', () => {
  it('renders exact selected request/result schemas and generic facade schemas', () => {
    const selected = [tool('synthetic.z@1'), tool('synthetic.a@1')];
    const prompt = renderAgentFacadeSystemPrompt({ manifest: { tools: selected }, baseSystemPrompt: 'Policy.', transientPrompt: 'Task.' });
    expect(prompt.indexOf('### synthetic.a@1')).toBeLessThan(prompt.indexOf('### synthetic.z@1'));
    expect(prompt).toContain(canonicalFacadePromptJson(selected[0].requestSchema));
    expect(prompt).toContain(canonicalFacadePromptJson(selected[0].resultSchema));
    expect(prompt).toContain(canonicalFacadePromptJson(facadeHelpRequestSchema));
    expect(prompt).toContain(canonicalFacadePromptJson(facadeHelpResultSchema));
    expect(prompt).toContain(canonicalFacadePromptJson(facadeFailureSchema));
    expect(prompt).toContain('"$defs":{"item"');
    expect(prompt).toContain('"enum":["one","two"]');
  });

  it('is stable when schema object insertion order differs', () => {
    const left = tool('synthetic.same@1', schema('Request', 'Request.', { properties: { value: { description: 'Value.', type: 'string' } }, required: ['value'] }));
    const right = tool('synthetic.same@1', schema('Request', 'Request.', { required: ['value'], properties: { value: { type: 'string', description: 'Value.' } } }));
    const first = renderAgentFacadeSystemPrompt({ manifest: { tools: [left] }, baseSystemPrompt: 'Policy.', transientPrompt: 'Task.' });
    const second = renderAgentFacadeSystemPrompt({ manifest: { tools: [right] }, baseSystemPrompt: 'Policy.', transientPrompt: 'Task.' });
    expect(first).toBe(second);
  });

  it('renders only the supplied manifest tools', () => {
    const prompt = renderAgentFacadeSystemPrompt({ manifest: { tools: [tool('synthetic.selected@1')] }, baseSystemPrompt: '', transientPrompt: '' });
    expect(prompt).toContain('synthetic.selected@1');
    expect(prompt).not.toContain('synthetic.unselected@1');
    expect(prompt).not.toContain('unselected-schema-marker');
  });

  it('fails closed when the complete prompt exceeds its UTF-8 bound', () => {
    expect(() => renderAgentFacadeSystemPrompt({ manifest: { tools: [tool('synthetic.large@1')] }, baseSystemPrompt: 'Policy.', transientPrompt: 'Task.', maxBytes: 10 })).toThrow(`${AGENT_FACADE_PROMPT_TOO_LARGE}:10`);
  });
});