import { describe, expect, it } from 'vitest';
import { createPlanningIssueAssumptionCommands } from '../../src/PlanningIssueAssumptionCommands.mjs';

const ref = { namespace: 'team', logicalId: 'feature.product', recordId: 'feature.record', version: 1 };
const input = {
  sourceIdempotencyKey: 'apply-1', statement: 'Use the local reading-list default.', defaultId: 'reading-list.local', materiality: 'non-blocking', product: ref, owner: { kind: 'human', id: 'owner' }, sourceRefs: [ref], affectedRefs: [ref], appliedValue: { format: 'markdown' }, appliedValueDigest: `sha256:${'a'.repeat(64)}`, policy: { id: 'local', version: '1.0.0', digest: `sha256:${'b'.repeat(64)}` }, applicability: { evaluatorId: 'evaluator', evaluatorVersion: '1.0.0', result: 'eligible-low-risk', inputRefs: [ref], inputDigest: `sha256:${'c'.repeat(64)}` }, appliedBy: { kind: 'service', id: 'policy' }, review: { triggers: ['explicit-review'] }, applicabilityDecision: { outcome: 'applied', policy: { id: 'local', version: '1.0.0', digest: `sha256:${'b'.repeat(64)}` } },
};

describe('Planning issue assumption commands', () => {
  it('registers closed command-file-compatible apply/review commands', () => {
    const commands = createPlanningIssueAssumptionCommands();
    expect(commands.map((command) => command.name)).toEqual(['sdlc assumption apply', 'sdlc assumption review']);
    expect(commands.every((command) => command.supportsCommandFile && command.inputSchema.additionalProperties === false)).toBe(true);
    expect(commands[0].parse({ input: JSON.stringify(input) })).toMatchObject({ sourceIdempotencyKey: 'apply-1' });
  });

  it('returns blocked applicability without calling persistence', async () => {
    const create = async () => { throw new Error('must not persist'); };
    await expect(createPlanningIssueAssumptionCommands()[0].run({ ...input, applicabilityDecision: { ...input.applicabilityDecision, outcome: 'blocked', reasonCodes: ['MATERIAL_RISK'], requiredAction: 'human-review' } }, { namespace: 'team', planningIssueAssumptions: { create } })).resolves.toMatchObject({ status: 'blocked', persisted: false, reasonCodes: ['MATERIAL_RISK'], requiredAction: 'human-review' });
  });

  it('delegates applied creation and review with namespace/dry-run context', async () => {
    const calls: any[] = []; const commands = createPlanningIssueAssumptionCommands();
    await expect(commands[0].run(input, { namespace: 'team', planningIssueAssumptions: { create: async (value, options) => { calls.push(['create', value, options]); return { status: 'created' }; } } })).resolves.toEqual({ status: 'created' });
    await expect(commands[1].run({ logicalId: 'issue-1', expectedVersion: 1, sourceIdempotencyKey: 'review-1', trigger: 'explicit-review', nextState: 'review-required' }, { namespace: 'team', dryRun: true, planningIssueAssumptions: { review: async (value, options) => { calls.push(['review', value, options]); return { status: 'planned' }; } } })).resolves.toEqual({ status: 'planned' });
    expect(calls).toHaveLength(2); expect(calls[0][2]).toEqual({ namespace: 'team' }); expect(calls[1][2]).toEqual({ namespace: 'team', dryRun: true });
  });

  it('uses the generic records façade when no injectable lifecycle service is supplied', async () => {
    const calls: any[] = [];
    const records = {
      list: async () => ({ records: [] }),
      create: async (value: any) => { calls.push(value); return { namespace: 'team', logicalId: 'issue-1', recordId: 'issue-1-v1', version: 1 }; },
    };
    await expect(createPlanningIssueAssumptionCommands()[0].run(input, { namespace: 'team', records })).resolves.toMatchObject({ status: 'created', persisted: true });
    expect(calls[0]).toMatchObject({ logicalType: 'planning-issue', namespace: 'team' });
  });

  it('never permits an agent to be the apply authority', async () => {
    const create = async () => ({ status: 'created' });
    await expect(createPlanningIssueAssumptionCommands()[0].run({ ...input, appliedBy: { kind: 'agent', id: 'agent-1' } }, { namespace: 'team', planningIssueAssumptions: { create } })).rejects.toMatchObject({ reasonCode: 'AUTHORITY_INVALID' });
  });
});