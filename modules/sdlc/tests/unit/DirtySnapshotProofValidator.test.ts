import { describe, expect, it } from 'vitest';
import { dirtySnapshotProofValidator } from '../../src/DirtySnapshotProofValidator.mjs';
import { vdbDomainModule } from '../../index.mjs';

const mutation = (dirtyState: 'clean' | 'dirty') => ({ operation: 'relationship-create' as const, relationship: { predicate: 'derivedFrom', sourceLogicalType: 'code-snapshot', targetLogicalType: 'git-commit-projection', source: { namespace: 'team', logicalId: 'snapshot', recordId: 'snap-v1', version: 1 } } });
describe('dirty snapshot base-commit proof boundary', () => {
  it('rejects only a dirty snapshot derivedFrom assertion to a commit projection', async () => {
    const context = { getRecord: async () => ({ payload: { dirtyState: 'dirty' } }) };
    await expect(dirtySnapshotProofValidator.validateMutation(context, mutation('dirty'))).resolves.toEqual([expect.objectContaining({ code: 'SDLC_DIRTY_SNAPSHOT_BASE_COMMIT_PROOF', severity: 'error' })]);
  });
  it('permits a clean snapshot relationship and never writes during validation', async () => {
    const context = { getRecord: async () => ({ payload: { dirtyState: 'clean' } }) };
    await expect(dirtySnapshotProofValidator.validateMutation(context, mutation('clean'))).resolves.toEqual([]);
  });
  it('is installed with the validator and a policy endpoint that makes the boundary reachable', () => {
    expect(vdbDomainModule.validators).toContain(dirtySnapshotProofValidator);
    const policy = vdbDomainModule.relationshipDefinitions.find((entry) => entry.definition.predicate === 'derivedFrom')!.definition;
    expect(policy.source.allowedLogicalTypes).toContain('code-snapshot');
    expect(policy.target.allowedLogicalTypes).toContain('git-commit-projection');
  });
});