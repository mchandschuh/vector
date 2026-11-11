import { describe, expect, it } from 'vitest';
import { submitTestCaseProposal, testCaseProposalFeedback } from '../../../modules/sdlc/src/TestCaseProposalContract.mjs';

const digest = `sha256:${'a'.repeat(64)}`;
const ref = { namespace: 'team', logicalId: 'requirement', recordId: 'requirement-v1', version: 1 };
const proposal = (profileId: string) => ({
  kind: 'security',
  title: 'Bounded security proposal',
  steps: [{ id: 'STEP-1', action: 'Review the requirement.', expected: 'The proposal remains bounded.', sourceRefs: [ref] }],
  sourceRefs: [ref],
  provenance: { producer: { kind: 'agent', id: 'sdlc.test-planner' }, profileId, profileDeclarationVersion: 1, contextDigest: digest },
});

function validateOwnerBoundProposal(input: unknown): unknown {
  const result = submitTestCaseProposal(input, { namespace: 'team' });
  if (result.status !== 'valid') return result;
  const provenance = result.proposal?.provenance;
  if (provenance?.profileId !== 'sdlc.test-planner@1' || provenance.profileDeclarationVersion !== 1 || provenance.contextDigest !== digest) {
    return testCaseProposalFeedback({ reasonCode: 'PROVENANCE_INVALID', code: 'SDLC_TEST_CASE_PROPOSAL_PROVENANCE_INVALID' });
  }
  return result;
}

describe('P9-76 owner-bound proposal provenance', () => {
  it('rejects a schema-valid proposal whose profile provenance is not the admitted owner', () => {
    expect(validateOwnerBoundProposal(proposal('security'))).toMatchObject({ status: 'rejected', reasonCode: 'PROVENANCE_INVALID', retryable: true });
  });

  it('accepts exact admitted profile, declaration, and context provenance', () => {
    expect(validateOwnerBoundProposal(proposal('sdlc.test-planner@1'))).toMatchObject({ status: 'valid', authoritative: false, persisted: false });
  });
});