import { describe, expect, it, vi } from 'vitest';
import { vdbDomainModule } from '../../index.mjs';

const commands = Object.fromEntries(vdbDomainModule.createCommands!().map((command) => [command.name, command]));

const habitVersion = {
  namespace: 'default',
  logicalId: 'morning-study',
  recordId: 'rec-habit-v1',
  version: 1,
  isCurrent: true,
  logicalType: 'habit',
  payload: {
    objective: 'Learn consistently.',
    status: 'candidate',
    cue: 'After coffee.',
    craving: 'Feel curious.',
    response: 'Read one concept.',
    reward: 'Enjoy progress.',
  },
};

function context(overrides: Record<string, unknown> = {}) {
  return {
    namespace: 'default',
    dryRun: false,
    clock: { now: () => '2026-11-11T13:00:00Z' },
    ids: { generate: vi.fn(() => 'habit-observation_audit123') },
    records: {
      create: vi.fn(async () => ({ logicalId: 'morning-study', recordId: 'rec-habit-v1', version: 1 })),
      list: vi.fn(async (input) => ({ records: [], total: 0, ...input })),
      getHistory: vi.fn(async (logicalId: string) => logicalId === 'morning-study' ? [habitVersion] : (() => { throw Object.assign(new Error('missing'), { code: 'NOT_FOUND' }); })()),
    },
    mutationPlans: { execute: vi.fn(async () => ({ operationReceipts: [] })) },
    ...overrides,
  } as any;
}

describe('habits commands', () => {
  it('parses score and note command arguments into normalized inputs', () => {
    expect(commands['habits score'].parse({ 'habit-id': 'morning-study', scores: '{"cognitive":3}' })).toMatchObject({ habitId: 'morning-study', scores: { cognitive: 3 } });
    expect(commands['habits note'].parse({ 'habit-id': 'morning-study', notes: 'Observed.', 'observed-at': '2026-11-11T13:00:00Z' }, context())).toMatchObject({ habitId: 'morning-study', notes: 'Observed.', observedAt: '2026-11-11T13:00:00Z' });
  });

  it('adds a closed Atomic Habits definition', async () => {
    const read = context();
    await commands['habits add'].run({ habitId: 'morning-study', title: 'Morning study', objective: 'Learn consistently.', cue: 'After coffee.', craving: 'Feel curious.', response: 'Read one concept.', reward: 'Enjoy progress.', status: 'candidate' }, read);
    expect(read.records.create).toHaveBeenCalledWith(expect.objectContaining({ logicalType: 'habit', logicalId: 'morning-study', payload: expect.objectContaining({ cue: 'After coffee.', craving: 'Feel curious.' }) }));
  });

  it('lists only current habit records', async () => {
    const read = context();
    await commands['habits list'].run({ limit: 10, offset: 2 }, read);
    expect(read.records.list).toHaveBeenCalledWith({ namespace: 'default', logicalType: 'habit', limit: 10, offset: 2 });
  });

  it('creates a score and scoreFor relationship atomically on first scoring', async () => {
    const read = context();
    await commands['habits score'].run({ habitId: 'morning-study', scores: { cognitive: 3, resourceCost: 1 }, confidence: 'medium', rationale: 'Low-cost learning benefit.', horizonDays: 90 }, read);
    const plan = read.mutationPlans.execute.mock.calls[0][0];
    expect(plan.operations).toHaveLength(2);
    expect(plan.operations[0]).toMatchObject({ op: 'create-record', input: { logicalType: 'habit-score', logicalId: 'habit-score.morning-study', payload: { scores: expect.objectContaining({ cognitive: 3, resourceCost: 1, physical: null }) } } });
    expect(plan.operations[1]).toMatchObject({ op: 'create-relationship', input: { predicate: 'scoreFor', source: { ref: 'score' }, target: { logicalId: 'morning-study', version: 1 } } });
  });

  it('updates an existing score with compare-and-set and retains omitted dimensions', async () => {
    const scoreVersion = { namespace: 'default', logicalId: 'habit-score.morning-study', recordId: 'rec-score-v2', version: 2, isCurrent: true, logicalType: 'habit-score', payload: { methodology: 'growth-centric-habit-framework-v1', method: 'inference', horizonDays: 90, confidence: 'low', scores: { physical: null, cognitive: 2, psychological: null, experiential: null, social: null, autonomy: null, resourceCost: 2, initiationFeasibility: null, maintenanceFeasibility: null, recoveryRobustness: null }, rationale: 'Earlier estimate.', scoredAt: '2026-11-10T20:10:00Z' } };
    const read = context({ records: { getHistory: vi.fn(async (logicalId: string) => logicalId === 'morning-study' ? [habitVersion] : [scoreVersion]) } });
    await commands['habits score'].run({ habitId: 'morning-study', scores: { cognitive: 3 }, confidence: 'medium' }, read);
    const plan = read.mutationPlans.execute.mock.calls[0][0];
    expect(plan.operations).toHaveLength(1);
    expect(plan.operations[0]).toMatchObject({ op: 'update-record', logicalId: 'habit-score.morning-study', input: { expectedVersion: 2, payload: { scores: { cognitive: 3, resourceCost: 2 } } } });
  });

  it('adds free-text notes as an observation and links them to the habit', async () => {
    const read = context();
    await commands['habits note'].run({ habitId: 'morning-study', notes: 'The cue happened, but I was distracted.', observedAt: '2026-11-11T13:00:00Z' }, read);
    const plan = read.mutationPlans.execute.mock.calls[0][0];
    expect(plan.operations).toHaveLength(2);
    expect(plan.operations[0]).toMatchObject({ op: 'create-record', input: { logicalType: 'habit-observation', content: 'The cue happened, but I was distracted.' } });
    expect(plan.operations[1]).toMatchObject({ op: 'create-relationship', input: { predicate: 'observationOf', source: { ref: 'observation' }, target: { logicalId: 'morning-study', version: 1 } } });
  });

  it('does not execute a score plan during dry run', async () => {
    const read = context({ dryRun: true });
    const result = await commands['habits score'].run({ habitId: 'morning-study', scores: { cognitive: 3 } }, read);
    expect(result).toMatchObject({ persisted: false, operationCount: 2 });
    expect(read.mutationPlans.execute).not.toHaveBeenCalled();
  });
});