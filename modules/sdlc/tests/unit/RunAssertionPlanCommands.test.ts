import { describe, expect, it } from 'vitest';
import { createRunAssertionPlanCommands } from '../../src/RunAssertionPlanCommands.mjs';
const input = (key = 'attempt-1') => ({ kind: 'test', sourceAuthority: 'ci/job-42', idempotencyKey: key, command: 'npm test', snapshotRef: { namespace: 'team', logicalId: 'snapshot', recordId: 's1', version: 1 }, targetRef: { namespace: 'team', logicalId: 'requirement', recordId: 'q1', version: 1 }, result: { outcome: 'passed', summary: 'passed', coverage: 'complete', artifact: { availability: 'available' } } });
describe('SDLC run assertion plans', () => {
  it('submits one atomic run/result/supports plan with exact snapshot and evidence aliases', async () => {
    const [command] = createRunAssertionPlanCommands(); const plans: any[] = [];
    const output = await command.run(input(), { namespace: 'team', dryRun: false, clock: { now: () => new Date('2026-08-03T00:00:00Z') }, mutationPlans: { execute: async (plan) => { plans.push(plan); return { operationReceipts: [] }; } } });
    expect(output).toMatchObject({ status: 'recorded' }); expect(plans[0].operations.map((item) => item.op)).toEqual(['create-record', 'create-record', 'create-assertion']); expect(plans[0].operations[2].input).toMatchObject({ predicate: 'supports', evidenceRefs: [{ ref: 'result' }] });
  });
  it('uses each retry identity as a new append-only plan and dry-run writes nothing', async () => {
    const [command] = createRunAssertionPlanCommands(); const calls: any[] = []; const context = { namespace: 'team', dryRun: false, clock: { now: () => new Date('2026-08-03T00:00:00Z') }, mutationPlans: { execute: async (plan) => { calls.push(plan); return {}; } } };
    await command.run(input('attempt-1'), context); await command.run(input('attempt-2'), context); expect(calls.map((plan) => plan.idempotency.key)).toEqual(['attempt-1', 'attempt-2']);
    await expect(command.run(input(), { ...context, dryRun: true, mutationPlans: { execute: async () => { throw new Error('must not write'); } } })).resolves.toMatchObject({ status: 'planned', persisted: false });
  });
});