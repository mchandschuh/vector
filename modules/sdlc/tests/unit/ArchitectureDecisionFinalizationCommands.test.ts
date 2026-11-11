import { describe, expect, it } from 'vitest';
import { createArchitectureDecisionFinalizationCommands } from '../../src/ArchitectureDecisionFinalizationCommands.mjs';

describe('P9-58 architecture decision finalization command', () => {
  it('registers a distinct closed command-file-compatible selection surface', () => {
    const [command] = createArchitectureDecisionFinalizationCommands();

    expect(command).toMatchObject({
      name: 'sdlc architecture decision finalize',
      command: 'sdlc architecture decision finalize',
      supportsCommandFile: true,
    });
    expect(command.inputSchema.additionalProperties).toBe(false);
    expect(command.parse({ input: '{"selectedAlternativeId":"ALT-local"}' })).toEqual({ selectedAlternativeId: 'ALT-local' });
  });

  it('delegates to the selection service with generic history, relationships, and mutation-plan façades', async () => {
    const [command] = createArchitectureDecisionFinalizationCommands();
    const input = { decisionRef: { namespace: 'team', logicalId: 'decision.a', recordId: 'decision-v1', version: 1 } };
    const context = { namespace: 'team', records: { getHistory: async () => [] }, relationships: { listByRecord: async () => [] }, mutationPlans: { execute: async () => ({ operationReceipts: [] }) } };

    await expect(command.run(input, context as never)).rejects.toMatchObject({ reasonCode: 'REFERENCE_INVALID' });
  });
});