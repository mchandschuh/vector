import { describe, expect, it } from 'vitest';
import { PlanningIssueAssumptionService } from '../../src/PlanningIssueAssumptionService.mjs';

const ref = (logicalId = 'feature.product', version = 1) => ({ namespace: 'team', logicalId, recordId: `${logicalId}.record.${version}`, version });
const base = (overrides = {}) => ({
  sourceIdempotencyKey: 'assumption-1', statement: 'Use the local reading-list default.', defaultId: 'reading-list.local', materiality: 'non-blocking',
  product: ref(), owner: { kind: 'human', id: 'policy-owner' }, sourceRefs: [ref('policy.source')], affectedRefs: [ref()], affectedGates: ['requirements-ready'],
  appliedValue: { format: 'markdown' }, appliedValueDigest: `sha256:${'a'.repeat(64)}`, policy: { id: 'local-reading-list', version: '1.0.0', digest: `sha256:${'b'.repeat(64)}` },
  applicability: { evaluatorId: 'sdlc.low-risk-defaults', evaluatorVersion: '1.0.0', result: 'eligible-low-risk', inputRefs: [ref('input.context')], inputDigest: `sha256:${'c'.repeat(64)}` },
  appliedBy: { kind: 'service', id: 'sdlc.default-policy' }, review: { triggers: ['explicit-review'] }, applicabilityDecision: { outcome: 'applied', policy: { id: 'local-reading-list', version: '1.0.0', digest: `sha256:${'b'.repeat(64)}` } }, ...overrides,
});
function records() {
  const rows = new Map<string, any>();
  return {
    rows,
    async list() { return { records: [...rows.values()] }; },
    async create(input: any) { const record = { namespace: input.namespace, logicalId: 'issue-1', recordId: `record-${rows.size + 1}`, version: 1, currentVersion: 1, logicalType: input.logicalType, payload: input.payload }; rows.set(record.logicalId, record); return record; },
    async get(logicalId: string) { const record = rows.get(logicalId); if (!record) throw Object.assign(new Error('not found'), { code: 'NOT_FOUND' }); return record; },
    async update(logicalId: string, input: any) { const record = rows.get(logicalId); if (input.expectedVersion !== record.currentVersion) throw Object.assign(new Error('stale'), { code: 'VERSION_CONFLICT' }); const updated = { ...record, recordId: `record-${rows.size + 1}`, version: record.currentVersion + 1, currentVersion: record.currentVersion + 1, payload: input.payload }; rows.set(logicalId, updated); return updated; },
  };
}

describe('PlanningIssueAssumptionService', () => {
  it('creates one attributed assumption and replays the same source key unchanged', async () => {
    const repository = records(); const service = new PlanningIssueAssumptionService(repository); const input = base();
    const created = await service.create(input, { namespace: 'team' });
    expect(created).toMatchObject({ status: 'created', persisted: true, record: { namespace: 'team', logicalId: 'issue-1', version: 1 } });
    const replay = await service.create(input, { namespace: 'team' });
    expect(replay).toMatchObject({ status: 'unchanged', persisted: true, record: created.record });
    expect(repository.rows.get('issue-1').payload.assumption).toMatchObject({ origin: 'policy-default', appliedBy: input.appliedBy });
  });

  it('rejects changed content under the same source key without mutation', async () => {
    const repository = records(); const service = new PlanningIssueAssumptionService(repository); await service.create(base(), { namespace: 'team' });
    await expect(service.create(base({ statement: 'Changed.' }), { namespace: 'team' })).rejects.toMatchObject({ reasonCode: 'IDEMPOTENCY_CONFLICT' });
    expect(repository.rows.get('issue-1').payload.statement).toBe('Use the local reading-list default.');
  });

  it('rejects agent materialization and blocked applicability before persistence', async () => {
    const repository = records(); const service = new PlanningIssueAssumptionService(repository);
    await expect(service.create(base({ appliedBy: { kind: 'agent', id: 'agent-1' } }), { namespace: 'team' })).rejects.toMatchObject({ reasonCode: 'AUTHORITY_INVALID' });
    await expect(service.create(base({ applicabilityDecision: { outcome: 'blocked', policy: base().policy } }), { namespace: 'team' })).rejects.toMatchObject({ reasonCode: 'APPLICABILITY_BLOCKED' });
    expect(repository.rows.size).toBe(0);
  });

  it('creates immutable expiry/review successors and preserves predecessor history', async () => {
    const repository = records(); const service = new PlanningIssueAssumptionService(repository); const created = await service.create(base(), { namespace: 'team' });
    const successor = await service.review({ logicalId: created.record.logicalId, expectedVersion: 1, sourceIdempotencyKey: 'review-1', trigger: 'expires-at', nextState: 'expired' }, { namespace: 'team' });
    expect(successor).toMatchObject({ status: 'created', persisted: true, predecessor: created.record, record: { version: 2 } });
    expect(repository.rows.get('issue-1').payload.state).toBe('expired');
    await expect(service.review({ logicalId: created.record.logicalId, expectedVersion: 2, sourceIdempotencyKey: 'review-1', trigger: 'expires-at', nextState: 'expired' }, { namespace: 'team' })).resolves.toMatchObject({ status: 'unchanged', persisted: true, record: { version: 2 } });
    await expect(service.review({ logicalId: created.record.logicalId, expectedVersion: 1, sourceIdempotencyKey: 'review-2', trigger: 'explicit-review', nextState: 'resolved' }, { namespace: 'team' })).rejects.toMatchObject({ reasonCode: 'VERSION_CONFLICT' });
  });
});