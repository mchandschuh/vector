import { describe, expect, it } from 'vitest';
import { RequirementAuthorProposalError, submitRequirementAuthorProposal, validateRequirementAuthorProposal } from '../../src/RequirementAuthorProposalService.mjs';
import { SchemaValidator } from '../../../../src/core/schemas/SchemaValidator.js';
import { sdlcAgentToolDefinitions } from '../../src/AgentToolDefinitions.mjs';

const digest = `sha256:${'a'.repeat(64)}`;
const requirementRef = { namespace: 'team', logicalId: 'requirement', recordId: 'requirement-v1', version: 1 };
const host = { attemptId: 'attempt-1', sessionId: 'session-1', profileId: 'sdlc.requirement-author@1', profileDeclarationVersion: 1, contextDigest: digest, targetRef: 'work-item-1@1', allowedAffectedRefs: [{ namespace: 'team', logicalId: 'feature', recordId: 'feature-v1', version: 1 }, requirementRef, { namespace: 'team', logicalId: 'issue', recordId: 'issue-v1', version: 1 }] };
const base = { proposalKind: 'requirement', statement: 'Readers can mark a book finished.', rationale: 'The bounded user outcome is observable.', acceptanceCriteria: ['The finished state is visible.'], affectedRefs: [requirementRef] };

describe('P9-41 fake-provider requirement proposal boundary', () => {
  it('returns a non-authoritative provenance-bound receipt without persistence fields', () => {
    const result = validateRequirementAuthorProposal(base, host);
    expect(result).toMatchObject({ status: 'accepted', authority: 'deterministic-validation-required', provenance: { attemptId: host.attemptId, sessionId: host.sessionId, profileId: host.profileId, profileDeclarationVersion: host.profileDeclarationVersion, contextDigest: host.contextDigest, targetRef: host.targetRef } });
    expect(result.proposalRef).toMatch(/^proposal:[0-9a-f]{64}$/);
    expect(result).not.toHaveProperty('finalized');
    expect(result).not.toHaveProperty('ready');
  });

  it.each([
    ['unknown proposal kind', { proposalKind: 'scope-change' }, 'KIND_INVALID'],
    ['string ref', { affectedRefs: ['requirement@record'] }, 'AFFECTED_REF_INVALID'],
    ['out-of-scope ref', { affectedRefs: [{ namespace: 'other', logicalId: 'requirement', recordId: 'foreign-record', version: 1 }] }, 'AFFECTED_REF_OUT_OF_SCOPE'],
    ['wrong version', { affectedRefs: [{ ...requirementRef, version: 2 }] }, 'AFFECTED_REF_OUT_OF_SCOPE'],
    ['duplicate ref', { affectedRefs: [requirementRef, requirementRef] }, 'AFFECTED_REF_DUPLICATE'],
    ['malformed criteria', { acceptanceCriteria: [''] }, 'ACCEPTANCE_CRITERIA_INVALID'],
  ])('rejects %s before any persistence', (_name, override, reasonCode) => {
    expect(() => validateRequirementAuthorProposal({ ...base, ...override }, host)).toThrowError(expect.objectContaining({ reasonCode } satisfies Partial<RequirementAuthorProposalError>));
  });

  it('accepts ambiguity and contradiction only as bounded proposal material', () => {
    expect(validateRequirementAuthorProposal({ ...base, proposalKind: 'ambiguity', acceptanceCriteria: undefined }, host).authority).toBe('deterministic-validation-required');
    expect(validateRequirementAuthorProposal({ ...base, proposalKind: 'contradiction', acceptanceCriteria: undefined }, host).provenance.targetRef).toBe(host.targetRef);
  });

  it('returns schema-valid actionable feedback instead of throwing for expected proposal rejection', () => {
    const result = submitRequirementAuthorProposal({ ...base, affectedRefs: [{ namespace: 'other', logicalId: 'requirement', recordId: 'foreign-record', version: 1 }] }, host);
    expect(result).toEqual(expect.objectContaining({
      status: 'rejected',
      feedbackVersion: 1,
      authority: 'deterministic-validation-required',
      reasonCode: 'AFFECTED_REF_OUT_OF_SCOPE',
      retryable: true,
      correction: {
        field: 'affectedRefs',
        requirement: expect.stringContaining('namespace'),
        nextAction: expect.stringContaining('structured reference'),
      },
    }));
    const descriptor = sdlcAgentToolDefinitions.find((tool) => tool.operationId === 'sdlc.requirement-author.propose@1');
    expect(descriptor).toBeDefined();
    expect(new SchemaValidator().validate(descriptor!.resultSchema, result).valid).toBe(true);
  });

  it('returns non-retryable feedback for invalid host context', () => {
    const result = submitRequirementAuthorProposal(base, undefined);
    expect(result).toMatchObject({ status: 'rejected', reasonCode: 'HOST_CONTEXT_REQUIRED', retryable: false });
  });
});