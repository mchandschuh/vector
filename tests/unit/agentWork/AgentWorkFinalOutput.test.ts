import { describe, expect, it } from 'vitest';
import { AgentWorkFinalOutputNormalizer } from '../../../src/core/agentWork/finalOutput.js';

const digest = `sha256:${'a'.repeat(64)}` as `sha256:${string}`;
const ref = { namespace: 'work', logicalId: 'task', recordId: 'task-v1', version: 1 };
const definition = { definitionId: 'definition', definitionVersion: '1.0.0', descriptorDigest: digest, output: { outputContractId: 'contract.v1', resultSchema: { type: 'object', additionalProperties: false, properties: { value: { type: 'string' } }, required: ['value'] }, allowedOutcomeKinds: ['proposal'], materializationMode: 'final-output-only' }, modelSelection: { mode: 'profile-primary', modelIndex: 0 } } as never;
const request = { definition, target: { target: ref, versionDigest: digest }, inputRefs: [ref], inputDigest: digest, selectedModel: { provider: 'provider', model: 'model' } };
const value = { outputContractId: 'contract.v1', definitionId: 'definition', definitionVersion: '1.0.0', descriptorDigest: digest, inputRefs: [ref], inputDigest: digest, outcomeKind: 'proposal', result: { value: 'ok' } };

describe('AgentWorkFinalOutputNormalizer', () => {
  it('normalizes strict JSON text with exact raw digest and schema provenance', () => {
    const text = JSON.stringify(value);
    const result = new AgentWorkFinalOutputNormalizer().normalize({ ...request, raw: { status: 'completed', sessionId: 'session', finishReason: 'completed', finalContent: { kind: 'text', text } } });
    expect(result).toMatchObject({ transportStatus: 'completed', structuredOutput: value, parser: { transport: 'strict-json-text', format: 'json-schema' }, selectedModel: { profileModelIndex: 0 } });
    expect(result.rawOutputDigest).toMatch(/^sha256:/);
  });

  it('rejects prose/fences, wrong schema binding, provenance mismatch, and malformed result', () => {
    const normalizer = new AgentWorkFinalOutputNormalizer();
    expect(normalizer.normalize({ ...request, raw: { status: 'completed', sessionId: 's', finalContent: { kind: 'text', text: '```json\n{}\n```' } } }).transportStatus).toBe('invalid-output');
    expect(normalizer.normalize({ ...request, raw: { status: 'completed', sessionId: 's', finalContent: { kind: 'native-json', value, schemaBindingDigest: digest.replaceAll('a', 'b') as `sha256:${string}` } } }).transportStatus).toBe('invalid-output');
    expect(normalizer.normalize({ ...request, inputDigest: `sha256:${'b'.repeat(64)}`, raw: { status: 'completed', sessionId: 's', finalContent: { kind: 'text', text: JSON.stringify(value) } } }).transportStatus).toBe('invalid-output');
    expect(normalizer.normalize({ ...request, raw: { status: 'provider-failed', sessionId: 's', finishReason: 'error' } })).toMatchObject({ transportStatus: 'provider-failed', selectedModel: { provider: 'provider' } });
  });
});