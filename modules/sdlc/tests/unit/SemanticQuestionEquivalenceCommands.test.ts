import { describe, expect, it } from 'vitest';
import { createSemanticQuestionEquivalenceCommands } from '../../src/SemanticQuestionEquivalenceCommands.mjs';

describe('P9-28 semantic question equivalence command', () => {
  it('registers a distinct closed command-file-compatible surface', () => { const [command] = createSemanticQuestionEquivalenceCommands(); expect(command).toMatchObject({ name: 'sdlc clarification equivalence-key', command: 'sdlc clarification equivalence-key', supportsCommandFile: true }); expect(command.inputSchema.additionalProperties).toBe(false); });
  it('derives a pure companion key without persistence', async () => { const [command] = createSemanticQuestionEquivalenceCommands(); const input = { issueKind: 'ambiguity', decisionTarget: 'performance', requestedField: 'latency threshold', affectedRefs: [], answerDomain: 'number', policyVersion: 'phase09-ambiguity@1.0.0', prompt: 'What latency?', questionId: 'q1' }; await expect(command.run(input, { records: { create: async () => { throw new Error('must not persist'); } } })).resolves.toMatchObject({ companionQuestionId: 'q1', authoritative: false, createsQuestion: false, persists: false }); });
});