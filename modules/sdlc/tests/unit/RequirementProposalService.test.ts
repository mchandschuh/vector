import { describe, expect, it } from 'vitest';
import { RequirementProposalError, validateRequirementProposal } from '../../src/RequirementProposalService.mjs';

const base = {
  kind: 'functional', title: 'Mark a book finished',
  acceptanceCriteria: [{ id: 'AC-1-mark-finished', statement: 'The reader can mark a book finished.' }],
  invariants: [{ id: 'INV-1', statement: 'The finished state remains visible.' }],
  sourceRefs: [{ namespace: 'team', logicalId: 'intention-1', recordId: 'rec-intention-1', version: 1 }],
  assumptionRefs: [{ namespace: 'team', logicalId: 'issue-1', recordId: 'rec-issue-1', version: 1 }],
  provenance: { producer: { kind: 'service', id: 'proposal-service' }, profileId: 'sdlc.requirement-proposer@1', profileDeclarationVersion: 1, contextDigest: `sha256:${'1'.repeat(64)}` },
};

describe('P9-16 closed requirement proposal DTO', () => {
  it('normalizes a valid proposal and explicitly preserves non-authority', () => {
    const result = validateRequirementProposal({ ...base, acceptanceCriteria: [...base.acceptanceCriteria].reverse() }, { namespace: 'team' });
    expect(result).toMatchObject({ status: 'valid', persisted: false, authoritative: false, finalized: false, ready: false, finalizationRequired: true, readinessEligible: false, proposal: { kind: 'functional' } });
    expect(result.canonicalFingerprint).toMatch(/^sha256:[0-9a-f]{64}$/);
  });

  it.each([
    ['unsupported kind', { kind: 'architecture' }, 'KIND_INVALID'],
    ['malformed criterion', { acceptanceCriteria: [{ id: 'criterion-1', statement: 'Works.' }] }, 'CRITERION_INVALID'],
    ['human provenance', { provenance: { ...base.provenance, producer: { kind: 'human', id: 'owner' } } }, 'PROVENANCE_INVALID'],
    ['cross-namespace source', { sourceRefs: [{ ...base.sourceRefs[0], namespace: 'other' }] }, 'NAMESPACE_MISMATCH'],
  ])('rejects %s before any persistence', (_name, override, reasonCode) => {
    expect(() => validateRequirementProposal({ ...base, ...override }, { namespace: 'team' })).toThrowError(expect.objectContaining({ reasonCode } satisfies Partial<RequirementProposalError>));
  });

  it('rejects unknown authority-like fields through closed input expectations', () => {
    expect(Object.prototype.hasOwnProperty.call(base, 'approved')).toBe(false);
    expect(() => validateRequirementProposal({ ...base, approved: true }, { namespace: 'team' })).toThrowError(expect.objectContaining({ reasonCode: 'UNKNOWN_FIELD' } satisfies Partial<RequirementProposalError>));
  });
});