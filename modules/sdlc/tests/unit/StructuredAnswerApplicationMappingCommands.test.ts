import { describe, expect, it } from 'vitest';
import { createStructuredAnswerApplicationMappingCommands } from '../../src/StructuredAnswerApplicationMappingCommands.mjs';

describe('P9-30 structured answer mapping command', () => {
  it('registers a distinct closed command', () => { const [command] = createStructuredAnswerApplicationMappingCommands(); expect(command).toMatchObject({ name: 'sdlc answer mapping validate', command: 'sdlc answer mapping validate', supportsCommandFile: true }); expect(command.inputSchema.additionalProperties).toBe(false); });
  it('delegates pure mapping validation', async () => { const [command] = createStructuredAnswerApplicationMappingCommands(); const ref = { namespace: 'team', logicalId: 'x', recordId: 'x-v1', version: 1 }; await expect(command.run({ clarificationRef: ref, questionRef: ref, targetRef: ref, questionId: 'q1', target: 'requirement', operation: 'set', answerDomain: 'number', allowedValues: [], policy: { id: 'p', version: '1', digest: `sha256:${'a'.repeat(64)}` }, authority: { kind: 'human', id: 'owner' } }, {})).resolves.toMatchObject({ status: 'mapping', appliesAnswer: false, persists: false }); });
});