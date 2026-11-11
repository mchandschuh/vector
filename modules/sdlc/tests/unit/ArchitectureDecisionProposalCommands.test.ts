import { describe, expect, it, vi } from 'vitest';
import { createArchitectureDecisionProposalCommands } from '../../src/ArchitectureDecisionProposalCommands.mjs';

describe('P9-57 architecture decision proposal command', () => {
  it('registers a distinct closed command-file-compatible public surface', () => {
    const [command] = createArchitectureDecisionProposalCommands();

    expect(command).toMatchObject({
      name: 'sdlc architecture decision proposals apply',
      command: 'sdlc architecture decision proposals apply',
      supportsCommandFile: true,
    });
    expect(command.inputSchema.additionalProperties).toBe(false);
    expect(command.builder).toBeTypeOf('function');
    expect(command.parse({ input: '{"decisionRef":{}}' })).toEqual({ decisionRef: {} });
  });

  it('routes exact proposal input and namespace to the generic records service', async () => {
    const [command] = createArchitectureDecisionProposalCommands();
    const input = { decisionRef: { namespace: 'team', logicalId: 'decision.architecture', recordId: 'decision-v1', version: 1 }, sourceIdempotencyKey: 'proposal-1', proposal: { summary: 'Bounded proposal.', producer: { roleId: 'proposer', profileId: 'proposer@1', profileDeclarationVersion: 1, policyVersion: 'p1', contextDigest: `sha256:${'a'.repeat(64)}` }, finalizationAuthority: { kind: 'human', id: 'board' }, alternatives: [{ id: 'ALT-local', description: 'Local option.', outcome: 'deferred', tradeOffs: [], assumptions: [], requiredSpikes: [], sourceRefs: [] }] } };
    const current = { namespace: 'team', logicalId: 'decision.architecture', currentRecordId: 'decision-v1', currentVersion: 1, logicalType: 'decision', payload: { kind: 'architecture', status: 'proposed' } };
    const records = { get: vi.fn(async () => current), update: vi.fn(async () => ({ ...current, currentRecordId: 'decision-v2', currentVersion: 2 })) };
    const context = { namespace: 'team', records };

    await expect(command.run(input, context as never)).resolves.toMatchObject({ status: 'created', selected: false });
    expect(records.get).toHaveBeenCalledWith('decision.architecture', 'team');
    expect(records.update).toHaveBeenCalledWith('decision.architecture', expect.objectContaining({ expectedVersion: 1 }), 'team');
  });
});