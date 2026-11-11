/** Rejects the only identity-widening edge: a dirty snapshot cannot claim base-commit proof. */
export const dirtySnapshotProofValidator = {
  id: 'sdlc.dirty-snapshot-base-commit', moduleId: 'sdlc', appliesTo: { predicates: ['derivedFrom'], operations: ['relationship-create'] },
  async validateMutation(context, mutation) {
    if (mutation.operation !== 'relationship-create') return [];
    const { relationship } = mutation;
    if (relationship.sourceLogicalType !== 'code-snapshot' || relationship.targetLogicalType !== 'git-commit-projection') return [];
    const source = await context.getRecord(relationship.source);
    if (source?.payload?.dirtyState !== 'dirty') return [];
    return [{ severity: 'error', code: 'SDLC_DIRTY_SNAPSHOT_BASE_COMMIT_PROOF', message: 'A dirty snapshot cannot be asserted as derived from a base commit; retain exact patch/index scope instead.', ownerModuleId: 'sdlc', ruleId: 'sdlc.snapshot.dirty-base-commit' }];
  },
};