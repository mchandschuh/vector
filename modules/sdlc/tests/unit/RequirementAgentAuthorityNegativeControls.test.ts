import { describe, expect, it } from 'vitest';
import { SchemaValidator } from '../../../../src/core/schemas/SchemaValidator.js';
import { vdbDomainModule } from '../../index.mjs';

const authorityKeys = ['canAnswerHumanQuestion', 'canApprove', 'canAccept', 'canExecute', 'canDispatch', 'canMutateWorkflow', 'canAccessStorage'] as const;
const operationIds = [
  'sdlc.requirement-author.read-bounded-context@1',
  'sdlc.requirement-author.propose@1',
];

describe('P9-42 requirement-agent authority-negative controls', () => {
  it('admits only the exact bounded requirement-author tools and denies every reserved authority', () => {
    const tools = vdbDomainModule.agentToolDefinitions?.filter((tool) => tool.profileId === 'sdlc.requirement-author@1') ?? [];
    const profile = vdbDomainModule.workflowProfileDefinitions?.find((value) => value.profileId === 'sdlc.requirement-author@1');
    expect(tools.map((tool) => tool.operationId)).toEqual(operationIds);
    expect(profile?.allowedToolOperationIds).toEqual(operationIds);
    for (const tool of tools) {
      expect(tool.scopeRequirements).toEqual({ attemptBound: true, targetBound: true, contextBound: true, leaseBound: true, sessionBound: true, expiresWithLease: true });
      for (const key of authorityKeys) expect(tool.deniedAuthority[key]).toBe(false);
    }
  });

  it('does not admit answer, approval, finalization, criterion allocation, scope, execution, or evidence operations', () => {
    const operationSet = new Set(vdbDomainModule.agentToolDefinitions?.map((tool) => tool.operationId));
    for (const forbidden of ['answer', 'approve', 'accept', 'finalize', 'allocate-criterion', 'widen-scope', 'dispatch', 'execute', 'evidence', 'promote']) {
      expect([...operationSet].some((operationId) => operationId.includes(forbidden))).toBe(false);
    }
  });

  it('rejects authority-like request fields through the production closed schema validator', () => {
    const descriptor = vdbDomainModule.agentToolDefinitions?.find((tool) => tool.operationId === 'sdlc.requirement-author.propose@1');
    expect(descriptor).toBeDefined();
    const validator = new SchemaValidator();
    const base = { proposalKind: 'requirement', statement: 'Bounded proposal.', rationale: 'Bounded reason.', affectedRefs: [{ namespace: 'team', logicalId: 'requirement', recordId: 'requirement-v1', version: 1 }] };
    for (const field of ['answer', 'approved', 'finalize', 'criterionId', 'repository', 'dispatch', 'evidence', 'readiness', 'promotion']) {
      expect(validator.validate(descriptor!.requestSchema, { ...base, [field]: true }).valid).toBe(false);
    }
  });
});