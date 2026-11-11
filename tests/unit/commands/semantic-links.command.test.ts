import { describe, expect, it, vi } from 'vitest';
import { semanticLinksProposeCommand } from '../../../src/commands/semantic-links-propose.command.js';
import { semanticLinksReviewCommand } from '../../../src/commands/semantic-links-review.command.js';
import { semanticLinksAcceptCommand } from '../../../src/commands/semantic-links-accept.command.js';
import { semanticLinksRejectCommand } from '../../../src/commands/semantic-links-reject.command.js';
import type { VdbCommandContext } from '../../../src/core/contracts/VdbCommandContext.js';

const proposals = { propose: vi.fn(), review: vi.fn(), accept: vi.fn(), reject: vi.fn() };
const context = (dryRun = false) => ({ namespace: 'work', dryRun, semanticLinkProposals: proposals } as unknown as VdbCommandContext);

describe('semantic links commands', () => {
  it('routes propose through the operator threshold lifecycle without assertion access', async () => {
    proposals.propose.mockResolvedValueOnce({ logicalId: 'proposal' });
    await semanticLinksProposeCommand.run(semanticLinksProposeCommand.parse({ 'source-id': 'source', 'target-id': 'target', predicate: 'relatedTo', category: 'logical', threshold: 0.8, 'actor-id': 'agent' }), context());
    expect(proposals.propose).toHaveBeenCalledWith(expect.objectContaining({ namespace: 'work', threshold: 0.8, actor: { kind: 'agent', id: 'agent' } }), { dryRun: false });
  });

  it('keeps review read-only and makes acceptance/rejection explicit separate actions', async () => {
    await semanticLinksReviewCommand.run({ proposalLogicalId: 'proposal' }, context());
    await semanticLinksAcceptCommand.run({ proposalLogicalId: 'proposal', actorId: 'reviewer', actorKind: 'human' }, context(true));
    await semanticLinksRejectCommand.run({ proposalLogicalId: 'proposal', actorId: 'reviewer', actorKind: 'human' }, context());
    expect(proposals.review).toHaveBeenCalledWith('proposal', 'work');
    expect(proposals.accept).toHaveBeenCalledWith('proposal', 'work', { kind: 'human', id: 'reviewer' }, { dryRun: true });
    expect(proposals.reject).toHaveBeenCalledWith('proposal', 'work', { kind: 'human', id: 'reviewer' }, { dryRun: false });
  });
});