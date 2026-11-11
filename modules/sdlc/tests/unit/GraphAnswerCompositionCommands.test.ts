import { describe, expect, it } from 'vitest';
import { createGraphAnswerCompositionCommands } from '../../src/GraphAnswerCompositionCommands.mjs';
import { createGraphAnswerCommands } from '../../src/GraphAnswerCommands.mjs';

describe('P9-25 graph composition command', () => {
  it('registers a distinct closed sibling command', () => {
    const [compose] = createGraphAnswerCompositionCommands(); const [provider] = createGraphAnswerCommands();
    expect(compose).toMatchObject({ name: 'sdlc graph compose', command: 'sdlc graph compose', supportsCommandFile: true }); expect(compose.name).not.toBe(provider.name); expect(compose.inputSchema.additionalProperties).toBe(false); expect(compose.parse({ input: JSON.stringify({ anchor: 'work' }) })).toEqual({ anchor: 'work' });
  });
  it('delegates the bounded result without write façades', async () => {
    const [compose] = createGraphAnswerCompositionCommands(); const context = { namespace: 'team', currentContext: { get: async () => ({ anchor: 'work', records: [{ logicalId: 'work', logicalType: 'work-item', includedBecause: 'anchor' }], paths: [], warnings: [], truncated: [], bounds: { maxDepth: 2, maxNodes: 50, maxPaths: 50 } }) }, records: { create: async () => { throw new Error('must not write'); } } };
    await expect(compose.run({ anchor: 'work' }, context)).resolves.toMatchObject({ result: { state: 'answered', authority: { isApproval: false } }, adapter: { id: 'sdlc.p9-25-graph-answer-composition' } });
  });
});