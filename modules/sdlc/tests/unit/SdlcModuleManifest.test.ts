import { describe, expect, it } from 'vitest';
import { vdbDomainModule } from '../../index.mjs';
import { createCoreCommands } from '../../src/CoreCommands.mjs';
import { createInteractionProfileCommands } from '../../src/InteractionProfileCommands.mjs';

describe('SDLC reference module manifest', () => {
  it('exports catalog-derived definitions plus the audit facade/provider without core-specific wiring', async () => {
    expect(vdbDomainModule).toMatchObject({ apiVersion: 1, id: 'sdlc', version: '1.0.0' });
    expect(vdbDomainModule.schemas.map((entry) => entry.targetLogicalType).sort()).toEqual(['application', 'application-interface', 'bounded-context', 'change-request', 'clarification-request', 'code-artifact', 'code-snapshot', 'component', 'criterion-allocator', 'criterion-correspondence', 'data-domain', 'data-store', 'decision', 'design-brief', 'design-spec', 'event-contract', 'evidence', 'execution-package', 'execution-policy-profile', 'execution-result', 'execution-run', 'external-reference', 'feature', 'git-commit-projection', 'interaction-profile', 'planned-commit', 'planning-issue', 'product', 'ref-observation', 'repository', 'requirement', 'review', 'test-case', 'traceability-map', 'work-item']);
    expect(vdbDomainModule.workflowTargetProviders).toEqual(expect.arrayContaining([
      expect.objectContaining({ providerId: 'sdlc.planned-commit', version: '1.0.0' }),
      expect.objectContaining({ providerId: 'sdlc.eligible-scoped-work', version: '1.0.0' }),
      expect.objectContaining({ providerId: 'sdlc.repository-bound-planning', version: '1.0.0' }),
    ]));
    expect(vdbDomainModule.workflowReadinessProviders).toEqual(expect.arrayContaining([
      expect.objectContaining({ providerId: 'sdlc.planned-commit', version: '1.0.0' }),
      expect.objectContaining({ providerId: 'sdlc.eligible-scoped-work', version: '1.0.0' }),
      expect.objectContaining({ providerId: 'sdlc.repository-bound-planning', version: '1.0.0' }),
    ]));
    expect(vdbDomainModule.agentToolDefinitions).toEqual(expect.arrayContaining([
      expect.objectContaining({ operationId: 'sdlc.clarification.read-bounded-context@1', profileId: 'sdlc.clarification-author@1', mutability: 'read-only' }),
      expect.objectContaining({ operationId: 'sdlc.clarification-author.ask@1', profileId: 'sdlc.clarification-author@1', mutability: 'mutating', requiredCapabilityIds: ['cap.clarification.propose'] }),
      expect.objectContaining({ operationId: 'sdlc.requirement-author.read-bounded-context@1', profileId: 'sdlc.requirement-author@1', mutability: 'read-only' }),
      expect.objectContaining({ operationId: 'sdlc.requirement-author.propose@1', profileId: 'sdlc.requirement-author@1', mutability: 'mutating' }),
      expect.objectContaining({ operationId: 'sdlc.architecture-proposer.read-bounded-context@1', profileId: 'sdlc.architecture-proposer@1', mutability: 'read-only' }),
      expect.objectContaining({ operationId: 'sdlc.architecture-proposer.propose@1', profileId: 'sdlc.architecture-proposer@1', mutability: 'read-only' }),
    ]));
    expect(vdbDomainModule.workflowProfileDefinitions).toEqual(expect.arrayContaining([
      expect.objectContaining({ profileId: 'sdlc.requirement-author@1', declarationVersion: 1, capabilityIds: ['cap.requirement.read', 'cap.requirement.propose'], allowedToolOperationIds: ['sdlc.requirement-author.read-bounded-context@1', 'sdlc.requirement-author.propose@1'] }),
      expect.objectContaining({ profileId: 'sdlc.architecture-proposer@1', declarationVersion: 1, capabilityIds: ['cap.architecture.read', 'cap.architecture.propose'], allowedToolOperationIds: ['sdlc.architecture-proposer.read-bounded-context@1', 'sdlc.architecture-proposer.propose@1'] }),
    ]));
    expect(vdbDomainModule.relationshipDefinitions).toHaveLength(30);
    expect(vdbDomainModule.relationshipDefinitions.every((entry) => entry.definition.ownerModuleId === 'sdlc')).toBe(true);
    expect(vdbDomainModule.commands).toHaveLength(4);
    expect(createCoreCommands(() => vdbDomainModule.relationshipDefinitions).map((command) => command.name)).toEqual(['sdlc add', 'sdlc relate', 'sdlc audit', 'sdlc context']);
    const commandNames = (await vdbDomainModule.createCommands?.({ moduleId: 'sdlc', moduleVersion: '1.0.0', moduleRoot: '/trusted/sdlc', config: { cwd: '/trusted/sdlc', modules: { trustedLocalRoots: [] } } as any }))?.map((command) => command.name) ?? [];
    expect(commandNames).toContain('sdlc graph answer');
    expect(commandNames).toContain('sdlc feature create-batch');
    expect(new Set(commandNames).size).toBe(commandNames.length);
    const addCommand = vdbDomainModule.commands.find((command) => command.name === 'sdlc add')!;
    const addResult = await addCommand.run({ type: 'requirement', content: 'shall work', tags: ['core'] }, { namespace: 'team', records: { create: async (input) => input } });
    expect(addResult).toMatchObject({ namespace: 'team', logicalType: 'requirement', content: 'shall work', tags: ['core'] });

    const relateCommand = vdbDomainModule.commands.find((command) => command.name === 'sdlc relate')!;
    const relateResult = await relateCommand.run({ fromId: 'requirement_a', toId: 'artifact_b', predicate: 'implementedBy', category: 'logical', reason: 'delivery' }, { namespace: 'team', dryRun: false, relationshipMutations: { create: async (input) => input } });
    expect(relateResult).toMatchObject({ namespace: 'team', fromLogicalId: 'requirement_a', toLogicalId: 'artifact_b', predicate: 'implementedBy', category: 'logical', reason: 'delivery', actorId: 'cli', dryRun: false });

    expect(vdbDomainModule.commands.find((command) => command.name === 'sdlc audit')).toMatchObject({ name: 'sdlc audit', command: 'sdlc audit' });
    const command = vdbDomainModule.commands.find((command) => command.name === 'sdlc audit')!;
    expect(command.inputSchema).toMatchObject({ type: 'object', additionalProperties: false, properties: { ruleIds: { type: 'array', items: { type: 'string' } }, strict: { type: 'boolean' } } });
    expect(command.exitCode?.({ strict: true }, { summary: { error: 1, warning: 0, info: 0 } })).toBe(1);
    expect(command.exitCode?.({ strict: false }, { summary: { error: 1, warning: 0, info: 0 } })).toBe(0);
    const relationshipLint = vdbDomainModule.auditProviders.find((provider) => provider.id === 'sdlc.relationship-lint')!;
    const findings = await relationshipLint.audit({ namespace: 'team', relationshipLint: { lint: async () => ({ findings: [{ code: 'GENERIC_RELATIONSHIP_LINT', severity: 'warning', relationshipId: 'rel_1', message: 'Use a more specific policy.', details: {} }] }) } });
    expect(findings).toEqual([expect.objectContaining({ ruleId: 'core.relationship.generic-lint', owner: 'module:sdlc', severity: 'warning', affectedRefs: ['rel_1'] })]);
    const contextCommand = vdbDomainModule.commands.find((command) => command.name === 'sdlc context')!;
    expect(contextCommand.inputSchema).toMatchObject({ type: 'object', required: ['anchor'], additionalProperties: false, properties: { anchor: { type: 'string', minLength: 1 }, maxDepth: { type: 'integer', minimum: 0 }, maxNodes: { type: 'integer', minimum: 1 }, maxPaths: { type: 'integer', minimum: 1 } } });
    const report = await contextCommand.run({ anchor: 'file' }, { namespace: 'team', currentContext: { get: async (_namespace, input) => ({ ...input, directRecords: [{ logicalId: 'req', logicalType: 'requirement', includedBecause: 'path:r1:implements' }] }) } });
    expect(createInteractionProfileCommands().find((command) => command.name === 'sdlc interaction profile update')).toMatchObject({ supportsCommandFile: true });
    expect(report.direct.requirements).toEqual([expect.objectContaining({ logicalId: 'req' })]);
    expect(report.direct.artifacts).toEqual([]);
  });
});