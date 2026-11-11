import { describe, expect, it, vi } from 'vitest';
import { SemanticLinkProposalService } from '../../../src/core/retrieval/SemanticLinkProposalService.js';

const ref = (logicalId: string) => ({ namespace: 'work', logicalId, recordId: `${logicalId}-v1`, version: 1 });
const payload = () => ({ status: 'proposed' as const, source: ref('source'), target: ref('target'), similarity: 0.91, predicate: 'relatedTo', category: 'logical' as const, proposedBy: { kind: 'agent' as const, id: 'operator' }, proposedAt: '2026-09-14T00:00:00.000Z' });

function fixture() {
  const state = { logicalId: 'semantic_link_proposal_1', recordId: 'proposal-v1', version: 1, payload: payload() };
  const storage = { query: vi.fn(async (sql: string) => sql.includes('source.embedding') ? [{ source_record_id: 'source-v1', source_logical_id: 'source', source_version: 1, target_record_id: 'target-v1', target_logical_id: 'target', target_version: 1, similarity: 0.91 }] : [{ record_id: state.recordId }]), withTransaction: vi.fn(async (action) => action({})) };
  const records = {
    create: vi.fn(async () => ({ logicalId: state.logicalId, recordId: state.recordId, version: state.version })),
    get: vi.fn(async (logicalId: string) => logicalId === 'source' || logicalId === 'target'
      ? { logicalId, namespace: 'work', logicalType: 'decision' }
      : { logicalId: state.logicalId, namespace: 'work', logicalType: 'semantic-link-proposal', currentVersion: state.version, payload: state.payload }),
    update: vi.fn(async (_logicalId: string, update: { payload: typeof state.payload }) => {
      state.version += 1; state.recordId = `proposal-v${state.version}`; state.payload = update.payload;
      return { logicalId: state.logicalId, recordId: state.recordId, version: state.version };
    }),
    updateInTransaction: vi.fn(async (_tx: unknown, _logicalId: string, update: { payload: typeof state.payload }) => {
      state.version += 1; state.recordId = `proposal-v${state.version}`; state.payload = update.payload;
      return { logicalId: state.logicalId, recordId: state.recordId, version: state.version };
    }),
  };
  const assertions = { create: vi.fn(), createInTransaction: vi.fn(async () => ({ assertion: { assertionId: 'assertion-1' }, receipt: { assertionId: 'assertion-1', state: 'active', source: ref('source'), target: ref('target'), definition: { kind: 'namespace-exact', namespace: 'work', definitionLogicalId: 'policy', definitionVersion: 1, moduleId: 'demo', moduleVersion: '1' }, created: true } })) };
  const definitions = { resolve: vi.fn(async () => ({ definition: { storageMode: 'asserted' }, source: { kind: 'namespace-exact', namespace: 'work', definitionLogicalId: 'policy', definitionVersion: 1, moduleId: 'demo', moduleVersion: '1' } })) };
  const service = new SemanticLinkProposalService(storage, records as never, assertions as never, {} as never, definitions, { generate: () => state.logicalId } as never, () => '2026-09-14T00:00:00.000Z');
  return { service, records, assertions, state };
}

describe('SemanticLinkProposalService', () => {
  it('creates an operator-triggered proposal from an above-threshold embedded pair without asserting a relationship', async () => {
    const { service, records, assertions } = fixture();
    const proposal = await service.propose({ namespace: 'work', sourceLogicalId: 'source', targetLogicalId: 'target', predicate: 'relatedTo', category: 'logical', threshold: 0.9, actor: { kind: 'agent', id: 'operator' } });
    expect(proposal.payload).toMatchObject({ status: 'proposed', similarity: 0.91, source: ref('source'), target: ref('target') });
    expect(records.create).toHaveBeenCalledWith(expect.objectContaining({ logicalType: 'semantic-link-proposal', recordKind: 'internal' }));
    expect(assertions.create).not.toHaveBeenCalled();
  });

  it('rejects by appending proposal state only and never creates a relationship', async () => {
    const { service, records, assertions } = fixture();
    const proposal = await service.reject('semantic_link_proposal_1', 'work', { kind: 'human', id: 'reviewer' });
    expect(proposal.payload).toMatchObject({ status: 'rejected', reviewedBy: { kind: 'human', id: 'reviewer' } });
    expect(records.update).toHaveBeenCalledWith('semantic_link_proposal_1', expect.objectContaining({ changeReason: 'semantic link proposal rejected' }), 'work');
    expect(assertions.create).not.toHaveBeenCalled();
  });

  it('creates a governed assertion only after explicit acceptance and retains its provenance on the successor proposal', async () => {
    const { service, records, assertions } = fixture();
    const accepted = await service.accept('semantic_link_proposal_1', 'work', { kind: 'human', id: 'reviewer' });
    expect(assertions.createInTransaction).toHaveBeenCalledWith({}, expect.objectContaining({ predicate: 'relatedTo', source: ref('source'), target: ref('target'), metadata: { semanticLinkProposalLogicalId: 'semantic_link_proposal_1', semanticSimilarity: 0.91 } }), {});
    expect(accepted.proposal.payload).toMatchObject({ status: 'accepted', acceptedAssertionId: 'assertion-1' });
    expect(records.updateInTransaction).toHaveBeenCalledWith({}, 'semantic_link_proposal_1', expect.objectContaining({ changeReason: 'semantic link proposal accepted' }), 'work', false);
  });
});