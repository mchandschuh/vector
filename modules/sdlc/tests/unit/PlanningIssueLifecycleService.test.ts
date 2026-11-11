import { describe, expect, it, vi } from 'vitest';
import { PlanningIssueLifecycleService } from '../../src/PlanningIssueLifecycleService.mjs';

const extension = 'sdlc.planning-issue-lifecycle';
const current = {
  logicalId: 'issue-1', namespace: 'team', currentRecordId: 'issue-v1', currentVersion: 1,
  logicalType: 'planning-issue',
  payload: { kind: 'ambiguity', state: 'active', materiality: 'blocking', affectedGates: ['requirements-ready'] },
};

function fixture() {
  const records = {
    get: vi.fn(async () => current),
    update: vi.fn(async (_logicalId, input) => ({ ...current, currentRecordId: 'issue-v2', currentVersion: input.expectedVersion + 1, payload: input.payload })),
  };
  return { service: new PlanningIssueLifecycleService(records), records };
}

const input = (overrides: Record<string, unknown> = {}) => ({
  logicalId: 'issue-1', expectedVersion: 1, sourceIdempotencyKey: 'transition-1',
  nextState: 'review-required', trigger: 'explicit-review',
  authority: { kind: 'service', id: 'issue-policy' }, ...overrides,
});

describe('P9-19 planning issue lifecycle', () => {
  it('creates a same-family immutable successor with predecessor provenance', async () => {
    const { service, records } = fixture();
    const result = await service.transition(input(), { namespace: 'team' });

    expect(result).toMatchObject({ status: 'created', persisted: true, predecessor: { version: 1 }, record: { version: 2 } });
    expect(result.record).toMatchObject({ logicalId: 'issue-1', recordId: 'issue-v2' });
    expect(records.update).toHaveBeenCalledOnce();
  });

  it('replays the exact request after the successor and rejects changed content', async () => {
    const repository = fixture();
    const created = await repository.service.transition(input(), { namespace: 'team' });
    const replayRecord = {
      ...current,
      currentRecordId: 'issue-v2', currentVersion: 2,
      payload: { ...current.payload, state: 'review-required', extensions: { [extension]: { requests: { 'transition-1': { requestDigest: created.requestDigest } } } } },
    };
    repository.records.get.mockResolvedValue(replayRecord);

    await expect(repository.service.transition(input(), { namespace: 'team' })).resolves.toMatchObject({ status: 'unchanged', replayed: true, record: { version: 2 } });
    await expect(repository.service.transition(input({ rationale: 'changed' }), { namespace: 'team' })).rejects.toMatchObject({ reasonCode: 'IDEMPOTENCY_CONFLICT' });
    expect(repository.records.update).toHaveBeenCalledOnce();
  });

  it('rejects stale versions and agent authority without mutation', async () => {
    const stale = fixture();
    await expect(stale.service.transition(input({ expectedVersion: 2 }), { namespace: 'team' })).rejects.toMatchObject({ reasonCode: 'VERSION_CONFLICT' });
    expect(stale.records.update).not.toHaveBeenCalled();

    const agent = fixture();
    await expect(agent.service.transition(input({ authority: { kind: 'agent', id: 'planner' } }), { namespace: 'team' })).rejects.toMatchObject({ reasonCode: 'AUTHORITY_INVALID' });
    expect(agent.records.update).not.toHaveBeenCalled();
  });

  it('supports bounded expiry and preserves the exact review trigger', async () => {
    const { service, records } = fixture();
    const result = await service.transition(input({ nextState: 'expired', trigger: 'expires-at', expiresAt: '2026-12-01T00:00:00Z' }), { namespace: 'team' });

    expect(result.status).toBe('created');
    expect(records.update.mock.calls[0][1].payload).toMatchObject({ state: 'expired', review: { expiresAt: '2026-12-01T00:00:00Z', triggers: ['expires-at'] } });
  });

  it('creates a rejected successor and retains the rejection rationale', async () => {
    const { service, records } = fixture();
    const result = await service.transition(input({ nextState: 'rejected', trigger: 'contradiction-rejected', rationale: 'The contradiction was rejected by the product owner.' }), { namespace: 'team' });

    expect(result).toMatchObject({ status: 'created', record: { version: 2 } });
    expect(records.update.mock.calls[0][1].payload).toMatchObject({ state: 'rejected', extensions: { [extension]: { requests: { 'transition-1': { rationale: 'The contradiction was rejected by the product owner.' } } } } });
  });

  it('rejects a terminal-state transition without mutating state', async () => {
    const records = fixture().records;
    records.get.mockResolvedValue({ ...current, payload: { ...current.payload, state: 'resolved' } });
    const service = new PlanningIssueLifecycleService(records);

    await expect(service.transition(input({ nextState: 'active' }), { namespace: 'team' })).rejects.toMatchObject({ reasonCode: 'TRANSITION_INVALID' });
    expect(records.update).not.toHaveBeenCalled();
  });
});