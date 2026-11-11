import { describe, expect, it } from 'vitest';
import { sdlcFocusedRoleProviders } from '../../src/FocusedRoleProviders.mjs';

const ref = (logicalId: string, namespace = 'team') => ({ namespace, logicalId, recordId: `${logicalId}-v1`, version: 1 });
const input = {
  ready: true,
  target: { ...ref('work'), repositoryRef: ref('repository'), branch: 'main' },
  mapping: { criterionId: 'AC-1-x', stepId: 'STEP-1' },
  exactRefs: [ref('traceability-map')],
  provenance: { producer: 'audit', version: '1', inputDigest: `sha256:${'a'.repeat(64)}` },
  successors: [{ id: 'commit-1', dependencyIds: [], repositoryRef: ref('repository'), exactRefs: [ref('requirement')] }],
  uncertainty: 'low',
};

describe('focused Phase 07 role providers', () => {
  it('preserves exact mappings and denies authority', () => {
    const result = sdlcFocusedRoleProviders.decomposer.propose(input);
    expect(result).toMatchObject({ status: 'proposal', exactRefs: input.exactRefs, authority: { canExecute: false, canAllocateCriteria: false, canAccept: false } });
    expect(result.handoffDigest).toMatch(/^sha256:/);
  });

  it('rejects ineligible or authority-seeking proposals', () => {
    expect(sdlcFocusedRoleProviders.explorer.propose({ ...input, ready: false })).toMatchObject({ status: 'rejected', reasons: ['UPSTREAM_ELIGIBILITY_REQUIRED'] });
    expect(sdlcFocusedRoleProviders.decomposer.propose({ ...input, dispatch: true })).toMatchObject({ status: 'rejected', reasons: ['ROLE_AUTHORITY_FORBIDDEN'] });
  });

  it('splits oversized decomposition into bounded batches', () => {
    const result = sdlcFocusedRoleProviders.decomposer.propose({ ...input, successors: Array.from({ length: 21 }, (_, index) => ({ id: `commit-${index}`, dependencyIds: [], repositoryRef: ref('repository'), exactRefs: [ref('requirement')] })) });
    expect(result.status).toBe('proposal');
    expect(result.successorBatches).toHaveLength(2);
    expect(result.successorBatches[0]).toHaveLength(20);
  });

  it.each([
    ['cyclic dependency', { successors: [{ id: 'a', dependencyIds: ['b'], repositoryRef: ref('repository'), exactRefs: [ref('requirement')] }, { id: 'b', dependencyIds: ['a'], repositoryRef: ref('repository'), exactRefs: [ref('requirement')] }] }, 'SUCCESSOR_DEPENDENCY_CYCLE'],
    ['cross repository', { successors: [{ id: 'commit-1', dependencyIds: [], repositoryRef: ref('other-repository'), exactRefs: [ref('requirement')] }] }, 'CROSS_REPOSITORY_UNSUPPORTED'],
    ['authority-bearing draft', { executionPackageDraft: { instructions: ['run'], finalized: true } }, 'EXECUTION_PACKAGE_DRAFT_AUTHORITY_FORBIDDEN'],
  ])('rejects %s', (_name, override, reason) => {
    expect(sdlcFocusedRoleProviders.decomposer.propose({ ...input, ...override })).toMatchObject({ status: 'rejected', reasons: [reason] });
  });
});